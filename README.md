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
- **Ask the Analyst.** Ask a question about any match in plain English. A
  Claude agent answers using only MatchIQ's own data, cites the minutes and
  turning points it used, and says so when the data can't answer.

## Stack

| Layer | Tools |
| --- | --- |
| Data and modeling | Python, pandas |
| API | FastAPI, tested with pytest (Python 3.11+) |
| Frontend | Next.js, React, TypeScript, Plotly |
| GenAI | Anthropic Python SDK, Claude Haiku 5.5, tool use |
| Hosting | Vercel: static site, plus one Python function for `/api/ask` |

## Data

CSV files from the [FIFA World Cup 2026 Dataset](https://github.com/mominullptr/FIFA-World-Cup-2026-Dataset) (CC0), copied from its
`data/csv/` folder: `teams.csv` (48 teams), `matches.csv` (104 matches),
`match_events.csv`, `match_team_stats.csv`, `squads_and_players.csv`,
`player_stats.csv`, `tournament_stages.csv`, and `venues.csv`. Column
definitions are in [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md). A pinned
copy of the CSVs (about 250 KB) is committed in `data/raw/` so the hosted API
can read them.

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

## Ask the Analyst (GenAI)

Each match page has an **Ask the Analyst** box. Questions like *"What was the
biggest momentum swing in the final?"* go to `POST /api/ask`, where Claude
answers by calling MatchIQ's own functions as tools. It never sees anything
except what those tools return.

```text
 Browser (static Next.js site, matchiq-nine.vercel.app)
   │  POST /api/ask {match_id, question}
   ▼
 FastAPI on Vercel (matchiq-api-olive.vercel.app)
   │  per-IP rate limit ─► 429
   │  validate match ─► 404
   ▼
 match_analyst.answer_question()            ┌──────────────────────────────┐
   │  loop (at most 5 tool calls)            │ analyst_tools.py              │
   ├──► Claude Haiku 5.5  ── tool_use ──────►│ get_match_summary             │
   │        ▲                                │ get_momentum_window(start,end)│
   │        └──────────── tool_result ◄──────│ get_turning_points(team)      │
   │                                         │ get_events(team, minutes)     │
   │                                         └──────────┬───────────────────┘
   │                                                    │ wraps existing code
   │                                   match_service · momentum · turning_points
   │                                                    │
   │                                              data/raw/*.csv
   ▼
 JSON answer: answer, answerable, cited_minutes,
 turning_points (only ones the detector really found), tools_used, usage, latency
```

**Grounding.** The system prompt allows only facts from tool results. Answers
cite minutes, and say momentum shifted *near* an event, never *because of* it.
Questions about data MatchIQ doesn't have (passes, formations, attendance,
weather, substitutions) return `answerable: false`. The final answer uses
structured output (a JSON schema). Any turning point Claude cites is checked
against the detector's real output before it reaches the page.

**Safety and cost.**
- The API key is read only from the `ANTHROPIC_API_KEY` environment variable
  (see `backend/.env.example`). `.env` files are gitignored.
- `max_tokens` is capped at 4,096, with at most 5 tool calls per question.
- Per-IP rate limit: 10 questions per 10 minutes by default
  (`ASK_RATE_LIMIT_REQUESTS`, `ASK_RATE_LIMIT_WINDOW_SECONDS`). It is kept in
  memory per server instance, so on serverless it is approximate.
- Every request logs one JSON line (`matchiq.analyst`) with the token counts,
  cost in USD, latency, and tool calls.

### Run it locally

```bash
cd backend
cp .env.example .env             # then put your key after ANTHROPIC_API_KEY=
set -a; source .env; set +a
python -m uvicorn app.main:app --reload
```

For the frontend box, set `NEXT_PUBLIC_ANALYST_API_URL=http://127.0.0.1:8000` in
`frontend/.env.local`. When it is unset, the box is hidden.

### Evals

`evals/questions.jsonl` holds 25 questions across 6 matches. Twenty are
factual. Each lists the facts a correct answer must contain, as regexes taken
from MatchIQ's data. Five are trick questions the data can't answer.
`backend/tests/test_eval_ground_truth.py` checks that every expected fact
really is in the tool output.

```bash
set -a; source backend/.env; set +a
backend/.venv/bin/python evals/run_evals.py
```

Grading is mechanical, with no LLM judge:

- **Grounded accuracy:** factual answers that contain every required fact.
- **Correct refusals:** trick questions answered with `answerable: false`.

The script also prints the average latency and the average cost per question,
and writes every answer to `evals/results/`.

**Measured results** (one run on 18 December 2026: `claude-haiku-5-5`, effort
medium, at most 5 tool calls; copied exactly from the script's output):

| Metric | Result |
|---|---|
| Grounded accuracy | 20/20 = 100.0% |
| Correct refusals (trick questions) | 5/5 = 100.0% |
| Average latency | 2904 ms (median 2540 ms) |
| Average cost per question | $0.000543 (total $0.013569 for 25 questions) |
| Average tokens | 6 in / 289 out |
| Errors | 0 |

The "in" token figure counts only uncached input. The system prompt and tool
definitions are prompt-cached, and the cost above includes those cache writes
and reads. This is a single run of 25 questions, so treat the accuracy as a
result on this eval set, not a general guarantee.

### Tests

`python -m pytest tests` (in `backend/`) runs the tool tests, the eval
ground-truth checks, and a mocked end-to-end test of `/api/ask`. That test
uses a fake Claude client, so no real API calls are made.
