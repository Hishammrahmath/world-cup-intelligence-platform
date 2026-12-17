"""Checks that the facts in evals/questions.jsonl really are in MatchIQ's data."""

import json
import re
from pathlib import Path

import pytest

from app.services.analyst_tools import get_events, get_match_summary, get_turning_points


QUESTIONS_PATH = Path(__file__).resolve().parents[2] / "evals" / "questions.jsonl"
QUESTIONS = [json.loads(line) for line in QUESTIONS_PATH.read_text().splitlines() if line.strip()]


def _tool_text(match_id: int) -> str:
    return json.dumps(
        [get_match_summary(match_id), get_turning_points(match_id), get_events(match_id)],
        ensure_ascii=False,
    )


def test_question_file_shape():
    assert len(QUESTIONS) == 25
    assert sum(q["trick"] for q in QUESTIONS) == 5
    assert len({q["id"] for q in QUESTIONS}) == 25
    for q in QUESTIONS:
        for pattern in q["required_facts"]:
            re.compile(pattern)
        assert bool(q["required_facts"]) != q["trick"]


# Facts that are names or minutes must appear verbatim in the tool output.
LITERAL_FACTS = {
    "final-biggest-swing": ["Spain", "101", "106", "Torres"],
    "final-winner": ["Ferran Torres", "106"],
    "final-sent-off": ["Fernandez", "93"],
    "aus-egy-aus-goal": ["Own Goal", "55", "Hany"],
    "aus-egy-biggest-swing": ["Egypt", "116", "121"],
    "aus-egy-misses": ["Souttar", "Herrington"],
    "fra-eng-hattrick": ["Saka", "37", "45", "87"],
    "fra-eng-comeback": ["Mbappe", "48"],
    "fra-eng-mbappe": ["48", "66"],
    "eng-cro-croatia-scorers": ["Baturina", "Musa"],
    "ger-cuw-brace": ["Havertz", "45", "88"],
    "ger-cuw-cuw-goal": ["21", "Comenencia", "16"],
    "ger-cuw-xg": ["4.82", "0.44"],
    "mex-rsa-reds": ["Sithole", "Zwane", "Montes"],
    "mex-rsa-mex-tps": ["9", "62", "67"],
}


@pytest.mark.parametrize("question_id,literals", LITERAL_FACTS.items())
def test_literal_facts_appear_in_tool_output(question_id, literals):
    question = next(q for q in QUESTIONS if q["id"] == question_id)
    text = _tool_text(question["match_id"])
    for literal in literals:
        assert literal in text, f"{question_id}: {literal!r} not in tool output"


def test_derived_facts():
    # Final: Argentina's yellow cards and the only turning point.
    final = get_match_summary(104)
    argentina = next(t for t in final["team_stats"] if t["team"] == "Argentina")
    assert argentina["yellow_cards"] == 5
    assert [(p["team"], p["start_minute"], p["end_minute"]) for p in get_turning_points(104)["turning_points"]] == [
        ("Spain", 101, 106)
    ]

    # Australia v Egypt: Egypt won the shootout 4-2; biggest swing is Egypt 116-121.
    aus_egy = get_match_summary(86)
    assert aus_egy["penalty_shootout"] == {"home": 2, "away": 4}
    biggest = max(get_turning_points(86)["turning_points"], key=lambda p: p["momentum_change"])
    assert (biggest["team"], biggest["start_minute"], biggest["end_minute"]) == ("Egypt", 116, 121)

    # France v England: Saka's hat-trick, Mbappe's two goals, England's five turning points.
    goals = get_match_summary(103)["goals"]
    assert [g["minute"] for g in goals if g["player"] == "Bukayo Ayoyinka Saka"] == ["37", "45", "87"]
    assert [g["minute"] for g in goals if g["player"] == "Kylian Mbappe"] == ["48", "66"]
    assert get_turning_points(103, "England")["count"] == 5
    first_france = min(get_turning_points(103, "France")["turning_points"], key=lambda p: p["start_minute"])
    assert first_france["end_minute"] == 48

    # England v Croatia: 2-2 at half-time; England 11 shots on target to Croatia's 5.
    first_half = [g for g in get_match_summary(22)["goals"] if int(g["minute"]) <= 45]
    assert sum(g["team"] == "England" for g in first_half) == 2
    assert sum(g["team"] == "Croatia" for g in first_half) == 2
    sot = {t["team"]: t["shots_on_target"] for t in get_match_summary(22)["team_stats"]}
    assert sot == {"England": 11, "Croatia": 5}

    # Germany v Curacao: Havertz scored twice; Curacao's turning point was 16-21.
    ger = get_match_summary(9)["goals"]
    assert [g["minute"] for g in ger if g["player"] == "Kai Lukas Havertz"] == ["45", "88"]
    assert [(p["start_minute"], p["end_minute"]) for p in get_turning_points(9, "Curaçao")["turning_points"]] == [(16, 21)]

    # Mexico v South Africa: three red cards; Mexico turning points 4-9 and 62-67.
    reds = [e["player"] for e in get_events(1)["events"] if e["event_type"] == "Red Card"]
    assert len(reds) == 3
    assert [(p["start_minute"], p["end_minute"]) for p in get_turning_points(1, "Mexico")["turning_points"]] == [
        (4, 9),
        (62, 67),
    ]


def test_trick_questions_ask_for_data_the_tools_do_not_have():
    note = "passes, shots, tackles, substitutions and formations are not tracked"
    trick_matches = {q["match_id"] for q in QUESTIONS if q["trick"]}
    # Drop the one sentence that lists what is NOT tracked, then nothing may remain.
    tool_text = " ".join(_tool_text(m).lower().replace(note, "") for m in trick_matches)
    for word in ["pass", "formation", "attendance", "substitut", "weather"]:
        assert word not in tool_text
