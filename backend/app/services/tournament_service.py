"""Tournament-wide analytics: group tables, knockout bracket, team profiles,
player stats, and highlights.

Every number here is calculated from the dataset. Like the match summaries,
nothing is invented: a team "reached" a stage only if it played a match there.
"""

from datetime import date
from functools import lru_cache

import pandas as pd

from app.services.data_loader import load_all_data, load_extra_data
from app.services.momentum_engine import (
    calculate_momentum_by_minute,
    get_event_weight,
    parse_match_minute,
)
from app.services.turning_points import find_turning_points


GROUP_STAGE_ID = 1
FINAL_STAGE_ID = 7
THIRD_PLACE_STAGE_ID = 6
TOURNAMENT_START = date(2026, 6, 11)

# Match periods used to show when a team builds momentum and scores.
PERIODS = [
    ("0-15", 0, 15),
    ("16-30", 16, 30),
    ("31-45", 31, 45),
    ("46-60", 46, 60),
    ("61-75", 61, 75),
    ("76-90", 76, 90),
    ("90+", 91, 10_000),
]

TEAM_STAT_COLUMNS = [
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


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------


def _clean(value):
    """Convert pandas/numpy values to plain JSON-friendly Python values."""
    if value is None:
        return None
    if isinstance(value, float) and pd.isna(value):
        return None
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, float) and pd.isna(value):
        return None
    return value


def _round(value: float | None, digits: int = 2) -> float | None:
    if value is None or pd.isna(value):
        return None
    return round(float(value), digits)


def match_winner_id(match: pd.Series) -> int | None:
    """Winner of a completed match, using penalties when the score is level."""
    if match["status"] != "Completed":
        return None

    home_id = int(match["home_team_id"])
    away_id = int(match["away_team_id"])

    if match["home_score"] > match["away_score"]:
        return home_id
    if match["away_score"] > match["home_score"]:
        return away_id

    home_pens = match.get("home_penalty_score")
    away_pens = match.get("away_penalty_score")
    if pd.notna(home_pens) and pd.notna(away_pens) and home_pens != away_pens:
        return home_id if home_pens > away_pens else away_id

    return None


def _period_label(minute: int) -> str:
    for label, start, end in PERIODS:
        if start <= minute <= end:
            return label
    return PERIODS[-1][0]


@lru_cache(maxsize=1)
def _datasets() -> dict[str, pd.DataFrame]:
    data = load_all_data()
    data.update(load_extra_data())
    return data


def clear_cache() -> None:
    _datasets.cache_clear()
    _match_analysis.cache_clear()


@lru_cache(maxsize=1)
def _match_analysis() -> dict[int, dict]:
    """Momentum and turning points for every match, computed once."""
    data = _datasets()
    events = data["events"]
    results = {}

    for _, match in data["matches"].iterrows():
        match_id = int(match["match_id"])
        team_ids = [int(match["home_team_id"]), int(match["away_team_id"])]
        match_events = events[events["match_id"] == match_id]
        momentum = calculate_momentum_by_minute(match_events, team_ids)
        results[match_id] = {
            "momentum": momentum,
            "turning_points": find_turning_points(momentum, match_events),
        }

    return results


def _team_lookup() -> dict[int, dict]:
    teams = _datasets()["teams"]
    return {
        int(row["team_id"]): {
            "team_id": int(row["team_id"]),
            "team_name": row["team_name"],
            "fifa_code": row["fifa_code"],
        }
        for _, row in teams.iterrows()
    }


def _stage_names() -> dict[int, str]:
    stages = _datasets()["stages"]
    return {int(row["stage_id"]): row["stage_name"] for _, row in stages.iterrows()}


def _match_card(match: pd.Series, teams: dict[int, dict], stages: dict[int, str]) -> dict:
    home_id = int(match["home_team_id"])
    away_id = int(match["away_team_id"])
    return {
        "match_id": int(match["match_id"]),
        "date": match["date"],
        "stage_id": int(match["stage_id"]),
        "stage_name": stages.get(int(match["stage_id"])),
        "home_team": teams.get(home_id),
        "away_team": teams.get(away_id),
        "home_score": _clean(match["home_score"]),
        "away_score": _clean(match["away_score"]),
        "home_penalty_score": _clean(match.get("home_penalty_score")),
        "away_penalty_score": _clean(match.get("away_penalty_score")),
        "result_type": _clean(match.get("result_type")),
        "winner_team_id": match_winner_id(match),
    }


# ---------------------------------------------------------------------------
# Tournament overview
# ---------------------------------------------------------------------------


def build_group_tables() -> list[dict]:
    data = _datasets()
    teams = data["teams"]
    matches = data["matches"]
    group_matches = matches[
        (matches["stage_id"] == GROUP_STAGE_ID) & (matches["status"] == "Completed")
    ]
    knockout_team_ids = set(
        matches.loc[matches["stage_id"] > GROUP_STAGE_ID, "home_team_id"]
    ) | set(matches.loc[matches["stage_id"] > GROUP_STAGE_ID, "away_team_id"])

    rows = {
        int(team["team_id"]): {
            "team_id": int(team["team_id"]),
            "team_name": team["team_name"],
            "fifa_code": team["fifa_code"],
            "group": team["group_letter"],
            "played": 0,
            "won": 0,
            "drawn": 0,
            "lost": 0,
            "goals_for": 0,
            "goals_against": 0,
            "goal_difference": 0,
            "points": 0,
            "advanced": int(team["team_id"]) in knockout_team_ids,
        }
        for _, team in teams.iterrows()
    }

    for _, match in group_matches.iterrows():
        sides = [
            (int(match["home_team_id"]), int(match["home_score"]), int(match["away_score"])),
            (int(match["away_team_id"]), int(match["away_score"]), int(match["home_score"])),
        ]
        for team_id, scored, conceded in sides:
            row = rows[team_id]
            row["played"] += 1
            row["goals_for"] += scored
            row["goals_against"] += conceded
            if scored > conceded:
                row["won"] += 1
                row["points"] += 3
            elif scored == conceded:
                row["drawn"] += 1
                row["points"] += 1
            else:
                row["lost"] += 1

    for row in rows.values():
        row["goal_difference"] = row["goals_for"] - row["goals_against"]

    tables = []
    for group in sorted({row["group"] for row in rows.values()}):
        standings = sorted(
            (row for row in rows.values() if row["group"] == group),
            key=lambda r: (-r["points"], -r["goal_difference"], -r["goals_for"], r["team_name"]),
        )
        for position, row in enumerate(standings, start=1):
            row["position"] = position
        tables.append({"group": group, "standings": standings})

    return tables


def build_knockout_bracket() -> list[dict]:
    data = _datasets()
    matches = data["matches"]
    teams = _team_lookup()
    stages = _stage_names()
    rounds = []

    order = _bracket_order(matches)

    # The third-place match is shown after the final, outside the main tree.
    stage_ids = sorted(
        (int(s) for s in matches["stage_id"].unique()),
        key=lambda s: (s == THIRD_PLACE_STAGE_ID, s),
    )
    for stage_id in stage_ids:
        if stage_id == GROUP_STAGE_ID:
            continue
        stage_matches = matches[matches["stage_id"] == stage_id].copy()
        stage_matches["slot"] = stage_matches["match_id"].map(order).fillna(10_000)
        stage_matches = stage_matches.sort_values(["slot", "match_id"])
        rounds.append(
            {
                "stage_id": int(stage_id),
                "stage_name": stages.get(int(stage_id)),
                "matches": [_match_card(m, teams, stages) for _, m in stage_matches.iterrows()],
            }
        )

    return rounds


def _bracket_order(matches: pd.DataFrame) -> dict[int, int]:
    """Order knockout matches so each match sits next to the two that fed it.

    Walks back from the final: a match's feeders are the previous-round matches
    its two teams played in. Returns match_id -> slot within its round.
    """
    knockout_stages = sorted(
        int(s) for s in matches["stage_id"].unique()
        if int(s) not in (GROUP_STAGE_ID, THIRD_PLACE_STAGE_ID)
    )
    if not knockout_stages:
        return {}

    order: dict[int, int] = {}
    current = matches[matches["stage_id"] == knockout_stages[-1]].sort_values("match_id")
    for slot, match_id in enumerate(current["match_id"]):
        order[int(match_id)] = slot

    for later, earlier in zip(knockout_stages[::-1], knockout_stages[::-1][1:]):
        later_matches = matches[matches["stage_id"] == later].copy()
        later_matches["slot"] = later_matches["match_id"].map(order)
        earlier_matches = matches[matches["stage_id"] == earlier]
        next_slot = 0
        for _, match in later_matches.sort_values(["slot", "match_id"]).iterrows():
            for team_id in (match["home_team_id"], match["away_team_id"]):
                feeder = earlier_matches[
                    (earlier_matches["home_team_id"] == team_id)
                    | (earlier_matches["away_team_id"] == team_id)
                ]
                if not feeder.empty and int(feeder.iloc[0]["match_id"]) not in order:
                    order[int(feeder.iloc[0]["match_id"])] = next_slot
                    next_slot += 1

    return order


def build_podium() -> dict:
    matches = _datasets()["matches"]
    teams = _team_lookup()
    podium = {"champion": None, "runner_up": None, "third_place": None}

    final = matches[matches["stage_id"] == FINAL_STAGE_ID]
    if not final.empty:
        match = final.iloc[0]
        winner = match_winner_id(match)
        if winner is not None:
            loser = (
                int(match["away_team_id"])
                if winner == int(match["home_team_id"])
                else int(match["home_team_id"])
            )
            podium["champion"] = teams.get(winner)
            podium["runner_up"] = teams.get(loser)
            podium["final_match_id"] = int(match["match_id"])

    third = matches[matches["stage_id"] == THIRD_PLACE_STAGE_ID]
    if not third.empty:
        winner = match_winner_id(third.iloc[0])
        if winner is not None:
            podium["third_place"] = teams.get(winner)

    return podium


def build_tournament_totals() -> dict:
    data = _datasets()
    matches = data["matches"]
    completed = matches[matches["status"] == "Completed"]
    stats = data["team_stats"]
    events = data["events"]
    goals = int(completed["home_score"].sum() + completed["away_score"].sum())

    return {
        "matches_played": int(len(completed)),
        "goals": goals,
        "goals_per_match": _round(goals / len(completed)) if len(completed) else None,
        "yellow_cards": int(stats["yellow_cards"].sum()),
        "red_cards": int(stats["red_cards"].sum() + stats["second_yellow_cards"].sum()),
        "extra_time_matches": int((completed["result_type"] == "AET").sum()),
        "penalty_shootouts": int((completed["result_type"] == "Penalties").sum()),
        "own_goals": int((events["event_type"] == "Own Goal").sum()),
        "turning_points": sum(len(a["turning_points"]) for a in _match_analysis().values()),
    }


def build_highlights() -> dict:
    data = _datasets()
    matches = data["matches"]
    teams = _team_lookup()
    stages = _stage_names()
    analysis = _match_analysis()
    match_rows = {int(m["match_id"]): m for _, m in matches.iterrows()}

    swings = []
    for match_id, result in analysis.items():
        for point in result["turning_points"]:
            swings.append(
                {
                    "match": _match_card(match_rows[match_id], teams, stages),
                    "team": teams.get(point["team_id"]),
                    "start_minute": point["start_minute"],
                    "end_minute": point["end_minute"],
                    "change_size": point["change_size"],
                }
            )
    swings.sort(key=lambda s: (-s["change_size"], s["match"]["match_id"]))

    scoring = matches.assign(total=matches["home_score"] + matches["away_score"])
    scoring = scoring.sort_values(["total", "match_id"], ascending=[False, True]).head(6)

    by_turning_points = sorted(
        analysis.items(), key=lambda item: (-len(item[1]["turning_points"]), item[0])
    )[:6]

    return {
        "biggest_swings": swings[:8],
        "highest_scoring": [_match_card(m, teams, stages) for _, m in scoring.iterrows()],
        "most_turning_points": [
            {
                "match": _match_card(match_rows[match_id], teams, stages),
                "turning_point_count": len(result["turning_points"]),
            }
            for match_id, result in by_turning_points
        ],
    }


def build_tournament_overview() -> dict:
    players = build_player_stats()
    scorers = sorted(
        (p for p in players if p["goals"] > 0),
        key=lambda p: (-p["goals"], -p["assists"], p["minutes_played"], p["player_name"]),
    )
    assisters = sorted(
        (p for p in players if p["assists"] > 0),
        key=lambda p: (-p["assists"], -p["goals"], p["minutes_played"], p["player_name"]),
    )

    return {
        "totals": build_tournament_totals(),
        "podium": build_podium(),
        "groups": build_group_tables(),
        "knockout": build_knockout_bracket(),
        "highlights": build_highlights(),
        "top_scorers": [_player_brief(p) for p in scorers[:10]],
        "top_assists": [_player_brief(p) for p in assisters[:10]],
    }


def _player_brief(player: dict) -> dict:
    keys = ["player_id", "player_name", "team_id", "fifa_code", "position", "goals", "assists",
            "minutes_played"]
    return {key: player[key] for key in keys}


# ---------------------------------------------------------------------------
# Team profiles
# ---------------------------------------------------------------------------


def _stage_reached(team_id: int, team_matches: pd.DataFrame, stages: dict[int, str]) -> str:
    if team_matches.empty:
        return "Did not play"

    last = team_matches.sort_values(["stage_id", "match_id"]).iloc[-1]
    stage_id = int(last["stage_id"])
    winner = match_winner_id(last)

    if stage_id == FINAL_STAGE_ID:
        return "Champion" if winner == team_id else "Runner-up"
    if stage_id == THIRD_PLACE_STAGE_ID:
        return "Third place" if winner == team_id else "Fourth place"
    if stage_id == GROUP_STAGE_ID:
        return "Group Stage"
    return stages.get(stage_id, f"Stage {stage_id}")


def build_team_profiles() -> list[dict]:
    data = _datasets()
    teams = data["teams"]
    matches = data["matches"]
    stats = data["team_stats"]
    events = data["events"].copy()
    events["minute_number"] = events["minute"].apply(parse_match_minute)
    events["period"] = events["minute_number"].apply(_period_label)
    events["weight"] = events["event_type"].apply(get_event_weight)
    analysis = _match_analysis()
    lookup = _team_lookup()
    stages = _stage_names()

    profiles = []
    for _, team in teams.iterrows():
        team_id = int(team["team_id"])
        team_matches = matches[
            ((matches["home_team_id"] == team_id) | (matches["away_team_id"] == team_id))
            & (matches["status"] == "Completed")
        ].sort_values("match_id")
        played = len(team_matches)
        team_stats = stats[stats["team_id"] == team_id]
        team_events = events[events["team_id"] == team_id]

        record = {"won": 0, "drawn": 0, "lost": 0}
        goals_for = goals_against = 0
        xg_for = xg_against = 0.0
        match_list = []
        turning_point_count = 0
        biggest_swing = None

        for _, match in team_matches.iterrows():
            is_home = int(match["home_team_id"]) == team_id
            scored = int(match["home_score"] if is_home else match["away_score"])
            conceded = int(match["away_score"] if is_home else match["home_score"])
            opponent_id = int(match["away_team_id"] if is_home else match["home_team_id"])
            goals_for += scored
            goals_against += conceded
            xg_for += float(match["home_xg"] if is_home else match["away_xg"])
            xg_against += float(match["away_xg"] if is_home else match["home_xg"])

            winner = match_winner_id(match)
            if winner == team_id:
                result = "W"
                record["won"] += 1
            elif winner is None:
                result = "D"
                record["drawn"] += 1
            else:
                result = "L"
                record["lost"] += 1

            match_id = int(match["match_id"])
            team_points = [
                p for p in analysis[match_id]["turning_points"] if p["team_id"] == team_id
            ]
            turning_point_count += len(team_points)
            for point in team_points:
                if biggest_swing is None or point["change_size"] > biggest_swing["change_size"]:
                    biggest_swing = {
                        "match_id": match_id,
                        "opponent": lookup.get(opponent_id),
                        "start_minute": point["start_minute"],
                        "end_minute": point["end_minute"],
                        "change_size": point["change_size"],
                    }

            pens_for = match["home_penalty_score"] if is_home else match["away_penalty_score"]
            pens_against = match["away_penalty_score"] if is_home else match["home_penalty_score"]
            match_list.append(
                {
                    "match_id": match_id,
                    "date": match["date"],
                    "stage_name": stages.get(int(match["stage_id"])),
                    "opponent": lookup.get(opponent_id),
                    "goals_for": scored,
                    "goals_against": conceded,
                    "penalties_for": _clean(pens_for),
                    "penalties_against": _clean(pens_against),
                    "result_type": _clean(match["result_type"]),
                    "result": result,
                    "turning_points": len(team_points),
                }
            )

        averages = {
            column: _round(team_stats[column].mean(), 1) if not team_stats.empty else None
            for column in TEAM_STAT_COLUMNS
        }

        momentum_by_period = []
        for label, _, _ in PERIODS:
            period_events = team_events[team_events["period"] == label]
            momentum_by_period.append(
                {
                    "period": label,
                    "event_score_per_match": _round(period_events["weight"].sum() / played)
                    if played
                    else 0.0,
                    "goals": int((period_events["event_type"] == "Goal").sum()),
                }
            )

        profiles.append(
            {
                "team_id": team_id,
                "team_name": team["team_name"],
                "fifa_code": team["fifa_code"],
                "group": team["group_letter"],
                "confederation": team["confederation"],
                "fifa_ranking": _clean(team["fifa_ranking_pre_tournament"]),
                "elo_rating": _clean(team["elo_rating"]),
                "manager_name": team["manager_name"],
                "stage_reached": _stage_reached(team_id, team_matches, stages),
                "played": played,
                **record,
                "goals_for": goals_for,
                "goals_against": goals_against,
                "goals_per_match": _round(goals_for / played) if played else None,
                "conceded_per_match": _round(goals_against / played) if played else None,
                "xg_for": _round(xg_for),
                "xg_against": _round(xg_against),
                "goals_minus_xg": _round(goals_for - xg_for),
                "clean_sheets": sum(1 for m in match_list if m["goals_against"] == 0),
                "turning_points": turning_point_count,
                "turning_points_per_match": _round(turning_point_count / played) if played else None,
                "biggest_swing": biggest_swing,
                "per_match": averages,
                "momentum_by_period": momentum_by_period,
                "matches": match_list,
            }
        )

    return profiles


def get_team_profile(team_id: int) -> dict:
    for profile in build_team_profiles():
        if profile["team_id"] == team_id:
            return profile
    raise ValueError(f"Team not found for team_id: {team_id}")


# ---------------------------------------------------------------------------
# Player stats
# ---------------------------------------------------------------------------


def _age_on(date_of_birth: str, on: date) -> int | None:
    try:
        born = date.fromisoformat(str(date_of_birth))
    except ValueError:
        return None
    return on.year - born.year - ((on.month, on.day) < (born.month, born.day))


def _per_90(value: int, minutes: int) -> float | None:
    # Per-90 rates are noisy for tiny samples, so require a full match of minutes.
    if minutes < 90:
        return None
    return _round(value * 90 / minutes)


def build_player_stats() -> list[dict]:
    data = _datasets()
    squads = data["players"]
    player_stats = data["player_stats"]
    matches = data["matches"]
    lookup = _team_lookup()
    potm_counts = matches["player_of_the_match_id"].dropna().astype(int).value_counts().to_dict()

    merged = squads.merge(
        player_stats.drop(columns=["player_name", "team_id", "position"]),
        on="player_id",
        how="left",
        suffixes=("_career", ""),
    )

    players = []
    for _, row in merged.iterrows():
        team_id = int(row["team_id"])
        team = lookup.get(team_id, {})
        minutes = int(row["minutes_played"]) if pd.notna(row["minutes_played"]) else 0
        goals = int(row["goals"]) if pd.notna(row["goals"]) else 0
        assists = int(row["assists"]) if pd.notna(row["assists"]) else 0
        is_goalkeeper = row["position"] == "GK"

        def stat(column: str) -> int:
            return int(row[column]) if pd.notna(row.get(column)) else 0

        players.append(
            {
                "player_id": int(row["player_id"]),
                "player_name": row["player_name"],
                "team_id": team_id,
                "team_name": team.get("team_name"),
                "fifa_code": team.get("fifa_code"),
                "position": row["position"],
                "club_team": _clean(row["club_team"]),
                "market_value_eur": _clean(row["market_value_eur"]),
                "caps": _clean(row["caps"]),
                "international_goals": _clean(row["goals_career"]),
                "age": _age_on(row["date_of_birth"], TOURNAMENT_START),
                "height_cm": _clean(row["height_cm"]),
                "matches_played": stat("matches_played"),
                "matches_started": stat("matches_started"),
                "minutes_played": minutes,
                "goals": goals,
                "assists": assists,
                "goal_contributions": goals + assists,
                "penalty_goals": stat("penalty_goals"),
                "own_goals": stat("own_goals"),
                "yellow_cards": stat("yellow_cards"),
                "red_cards": stat("red_cards") + stat("second_yellow_cards"),
                "player_of_the_match": int(potm_counts.get(int(row["player_id"]), 0)),
                "goals_per_90": _per_90(goals, minutes),
                "assists_per_90": _per_90(assists, minutes),
                "contributions_per_90": _per_90(goals + assists, minutes),
                "clean_sheets": stat("clean_sheets") if is_goalkeeper else None,
                "saves": stat("saves") if is_goalkeeper else None,
                "goals_conceded": stat("goals_conceded") if is_goalkeeper else None,
            }
        )

    return players


def get_player(player_id: int) -> dict:
    for player in build_player_stats():
        if player["player_id"] == player_id:
            return player
    raise ValueError(f"Player not found for player_id: {player_id}")
