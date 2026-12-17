"""End-to-end tests for POST /api/ask with a fake Claude client (no network)."""

import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api import ask as ask_api
from app.main import app
from app.services import match_analyst


def _usage(input_tokens=1000, output_tokens=200):
    return SimpleNamespace(
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cache_creation_input_tokens=0,
        cache_read_input_tokens=0,
    )


def _tool_use(tool_id, name, tool_input):
    return SimpleNamespace(type="tool_use", id=tool_id, name=name, input=tool_input)


def _response(stop_reason, content, usage=None):
    return SimpleNamespace(stop_reason=stop_reason, content=content, usage=usage or _usage())


def _final_answer(**overrides):
    answer = {
        "answerable": True,
        "answer": "Spain's momentum rose by 7 between 101' and 106', when Ferran Torres scored.",
        "cited_minutes": [106, 101],
        "cited_turning_points": [
            {"team": "Spain", "start_minute": 101, "end_minute": 106},
            {"team": "Argentina", "start_minute": 50, "end_minute": 55},  # not detected
        ],
    }
    answer.update(overrides)
    return _response("end_turn", [SimpleNamespace(type="text", text=json.dumps(answer))])


class FakeClient:
    def __init__(self, responses):
        self._responses = list(responses)
        self.requests = []
        self.messages = SimpleNamespace(create=self._create)

    def _create(self, **kwargs):
        # Copy the message list: the loop appends to it after this call.
        self.requests.append({**kwargs, "messages": list(kwargs["messages"])})
        return self._responses.pop(0)


@pytest.fixture
def client():
    ask_api.rate_limiter.reset()
    return TestClient(app)


@pytest.fixture
def fake(monkeypatch):
    def install(responses):
        fake_client = FakeClient(responses)
        monkeypatch.setattr(match_analyst, "make_client", lambda: fake_client)
        return fake_client

    return install


def test_ask_runs_tools_and_returns_grounded_answer(client, fake):
    fake_client = fake(
        [
            _response("tool_use", [_tool_use("t1", "get_match_summary", {})]),
            _response("tool_use", [_tool_use("t2", "get_turning_points", {"team": None})]),
            _final_answer(),
        ]
    )

    response = client.post(
        "/api/ask",
        json={"match_id": 104, "question": "What was the biggest momentum swing in the final?"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["answerable"] is True
    assert "Ferran Torres" in body["answer"]
    assert body["cited_minutes"] == [101, 106]
    # Only the turning point the detector really found survives.
    assert body["turning_points"] == [
        {"team": "Spain", "start_minute": 101, "end_minute": 106, "momentum_change": 7.0}
    ]
    assert [t["name"] for t in body["tools_used"]] == ["get_match_summary", "get_turning_points"]
    assert body["usage"]["model_calls"] == 3
    assert body["usage"]["input_tokens"] == 3000
    assert body["usage"]["output_tokens"] == 600
    assert body["usage"]["cost_usd"] == pytest.approx((3000 * 0.10 + 600 * 0.50) / 1_000_000)
    assert body["model"] == "claude-haiku-5-5"

    # The tool result sent back to Claude is the real tool output.
    first_result = fake_client.requests[1]["messages"][-1]["content"][0]
    assert first_result["tool_use_id"] == "t1"
    assert json.loads(first_result["content"])["score"] == {"home": 1, "away": 0}
    assert all(r["model"] == "claude-haiku-5-5" for r in fake_client.requests)
    assert all(r["max_tokens"] == match_analyst.MAX_TOKENS for r in fake_client.requests)


def test_tool_budget_is_capped_at_five_calls(client, fake):
    six_calls = [_tool_use(f"t{i}", "get_match_summary", {}) for i in range(6)]
    fake_client = fake([_response("tool_use", six_calls), _final_answer()])

    body = client.post("/api/ask", json={"match_id": 1, "question": "Summarise it"}).json()

    assert len(body["tools_used"]) == 5
    results = fake_client.requests[1]["messages"][-1]["content"]
    assert len(results) == 6
    assert results[-1]["is_error"] is True
    # With the budget spent, the next request forbids further tool calls.
    assert fake_client.requests[1]["tool_choice"] == {"type": "none"}


def test_bad_tool_arguments_go_back_to_claude_as_errors(client, fake):
    fake_client = fake(
        [
            _response("tool_use", [_tool_use("t1", "get_events", {"team": "Brazil", "start_minute": None, "end_minute": None})]),
            _final_answer(answerable=False, answer="Brazil did not play in this match.", cited_turning_points=[]),
        ]
    )

    body = client.post("/api/ask", json={"match_id": 104, "question": "How did Brazil do?"}).json()

    result = fake_client.requests[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True
    assert "did not play in this match" in result["content"]
    assert body["answerable"] is False
    assert body["turning_points"] == []


def test_ask_without_api_key_returns_503(client, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    response = client.post("/api/ask", json={"match_id": 104, "question": "Who won?"})

    assert response.status_code == 503


def test_unknown_match_and_bad_input(client):
    assert client.post("/api/ask", json={"match_id": 999, "question": "Who won?"}).status_code == 404
    assert client.post("/api/ask", json={"match_id": 1, "question": "x"}).status_code == 422
    assert client.post("/api/ask", json={"match_id": 1, "question": "y" * 501}).status_code == 422


def test_rate_limit_per_ip(client, fake, monkeypatch):
    monkeypatch.setattr(ask_api, "rate_limiter", ask_api.RateLimiter(max_requests=2, window_seconds=60))
    fake([_final_answer(), _final_answer()])
    headers = {"X-Forwarded-For": "203.0.113.7"}

    for _ in range(2):
        assert client.post("/api/ask", json={"match_id": 1, "question": "Who won?"}, headers=headers).status_code == 200
    blocked = client.post("/api/ask", json={"match_id": 1, "question": "Who won?"}, headers=headers)

    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0


def test_rate_limiter_window_expires():
    limiter = ask_api.RateLimiter(max_requests=1, window_seconds=10)

    assert limiter.check("a", now=0) == 0
    assert limiter.check("a", now=5) == 5
    assert limiter.check("b", now=5) == 0
    assert limiter.check("a", now=10) == 0


def test_api_error_returns_502(client, fake):
    fake([_response("max_tokens", [SimpleNamespace(type="text", text='{"answer": "cut')])])

    response = client.post("/api/ask", json={"match_id": 1, "question": "Who won?"})

    assert response.status_code == 502
