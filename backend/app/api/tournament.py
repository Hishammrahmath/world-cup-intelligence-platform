from fastapi import APIRouter, HTTPException

from app.services.tournament_service import (
    build_player_stats,
    build_team_profiles,
    build_tournament_overview,
    get_player,
    get_team_profile,
)


router = APIRouter(tags=["tournament"])


@router.get("/tournament")
def tournament_overview() -> dict:
    return {"tournament": build_tournament_overview()}


@router.get("/teams")
def list_teams() -> dict:
    return {"teams": build_team_profiles()}


@router.get("/teams/{team_id}")
def team_profile(team_id: int) -> dict:
    try:
        return {"team": get_team_profile(team_id)}
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Team not found for team_id: {team_id}")


@router.get("/players")
def list_players() -> dict:
    return {"players": build_player_stats()}


@router.get("/players/{player_id}")
def player_detail(player_id: int) -> dict:
    try:
        return {"player": get_player(player_id)}
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Player not found for player_id: {player_id}")
