import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.services.tournament_service import (
    build_group_tables,
    build_knockout_bracket,
    build_player_stats,
    build_podium,
    build_team_profiles,
    build_tournament_totals,
    match_winner_id,
)


client = TestClient(app)


def _match(home_score, away_score, home_pens=None, away_pens=None):
    return pd.Series(
        {
            "status": "Completed",
            "home_team_id": 1,
            "away_team_id": 2,
            "home_score": home_score,
            "away_score": away_score,
            "home_penalty_score": home_pens,
            "away_penalty_score": away_pens,
        }
    )


def test_match_winner_uses_score_then_penalties():
    assert match_winner_id(_match(2, 1)) == 1
    assert match_winner_id(_match(0, 3)) == 2
    assert match_winner_id(_match(1, 1)) is None
    assert match_winner_id(_match(1, 1, 3, 4)) == 2


def test_group_tables_cover_all_48_teams_in_12_groups():
    tables = build_group_tables()

    assert len(tables) == 12
    assert sum(len(table["standings"]) for table in tables) == 48
    for table in tables:
        points = [row["points"] for row in table["standings"]]
        assert points == sorted(points, reverse=True)
        assert all(row["played"] == 3 for row in table["standings"])


def test_32_teams_advance_from_the_group_stage():
    advanced = [row for table in build_group_tables() for row in table["standings"] if row["advanced"]]

    assert len(advanced) == 32


def test_knockout_bracket_has_expected_round_sizes():
    rounds = build_knockout_bracket()
    sizes = {round_["stage_name"]: len(round_["matches"]) for round_ in rounds}

    assert rounds[-1]["stage_name"] == "Third-place match"

    assert sizes == {
        "Round of 32": 16,
        "Round of 16": 8,
        "Quarter-finals": 4,
        "Semi-finals": 2,
        "Third-place match": 1,
        "Final": 1,
    }


def test_podium_has_three_different_teams():
    podium = build_podium()
    ids = {podium["champion"]["team_id"], podium["runner_up"]["team_id"], podium["third_place"]["team_id"]}

    assert len(ids) == 3


def test_total_goals_match_team_profiles():
    totals = build_tournament_totals()
    profiles = build_team_profiles()

    assert totals["matches_played"] == 104
    assert sum(p["goals_for"] for p in profiles) == totals["goals"]
    assert sum(p["goals_against"] for p in profiles) == totals["goals"]


def test_team_profiles_have_consistent_records():
    profiles = build_team_profiles()
    champions = [p for p in profiles if p["stage_reached"] == "Champion"]

    assert len(profiles) == 48
    assert len(champions) == 1
    for profile in profiles:
        assert profile["won"] + profile["drawn"] + profile["lost"] == profile["played"]
        assert len(profile["matches"]) == profile["played"]
        assert len(profile["momentum_by_period"]) == 7


def test_player_stats_cover_every_squad_player():
    players = build_player_stats()

    assert len(players) == 1248
    for player in players:
        assert player["goal_contributions"] == player["goals"] + player["assists"]
        if player["minutes_played"] < 90:
            assert player["goals_per_90"] is None
        if player["position"] != "GK":
            assert player["saves"] is None


def test_tournament_endpoints():
    assert client.get("/tournament").status_code == 200
    assert len(client.get("/teams").json()["teams"]) == 48
    assert client.get("/teams/1").json()["team"]["team_id"] == 1
    assert client.get("/teams/999").status_code == 404
    assert client.get("/players/1").json()["player"]["player_id"] == 1
    assert client.get("/players/99999").status_code == 404
