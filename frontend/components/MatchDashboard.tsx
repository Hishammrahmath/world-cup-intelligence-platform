"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  ANALYST_API_URL,
  getMatchDashboard,
  getMatchList,
  type MatchDashboardData,
  type MatchListItem,
  type Team,
} from "@/lib/api";
import { SELECT_EVENT, announceMatch } from "@/lib/album";
import AskAnalyst from "./AskAnalyst";
import EventTimeline from "./EventTimeline";
import MomentumChart from "./MomentumChart";
import StatsTable from "./StatsTable";
import TurningPointsPanel from "./TurningPointsPanel";

type ViewMode = "fan" | "player" | "coach";

const MODES: Array<{ id: ViewMode; label: string }> = [
  { id: "fan", label: "Fan" },
  { id: "player", label: "Player" },
  { id: "coach", label: "Coach" },
];

export default function MatchDashboard({ initialMatchId }: { initialMatchId: number }) {
  const [matchList, setMatchList] = useState<MatchListItem[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<number | null>(null);
  const [activeMode, setActiveMode] = useState<ViewMode>("fan");
  const [data, setData] = useState<MatchDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fromUrl = Number(new URLSearchParams(window.location.search).get("match"));
    setActiveMatchId(Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : initialMatchId);

    getMatchList()
      .then(setMatchList)
      .catch(() => setMatchList([]));

    const onSelect = (event: Event) => selectMatch((event as CustomEvent<number>).detail);
    window.addEventListener(SELECT_EVENT, onSelect);
    return () => window.removeEventListener(SELECT_EVENT, onSelect);
  }, [initialMatchId]);

  useEffect(() => {
    if (activeMatchId == null) return;
    let isCurrent = true;
    setIsLoading(true);
    setError(null);
    announceMatch(activeMatchId);

    getMatchDashboard(activeMatchId)
      .then((dashboardData) => isCurrent && setData(dashboardData))
      .catch((requestError: Error) => {
        if (isCurrent) {
          setError(`Match ${activeMatchId} could not be loaded (${requestError.message}).`);
          setData(null);
        }
      })
      .finally(() => isCurrent && setIsLoading(false));

    return () => {
      isCurrent = false;
    };
  }, [activeMatchId]);

  const teamsById = useMemo(() => new Map(data?.teams.map((team) => [team.team_id, team]) ?? []), [data]);
  const homeTeam = data ? teamsById.get(data.match.home_team_id) : undefined;
  const awayTeam = data ? teamsById.get(data.match.away_team_id) : undefined;
  const players = data?.context?.players ?? {};

  function selectMatch(matchId: number) {
    setActiveMatchId(matchId);
    const url = new URL(window.location.href);
    url.searchParams.set("match", String(matchId));
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const explanation =
    data == null
      ? ""
      : activeMode === "fan"
        ? data.summary.fan_explanation
        : activeMode === "player"
          ? data.summary.player_explanation
          : data.summary.coach_explanation;

  return (
    <main className="sheet">
      <header className="pageHead">
        <span className="pageTag">No. {activeMatchId ?? "–"}</span>
        <div className="pageTitle">
          <h1>{data?.context?.stage_name ?? (data ? `Match ${data.match.match_id}` : "Match")}</h1>
          {data && (
            <p>
              {formatDate(data.match.date)}
              {data.context?.venue ? ` · ${data.context.venue}` : ""}
            </p>
          )}
        </div>
        <label className="selectBox matchPicker">
          <span className="srOnly">Choose a match</span>
          <select
            value={activeMatchId ?? ""}
            onChange={(event) => selectMatch(Number(event.target.value))}
          >
            {matchList.length === 0 && activeMatchId != null && <option value={activeMatchId}>Match {activeMatchId}</option>}
            {groupByStage(matchList).map(([stage, items]) => (
              <optgroup key={stage} label={stage}>
                {items.map((item) => (
                  <option key={item.match_id} value={item.match_id}>
                    {formatMatchOption(item)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </label>
      </header>

      {error && <div className="notice error">{error}</div>}
      {isLoading && !data && <ScoreSkeleton />}

      {data && homeTeam && awayTeam && (
        <div className={`matchBody ${isLoading ? "isLoading" : ""}`} key={data.match.match_id}>
          <ScoreSticker data={data} homeTeam={homeTeam} awayTeam={awayTeam} />

          <div className="matchGrid">
            <div className="matchCol main">
            <section className="sticker momentumCard">
              <div className="cardHead">
                <h2>Momentum</h2>
                <p>Rolling five-minute event score per team, minute by minute.</p>
                <ul className="seriesKey">
                  <li><i style={{ background: "var(--home)" }} />{homeTeam.team_name}</li>
                  <li><i style={{ background: "var(--away)" }} />{awayTeam.team_name}</li>
                </ul>
              </div>
              <MomentumChart
                momentum={data.momentum}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                turningPoints={data.turningPoints}
                events={data.events}
                players={players}
              />
            </section>

            {ANALYST_API_URL && (
              <TurningPointsPanel turningPoints={data.turningPoints} teamsById={teamsById} homeTeamId={homeTeam.team_id} players={players} />
            )}

            </div>
            <div className="matchCol side">
            {ANALYST_API_URL ? (
              <AskAnalyst
                matchId={data.match.match_id}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                turningPoints={data.turningPoints}
              />
            ) : (
              <TurningPointsPanel turningPoints={data.turningPoints} teamsById={teamsById} homeTeamId={homeTeam.team_id} players={players} />
            )}

            <section className="sticker storyCard">
              <div className="cardHead">
                <h2>The match in a paragraph</h2>
                <div className="segmented" role="tablist" aria-label="Explanation for">
                  {MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={activeMode === mode.id}
                      className={activeMode === mode.id ? "on" : ""}
                      onClick={() => setActiveMode(mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="story">{explanation}</p>
              <p className="fine">Written only from calculated facts: momentum shifts happen near events, never because of them.</p>
            </section>

            <StatsTable stats={data.stats} homeTeam={homeTeam} awayTeam={awayTeam} />

            </div>

            <section className="sticker timelineCard">
              <div className="cardHead">
                <h2>Event timeline</h2>
                <p>{data.events.length} tracked events</p>
              </div>
              <EventTimeline events={data.events} homeTeamId={homeTeam.team_id} teamsById={teamsById} players={players} />
            </section>
          </div>
        </div>
      )}
    </main>
  );
}

function ScoreSticker({ data, homeTeam, awayTeam }: { data: MatchDashboardData; homeTeam: Team; awayTeam: Team }) {
  const { match, context } = data;
  const pens =
    match.home_penalty_score != null && match.away_penalty_score != null
      ? `${match.home_penalty_score}–${match.away_penalty_score} on penalties`
      : null;
  const result = match.result_type && match.result_type !== "Regular" ? resultWord(match.result_type) : "Full time";
  const goals = data.events.filter((e) => e.event_type === "Goal" || e.event_type === "Own Goal");
  const scorers = (team: Team) =>
    goals
      .filter((g) => (g.event_type === "Goal" ? g.team_id === team.team_id : g.team_id !== team.team_id))
      .map((g) => `${context?.players[String(g.player_id)] ?? "Goal"}${g.event_type === "Own Goal" ? " (og)" : ""} ${g.minute}'`);

  return (
    <section className="scoreSticker" aria-label="Result">
      <TeamSide team={homeTeam} xg={match.home_xg} scorers={scorers(homeTeam)} side="home" />
      <div className="scoreCenter">
        <div className="scoreNumbers">
          <span>{match.home_score}</span>
          <i aria-hidden="true">–</i>
          <span>{match.away_score}</span>
        </div>
        <p>{pens ? `${result} · ${pens}` : result}</p>
        {context?.player_of_the_match && (
          <p className="potm">
            Player of the match <b>{context.player_of_the_match}</b>
          </p>
        )}
      </div>
      <TeamSide team={awayTeam} xg={match.away_xg} scorers={scorers(awayTeam)} side="away" />
    </section>
  );
}

function TeamSide({ team, xg, scorers, side }: { team: Team; xg: number; scorers: string[]; side: "home" | "away" }) {
  return (
    <div className={`teamSide ${side}`}>
      <span className="kit" style={{ background: `var(--${side}-ink)` }} aria-hidden="true">
        {team.fifa_code}
      </span>
      <h2>{team.team_name}</h2>
      <p className="xg">xG {xg.toFixed(2)}</p>
      {scorers.length > 0 && (
        <ul className="scorers">
          {scorers.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreSkeleton() {
  return (
    <div className="scoreSticker skeleton" aria-busy="true" aria-label="Loading match">
      <div />
      <div />
      <div />
    </div>
  );
}

function resultWord(resultType: string) {
  if (resultType === "AET") return "After extra time";
  if (resultType === "Penalties") return "After extra time";
  return resultType;
}

function formatDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function groupByStage(items: MatchListItem[]): Array<[string, MatchListItem[]]> {
  const groups = new Map<string, MatchListItem[]>();
  for (const item of items) {
    const stage = item.stage_name ?? "Matches";
    groups.set(stage, [...(groups.get(stage) ?? []), item]);
  }
  return [...groups.entries()];
}

function formatMatchOption(item: MatchListItem) {
  if (!item.home_team || !item.away_team) return `Match ${item.match_id} · ${item.date}`;
  return `#${item.match_id} · ${item.home_team} ${item.home_score}–${item.away_score} ${item.away_team}`;
}
