"""Match Analyst: answers questions about one match using only MatchIQ data.

Claude (Haiku) gets four read-only tools bound to the match, calls them in a
loop (at most MAX_TOOL_CALLS calls), and returns a structured answer that cites
the minutes and turning points it used. If the tools cannot answer the
question, it must say so (`answerable: false`) instead of guessing.
"""

import json
import logging
import os
import time
from dataclasses import asdict, dataclass, field

import anthropic

from app.services.analyst_tools import TOOL_DEFINITIONS, ToolInputError, match_teams, run_tool
from app.services.match_service import get_match_by_id
from app.services.turning_points import find_match_turning_points


MODEL = "claude-haiku-5-5"
MAX_TOOL_CALLS = 5
MAX_TOKENS = 4096  # per model call; covers thinking plus the JSON answer
EFFORT = "medium"

# Claude Haiku 5.5 list prices in USD per million tokens (prompts up to 100K
# tokens). Cache writes cost 1.25x input and cache reads 0.1x input.
PRICE_INPUT_PER_MTOK = 0.10
PRICE_OUTPUT_PER_MTOK = 0.50

logger = logging.getLogger("matchiq.analyst")

SYSTEM_PROMPT = """You are MatchIQ's Match Analyst for one FIFA World Cup 2026 match.

Answer the user's question using only facts returned by your tools. The tools \
cover: the result, goals, cards, assists, VAR reviews, shootout kicks, team \
stats, expected goals, and MatchIQ's momentum model and detected turning points. \
They do not cover tactics, formations, substitutions, passes, injuries, weather, \
attendance, quotes, or anything outside this match.

How to work:
- Start with get_match_summary, then call only the tools you need. You have at \
most 5 tool calls.
- Name the minutes, teams, players and numbers your answer relies on, exactly as \
the tools returned them.
- Momentum and turning points describe when a team's tracked events added up. \
Say momentum shifted near an event, never that the event caused it.
- If the question assumes something the data contradicts (for example a team \
"taking over" when the data shows no rise in its momentum), say what the data \
shows instead.
- If the tools do not contain what the question asks for, set answerable to \
false and say plainly that MatchIQ's data does not cover it. Do not guess or use \
outside knowledge.

Reply in 2 to 5 sentences of plain text in the answer field."""

ANSWER_FORMAT = {
    "type": "json_schema",
    "schema": {
        "type": "object",
        "properties": {
            "answerable": {
                "type": "boolean",
                "description": "False when the tool data cannot answer the question.",
            },
            "answer": {"type": "string"},
            "cited_minutes": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "Match minutes the answer relies on.",
            },
            "cited_turning_points": {
                "type": "array",
                "description": "Turning points (from get_turning_points) the answer relies on.",
                "items": {
                    "type": "object",
                    "properties": {
                        "team": {"type": "string"},
                        "start_minute": {"type": "integer"},
                        "end_minute": {"type": "integer"},
                    },
                    "required": ["team", "start_minute", "end_minute"],
                    "additionalProperties": False,
                },
            },
        },
        "required": ["answerable", "answer", "cited_minutes", "cited_turning_points"],
        "additionalProperties": False,
    },
}


class AnalystUnavailable(RuntimeError):
    """The analyst is not configured (no API key)."""


class AnalystError(RuntimeError):
    """The model call failed or returned something unusable."""


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_creation_input_tokens: int = 0
    cache_read_input_tokens: int = 0
    model_calls: int = 0

    def add(self, usage) -> None:
        self.input_tokens += usage.input_tokens or 0
        self.output_tokens += usage.output_tokens or 0
        self.cache_creation_input_tokens += usage.cache_creation_input_tokens or 0
        self.cache_read_input_tokens += usage.cache_read_input_tokens or 0
        self.model_calls += 1

    @property
    def cost_usd(self) -> float:
        input_cost = (
            self.input_tokens
            + 1.25 * self.cache_creation_input_tokens
            + 0.1 * self.cache_read_input_tokens
        ) * PRICE_INPUT_PER_MTOK
        return (input_cost + self.output_tokens * PRICE_OUTPUT_PER_MTOK) / 1_000_000


@dataclass
class AnalystResult:
    match_id: int
    question: str
    answer: str
    answerable: bool
    cited_minutes: list[int]
    turning_points: list[dict]
    tools_used: list[dict]
    usage: Usage
    latency_ms: int
    model: str = MODEL
    stop_reason: str | None = None

    def to_dict(self) -> dict:
        data = asdict(self)
        data["usage"]["cost_usd"] = round(self.usage.cost_usd, 8)
        return data


def make_client() -> anthropic.Anthropic:
    """Client keyed only from the ANTHROPIC_API_KEY environment variable."""
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise AnalystUnavailable("ANTHROPIC_API_KEY is not set.")
    return anthropic.Anthropic(api_key=api_key, timeout=60.0, max_retries=2)


def answer_question(
    match_id: int,
    question: str,
    client: anthropic.Anthropic | None = None,
) -> AnalystResult:
    get_match_by_id(match_id)  # raises ValueError for an unknown match
    client = client or make_client()
    started = time.perf_counter()
    usage = Usage()
    tools_used: list[dict] = []
    messages: list[dict] = [
        {"role": "user", "content": f"Match ID: {match_id}\nQuestion: {question}"}
    ]

    response = None
    while True:
        tools_left = len(tools_used) < MAX_TOOL_CALLS
        try:
            response = client.messages.create(
                model=MODEL,
                max_tokens=MAX_TOKENS,
                system=SYSTEM_PROMPT,
                tools=TOOL_DEFINITIONS,
                # Once the tool budget is spent, the model must answer.
                tool_choice={"type": "auto"} if tools_left else {"type": "none"},
                output_config={"effort": EFFORT, "format": ANSWER_FORMAT},
                cache_control={"type": "ephemeral"},
                messages=messages,
            )
        except anthropic.APIStatusError as error:
            raise AnalystError(f"Claude API error {error.status_code}") from error
        except anthropic.APIConnectionError as error:
            raise AnalystError("Could not reach the Claude API") from error

        usage.add(response.usage)

        if response.stop_reason != "tool_use":
            break

        messages.append({"role": "assistant", "content": response.content})
        tool_results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            tool_results.append(_run_tool_block(match_id, block, tools_used))
        messages.append({"role": "user", "content": tool_results})

    parsed = _parse_answer(response)
    latency_ms = int((time.perf_counter() - started) * 1000)
    result = AnalystResult(
        match_id=match_id,
        question=question,
        answer=parsed["answer"],
        answerable=parsed["answerable"],
        cited_minutes=sorted({int(m) for m in parsed["cited_minutes"]}),
        turning_points=_verified_turning_points(match_id, parsed["cited_turning_points"]),
        tools_used=tools_used,
        usage=usage,
        latency_ms=latency_ms,
        stop_reason=response.stop_reason,
    )
    _log(result)
    return result


def _run_tool_block(match_id: int, block, tools_used: list[dict]) -> dict:
    if len(tools_used) >= MAX_TOOL_CALLS:
        return {
            "type": "tool_result",
            "tool_use_id": block.id,
            "content": "Tool call limit reached. Answer with the data you already have.",
            "is_error": True,
        }

    tools_used.append({"name": block.name, "input": block.input})
    try:
        output = run_tool(match_id, block.name, block.input)
    except (ToolInputError, TypeError) as error:
        return {
            "type": "tool_result",
            "tool_use_id": block.id,
            "content": f"Error: {error}",
            "is_error": True,
        }
    return {
        "type": "tool_result",
        "tool_use_id": block.id,
        "content": json.dumps(output, default=str),
    }


def _parse_answer(response) -> dict:
    if response.stop_reason == "refusal":
        return {
            "answerable": False,
            "answer": "The analyst declined to answer this question.",
            "cited_minutes": [],
            "cited_turning_points": [],
        }
    if response.stop_reason == "max_tokens":
        raise AnalystError("The answer hit the token limit before it finished.")

    text = "".join(block.text for block in response.content if block.type == "text")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as error:
        raise AnalystError("The analyst returned an answer that was not valid JSON.") from error

    return {
        "answerable": bool(parsed.get("answerable", False)),
        "answer": str(parsed.get("answer", "")).strip(),
        "cited_minutes": [m for m in parsed.get("cited_minutes", []) if isinstance(m, int)],
        "cited_turning_points": parsed.get("cited_turning_points", []),
    }


def _verified_turning_points(match_id: int, cited: list[dict]) -> list[dict]:
    """Keep only cited turning points that the detector really found."""
    teams = match_teams(match_id)
    detected = {
        (teams[p["team_id"]]["team"].lower(), p["start_minute"], p["end_minute"]): p
        for p in find_match_turning_points(match_id)
    }
    verified = []
    seen = set()
    for point in cited:
        key = (
            str(point.get("team", "")).lower(),
            point.get("start_minute"),
            point.get("end_minute"),
        )
        if key not in detected or key in seen:
            continue
        seen.add(key)
        found = detected[key]
        verified.append(
            {
                "team": teams[found["team_id"]]["team"],
                "start_minute": found["start_minute"],
                "end_minute": found["end_minute"],
                "momentum_change": found["change_size"],
            }
        )
    return verified


def _log(result: AnalystResult) -> None:
    logger.info(
        json.dumps(
            {
                "event": "analyst_answer",
                "match_id": result.match_id,
                "latency_ms": result.latency_ms,
                "model_calls": result.usage.model_calls,
                "tool_calls": len(result.tools_used),
                "input_tokens": result.usage.input_tokens,
                "output_tokens": result.usage.output_tokens,
                "cache_creation_input_tokens": result.usage.cache_creation_input_tokens,
                "cache_read_input_tokens": result.usage.cache_read_input_tokens,
                "cost_usd": round(result.usage.cost_usd, 8),
                "answerable": result.answerable,
                "stop_reason": result.stop_reason,
            }
        )
    )
