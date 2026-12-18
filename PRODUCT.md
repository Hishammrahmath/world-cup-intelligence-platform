# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Recruiters and hiring managers (primary).** MatchIQ is the owner's portfolio project. These visitors open the live link from a resume or profile, skim for under a minute, and judge whether this is a credible, well-engineered data product. They should see the product working, not read about it.
- **Football fans.** People who followed the FIFA World Cup 2026 and want to relive when and how matches swung.
- **Analysts and coaches.** People who want precise match data, momentum timelines, and side-by-side comparisons.

## Product Purpose

MatchIQ turns the raw event log of every FIFA World Cup 2026 match into a minute-by-minute momentum score per team, detects the turning points where momentum swung, and explains each match using only facts it can calculate. Success: a visitor understands within seconds that MatchIQ shows *when* a match swung, and can explore any of the 104 matches, the tournament, teams and players.

## Positioning

Box scores show who had the ball; MatchIQ shows when the match turned. Its mechanism is an explainable, event-weighted momentum model plus a turning-point detector, and an AI analyst (Claude) that answers questions grounded only in that data, citing minutes, and refusing when the data can't answer.

## Operating Context

- Static Next.js site on Vercel (matchiq-nine.vercel.app) reading exported JSON; one separate FastAPI function (matchiq-api-olive.vercel.app) serves `POST /api/ask`.
- Pages: Matches (`/?match=ID`, the momentum dashboard with Fan / Player / Coach explanation views and Ask the Analyst), Tournament (`/tournament`), Teams (`/teams`, two-team comparison), Players (`/players`, leaderboard and head-to-head).
- Visitors arrive mostly on desktop from a link; mobile must work fully.

## Capabilities and Constraints

- Data: 48 teams, 104 matches, match events (goals, assists, shots, cards, corners, VAR, shootouts), team stats, 1,248 squad players. No passes, formations, attendance, weather or substitutions.
- Momentum weights: goal +5, assist +2, shot on target +2, shot +1, corner +1, VAR review +1, shootout goal +3, shootout miss −3, yellow −1, red −4; rolling 5-minute sum. Turning point: a team's momentum rises by 5 or more versus 5 minutes earlier.
- Explanation rule: momentum shifted *near* an event, never *because of* it.
- Charts use Plotly (may be restyled or replaced). Ask the Analyst is hidden when `NEXT_PUBLIC_ANALYST_API_URL` is unset.
- All existing pages, data, and functions must keep working; `/?match=ID` links must keep resolving.

## Brand Commitments

- The product name **MatchIQ** stays. Logo, colors and type are open.
- User-cited references for craft and features (not to be copied): olive-oak-cafe.vercel.app (intro reveal, expressive display type, marquee, floating bottom action dock, live status pill) and renaroapp.com (product demonstrated live in the first viewport, animated glowing line, transcript-style AI demo). These set the finish bar and the kind of motion and demonstration wanted.

## Evidence on Hand

- Real data for all 104 matches in `data/raw/` and `frontend/public/data/`; e.g. the Final: Spain 1–0 Argentina after extra time, Ferran Torres 106', one turning point (Spain 101'–106', +7).
- No testimonials, users, press, or usage numbers exist; do not invent any. Eval numbers for the analyst are not measured yet and must not be shown until they are.

## Product Principles

1. Show the mechanism working before explaining it.
2. Every number on screen comes from the data; nothing is invented or implied.
3. Causation is never claimed: near, not because.
4. Dense data stays legible; polish never costs readability.
5. A first-time visitor knows what this is within seconds.

## Accessibility & Inclusion

Keyboard-reachable controls, visible focus, sufficient contrast for chart labels and small text, and reduced-motion support for any intro or animated line.
