# MatchIQ

**Explainable momentum analytics for all 104 FIFA World Cup 2026 matches.**

**Live demo: [matchiq-nine.vercel.app](https://matchiq-nine.vercel.app)**

Box scores show who had the ball. MatchIQ shows *when* a match swung. It turns
raw match events into a minute-by-minute momentum score for each team, detects
the turning points where momentum changed most, and explains each match using
only facts it can calculate.

## What it does

- **Momentum model.** Each event gets a weight (goal +5, shot on target +2,
  corner +1, red card −4, and so on). Momentum is the rolling sum over a
  5-minute window, per team, per minute. See [docs/MOMENTUM_MODEL.md](docs/MOMENTUM_MODEL.md).
- **Turning-point detection.** Flags any 5-minute stretch where a team's
  momentum rises by 5 or more, links the match events within 2 minutes of it,
  and removes overlapping detections.
- **Fact-only explanations.** Fan, player, and coach views summarize each match
  without inventing causes: momentum shifted *near* an event, not *because of* it.
- **Match dashboard.** Interactive Plotly momentum chart, team stats, turning
  points, and an event timeline for every match.
- **Tournament overview.** Champion and podium, headline totals, all 12 group
  tables, the full knockout bracket, the biggest momentum swings, and the top
  scorers and assisters.
- **Team comparison.** Any two teams side by side: record, goals and xG,
  per-match averages, head-to-head results, and a chart of when in a match each
  team builds momentum.
- **Player comparison.** Tournament stats for all 1,248 squad players, a
  searchable and sortable leaderboard, and a head-to-head view with per-90 rates.

## Stack

| Layer | Tools |
| --- | --- |
| Data and modeling | Python, pandas |
| API | FastAPI, tested with pytest (Python 3.11+) |
| Frontend | Next.js, React, TypeScript, Plotly |
| Hosting | Vercel (static data export) |

## Data

CSV files from the [FIFA World Cup 2026 Dataset](https://github.com/mominullptr/FIFA-World-Cup-2026-Dataset) (CC0), copied from its
`data/csv/` folder: `teams.csv` (48 teams), `matches.csv` (104 matches),
`match_events.csv`, `match_team_stats.csv`, `squads_and_players.csv`,
`player_stats.csv`, `tournament_stages.csv`, and `venues.csv`. Column
definitions are in [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md). Raw CSVs
go in `data/raw/` and are not committed.

## Run it locally

Backend API:

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload    # docs at http://127.0.0.1:8000/docs
                                           # /matches, /tournament, /teams, /players
python -m pytest tests
```

Frontend (reads the exported JSON in `frontend/public/data/`):

```bash
cd frontend
npm install
npm run dev                                # http://localhost:3000
```

To point the frontend at the live API instead, set
`NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000`.

## Refresh the hosted data

The hosted site needs no backend. After changing the model or the data,
regenerate the static JSON (matches, tournament, teams, and players) and commit
it:

```bash
cd backend
python -m scripts.export_static
```

## Explanation rule

The explanation layer only uses facts calculated by the app. It never invents
events, players, statistics, tactics, or causes.

```text
Correct: Momentum shifted near an event.
Avoid:   Momentum shifted because of an event.
```
