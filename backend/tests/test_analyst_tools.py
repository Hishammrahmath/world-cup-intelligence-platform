import json

import pytest

from app.services.analyst_tools import (
    TOOL_DEFINITIONS,
    ToolInputError,
    get_events,
    get_match_summary,
    get_momentum_window,
    get_turning_points,
    run_tool,
)


FINAL = 104  # Spain 1-0 Argentina after extra time


def test_match_summary_has_result_goals_and_stats():
    summary = get_match_summary(FINAL)

    assert summary["stage"] == "Final"
    assert summary["home_team"] == {"team": "Spain", "code": "ESP"}
    assert summary["away_team"] == {"team": "Argentina", "code": "ARG"}
    assert summary["score"] == {"home": 1, "away": 0}
    assert summary["result_type"] == "AET"
    assert summary["player_of_the_match"] == "Ferran Torres"
    assert [(g["minute"], g["team"], g["player"]) for g in summary["goals"]] == [
        ("106", "Spain", "Ferran Torres")
    ]
    assert {t["team"] for t in summary["team_stats"]} == {"Spain", "Argentina"}
    assert summary["turning_point_count"] == 1


def test_match_summary_reports_penalty_shootout():
    summary = get_match_summary(86)  # Australia 1-1 Egypt, Egypt won 4-2 on penalties

    assert summary["penalty_shootout"] == {"home": 2, "away": 4}
    assert summary["result_type"] == "Penalties"


def test_momentum_window_reports_peaks_and_totals():
    window = get_momentum_window(FINAL, 100, 110)
    spain = next(t for t in window["teams"] if t["team"] == "Spain")

    assert window["start_minute"] == 100
    assert window["end_minute"] == 110
    assert spain["peak_momentum"] == 7.0  # goal (+5) plus assist (+2) at 106'
    assert spain["peak_minute"] == 106
    assert window["higher_event_score_in_window"] == "Spain"
    assert [s["minute"] for s in window["momentum_every_5_minutes"]] == [100, 105, 110]


def test_momentum_window_clamps_to_last_minute_and_rejects_bad_ranges():
    assert get_momentum_window(1, 80, 200)["end_minute"] == 90

    with pytest.raises(ToolInputError):
        get_momentum_window(1, 50, 40)
    with pytest.raises(ToolInputError):
        get_momentum_window(1, 300, 310)


def test_turning_points_list_and_filter_by_team():
    all_points = get_turning_points(FINAL)
    spain = get_turning_points(FINAL, "esp")
    argentina = get_turning_points(FINAL, "Argentina")

    assert all_points["count"] == 1
    point = spain["turning_points"][0]
    assert (point["team"], point["start_minute"], point["end_minute"]) == ("Spain", 101, 106)
    assert point["momentum_change"] == 7.0
    assert {e["event_type"] for e in point["nearby_events"]} == {"Goal", "Assist"}
    assert argentina["count"] == 0


def test_unknown_team_is_a_tool_input_error():
    with pytest.raises(ToolInputError, match="did not play in this match"):
        get_turning_points(FINAL, "Brazil")


def test_events_filter_by_team_and_minutes():
    events = get_events(FINAL, team="ARG", start_minute=90, end_minute=120)

    assert [(e["minute"], e["event_type"]) for e in events["events"]] == [
        ("92", "Yellow Card"),
        ("93", "Second Yellow Card"),
        ("111", "Yellow Card"),
    ]
    assert all(e["team"] == "Argentina" for e in events["events"])


def test_events_are_sorted_and_include_player_names():
    events = get_events(1)["events"]
    minutes = [e["minute_number"] for e in events]

    assert minutes == sorted(minutes)
    assert events[0]["player"] == "Julián Andrés Quinones"


def test_run_tool_dispatches_and_outputs_are_json_serializable():
    calls = {
        "get_match_summary": {},
        "get_momentum_window": {"start_minute": 0, "end_minute": 45},
        "get_turning_points": {"team": None},
        "get_events": {"team": None, "start_minute": None, "end_minute": None},
    }
    assert set(calls) == {tool["name"] for tool in TOOL_DEFINITIONS}

    for name, arguments in calls.items():
        json.dumps(run_tool(22, name, arguments))

    with pytest.raises(ToolInputError):
        run_tool(22, "drop_tables", {})


def test_tool_schemas_are_strict():
    for tool in TOOL_DEFINITIONS:
        schema = tool["input_schema"]
        assert tool["strict"] is True
        assert schema["additionalProperties"] is False
        assert set(schema["required"]) == set(schema["properties"])
