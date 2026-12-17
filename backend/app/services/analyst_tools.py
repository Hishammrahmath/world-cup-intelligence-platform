"""Read-only tools the Match Analyst can call.

Each tool wraps an existing MatchIQ service (match summary, momentum engine,
turning-point detector, event list) and is bound to one match, so the model
can only read facts about the match the user is looking at. Every value
returned comes straight from the dataset or the momentum model.
"""

from functools import lru_cache

import pandas as pd

from app.services.data_loader import load_extra_data
from app.services.match_service import (
    get_match_by_id,
    get_match_events,
    get_match_team_stats,
    get_match_teams,
)
from app.services.match_summary import build_match_summary
from app.services.momentum_engine import calculate_match_momentum, parse_match_minute
from app.services.turning_points import find_match_turning_points


MOMENTUM_SAMPLE_EVERY = 5
STAT_COLUMNS = [
    "possession_pct",
    "total_shots",
    "shots_on_target",
    "corners",
    "fouls",
    "offsides",
    "saves",
    "yellow_cards",
    "red_cards",
]


class ToolInputError(ValueError):
    """The model passed arguments the tool cannot use (unknown team, bad range)."""


# ---------------------------------------------------------------------------
# Lookups
# ---------------------------------------------------------------------------


@lru_cache(maxsize=1)
def _lookups() -> dict:
    extra = load_extra_data()
    players = extra["players"]
    stages = extra["stages"]
    venues = extra["venues"]
    return {
        "players": {int(r.player_id): r.player_name for r in players.itertuples()},
        "stages": {int(r.stage_id): r.stage_name for r in stages.itertuples()},
        "venues": {int(r.venue_id): f"{r.stadium_name}, {r.city}" for r in venues.itertuples()},
    }


def _player_name(player_id) -> str | None:
    if player_id is None or pd.isna(player_id):
        return None
    return _lookups()["players"].get(int(player_id))


def match_teams(match_id: int) -> dict[int, dict]:
    teams = get_match_teams(match_id)
    return {
        int(row["team_id"]): {"team": row["team_name"], "code": row["fifa_code"]}
        for _, row in teams.iterrows()
    }


def _resolve_team(match_id: int, team: str | None) -> int | None:
    """Match a team name or FIFA code (any case) to one of this match's teams."""
    if team is None or str(team).strip() == "":
        return None

    needle = str(team).strip().lower()
    for team_id, info in match_teams(match_id).items():
        if needle in (info["team"].lower(), info["code"].lower()):
            return team_id

    names = ", ".join(f"{i['team']} ({i['code']})" for i in match_teams(match_id).values())
    raise ToolInputError(f"'{team}' did not play in this match. Teams: {names}.")


def _final_minute(match_id: int) -> int:
    return int(calculate_match_momentum(match_id)["minute"].max())


def _event_record(event: pd.Series, teams: dict[int, dict]) -> dict:
    team = teams.get(int(event["team_id"]), {})
    return {
        "minute": str(event["minute"]),
        "minute_number": parse_match_minute(event["minute"]),
        "event_type": event["event_type"],
        "team": team.get("team"),
        "player": _player_name(event.get("player_id")),
    }


def _clean(value):
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------


def get_match_summary(match_id: int) -> dict:
    """Result, teams, stage, xG, team stats, goals, and turning-point count."""
    match = get_match_by_id(match_id)
    teams = match_teams(match_id)
    events = get_match_events(match_id)
    stats = get_match_team_stats(match_id)
    summary = build_match_summary(match_id)
    lookups = _lookups()
    home_id = int(match["home_team_id"])
    away_id = int(match["away_team_id"])

    goal_types = {"Goal", "Own Goal"}
    goals = [
        _event_record(row, teams)
        for _, row in events.iterrows()
        if row["event_type"] in goal_types
    ]

    team_stats = []
    for _, row in stats.iterrows():
        team_stats.append(
            {"team": teams.get(int(row["team_id"]), {}).get("team"),
             **{column: _clean(row[column]) for column in STAT_COLUMNS}}
        )

    return {
        "match_id": int(match["match_id"]),
        "date": match["date"],
        "stage": lookups["stages"].get(int(match["stage_id"])),
        "venue": lookups["venues"].get(int(match["venue_id"])),
        "home_team": teams[home_id],
        "away_team": teams[away_id],
        "score": {"home": int(match["home_score"]), "away": int(match["away_score"])},
        "penalty_shootout": None
        if pd.isna(match["home_penalty_score"])
        else {"home": int(match["home_penalty_score"]), "away": int(match["away_penalty_score"])},
        "result_type": _clean(match["result_type"]),
        "expected_goals": {"home": _clean(match["home_xg"]), "away": _clean(match["away_xg"])},
        "player_of_the_match": _player_name(match.get("player_of_the_match_id")),
        "goals": goals,
        "team_stats": team_stats,
        "tracked_event_count": summary["facts"]["event_count"],
        "turning_point_count": summary["facts"]["turning_point_count"],
        "last_minute_with_data": _final_minute(match_id),
    }


def get_momentum_window(match_id: int, start_minute: int, end_minute: int) -> dict:
    """Momentum for both teams between two minutes (inclusive)."""
    start_minute = int(start_minute)
    end_minute = int(end_minute)
    final_minute = _final_minute(match_id)

    if start_minute < 0 or end_minute < start_minute:
        raise ToolInputError("Need 0 <= start_minute <= end_minute.")
    if start_minute > final_minute:
        raise ToolInputError(f"This match has data up to minute {final_minute}.")
    end_minute = min(end_minute, final_minute)

    momentum = calculate_match_momentum(match_id)
    window = momentum[momentum["minute"].between(start_minute, end_minute)]
    teams = match_teams(match_id)

    per_team = []
    for team_id, rows in window.groupby("team_id"):
        rows = rows.sort_values("minute")
        peak = rows.loc[rows["momentum_score"].idxmax()]
        per_team.append(
            {
                "team": teams[int(team_id)]["team"],
                "momentum_at_start": float(rows.iloc[0]["momentum_score"]),
                "momentum_at_end": float(rows.iloc[-1]["momentum_score"]),
                "peak_momentum": float(peak["momentum_score"]),
                "peak_minute": int(peak["minute"]),
                "average_momentum": round(float(rows["momentum_score"].mean()), 2),
                "event_score_total": int(rows["event_score"].sum()),
            }
        )

    samples = []
    pivot = window.pivot(index="minute", columns="team_id", values="momentum_score")
    for minute in range(start_minute, end_minute + 1, MOMENTUM_SAMPLE_EVERY):
        samples.append(
            {"minute": minute,
             **{teams[int(t)]["code"]: float(pivot.loc[minute, t]) for t in pivot.columns}}
        )

    leader = max(per_team, key=lambda t: t["event_score_total"])
    tied = sum(1 for t in per_team if t["event_score_total"] == leader["event_score_total"]) > 1

    return {
        "start_minute": start_minute,
        "end_minute": end_minute,
        "teams": per_team,
        "higher_event_score_in_window": None if tied else leader["team"],
        f"momentum_every_{MOMENTUM_SAMPLE_EVERY}_minutes": samples,
        "model_note": "Momentum is the 5-minute rolling sum of event weights "
        "(Goal +5, Assist +2, VAR Review +1, Yellow Card -1, Red Card -4, "
        "Penalty Shootout Goal +3, Penalty Shootout Miss -3; other events 0).",
    }


def get_turning_points(match_id: int, team: str | None = None) -> dict:
    """Detected turning points, optionally for one team, with nearby events."""
    team_id = _resolve_team(match_id, team)
    teams = match_teams(match_id)
    points = find_match_turning_points(match_id)

    results = []
    for point in sorted(points, key=lambda p: (p["start_minute"], p["team_id"])):
        if team_id is not None and point["team_id"] != team_id:
            continue
        results.append(
            {
                "team": teams[point["team_id"]]["team"],
                "start_minute": point["start_minute"],
                "end_minute": point["end_minute"],
                "momentum_change": point["change_size"],
                "nearby_events": [
                    _event_record(pd.Series(event), teams) for event in point["nearby_events"]
                ],
            }
        )

    return {
        "turning_points": results,
        "count": len(results),
        "rule": "A turning point is a 5-minute stretch where a team's momentum rises by 5 "
        "or more. Nearby events are within 2 minutes of its end; they happened near the "
        "shift, which does not prove they caused it.",
    }


def get_events(
    match_id: int,
    team: str | None = None,
    start_minute: int | None = None,
    end_minute: int | None = None,
) -> dict:
    """Tracked match events, optionally filtered by team and minute range."""
    team_id = _resolve_team(match_id, team)
    teams = match_teams(match_id)
    events = get_match_events(match_id)

    records = []
    for _, event in events.iterrows():
        record = _event_record(event, teams)
        if team_id is not None and int(event["team_id"]) != team_id:
            continue
        if start_minute is not None and record["minute_number"] < int(start_minute):
            continue
        if end_minute is not None and record["minute_number"] > int(end_minute):
            continue
        records.append(record)

    records.sort(key=lambda r: r["minute_number"])
    return {
        "events": records,
        "count": len(records),
        "tracked_event_types": "Goal, Own Goal, Assist, Yellow Card, Second Yellow Card, "
        "Red Card, VAR Review, Penalty Shootout Goal, Penalty Shootout Miss. Passes, "
        "shots, tackles, substitutions and formations are not tracked. An Own Goal is "
        "listed under the team whose player scored it, so it counts for the opponent.",
    }


# ---------------------------------------------------------------------------
# Tool definitions for the Claude API
# ---------------------------------------------------------------------------

_TEAM_PROPERTY = {
    "type": ["string", "null"],
    "description": "Team name or FIFA code (e.g. 'Argentina' or 'ARG'). Null for both teams.",
}
_MINUTE_PROPERTY = {"type": ["integer", "null"]}

TOOL_DEFINITIONS = [
    {
        "name": "get_match_summary",
        "description": "Get the match result, teams, stage, venue, penalty shootout, "
        "expected goals, player of the match, every goal with minute and scorer, team "
        "stats (possession, shots, shots on target, corners, fouls, offsides, saves, "
        "cards), and the number of momentum turning points. Call this first.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
            "additionalProperties": False,
        },
    },
    {
        "name": "get_momentum_window",
        "description": "Get both teams' momentum between two match minutes (inclusive): "
        "value at the start and end, the peak and its minute, the average, the total "
        "event score, which team had the higher event score, and samples every 5 minutes. "
        "Use it for questions about a period, e.g. the second half is 46 to 90 plus "
        "stoppage time, extra time is 91 to 120.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "start_minute": {"type": "integer"},
                "end_minute": {"type": "integer"},
            },
            "required": ["start_minute", "end_minute"],
            "additionalProperties": False,
        },
    },
    {
        "name": "get_turning_points",
        "description": "Get the momentum turning points detected in this match, each with "
        "team, start and end minute, size of the momentum change, and the events within "
        "2 minutes of it. Optionally for one team.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"team": _TEAM_PROPERTY},
            "required": ["team"],
            "additionalProperties": False,
        },
    },
    {
        "name": "get_events",
        "description": "Get tracked events (goals, own goals, assists, cards, VAR reviews, "
        "shootout kicks) with minute, team and player. Optionally filter by team and by "
        "minute range (inclusive; stoppage time counts as minute 90 plus added minutes).",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "team": _TEAM_PROPERTY,
                "start_minute": _MINUTE_PROPERTY,
                "end_minute": _MINUTE_PROPERTY,
            },
            "required": ["team", "start_minute", "end_minute"],
            "additionalProperties": False,
        },
    },
]

_TOOL_FUNCTIONS = {
    "get_match_summary": get_match_summary,
    "get_momentum_window": get_momentum_window,
    "get_turning_points": get_turning_points,
    "get_events": get_events,
}


def run_tool(match_id: int, name: str, arguments: dict) -> dict:
    """Run one tool for a match. Raises ToolInputError for bad arguments."""
    if name not in _TOOL_FUNCTIONS:
        raise ToolInputError(f"Unknown tool: {name}")
    return _TOOL_FUNCTIONS[name](match_id, **(arguments or {}))
