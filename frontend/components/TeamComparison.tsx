"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Data, Layout } from "plotly.js";
import { Activity, ArrowLeftRight, BarChart3, ListOrdered, Swords } from "lucide-react";
import { getTeams, type TeamProfile } from "@/lib/api";
import { CompareRow, PageHeader, StatusBanner, matchHref, readQuery, teamCode, writeQuery } from "./ui";

const Plot = dynamic(() => import("react-plotly.js"), { ssr: false });

const COLOR_A = "#e4572e";
const COLOR_B = "#1784cc";
// Darker shades of the team colours for text, borders and labels (AA on white).
const TEXT_A = "#b8401c";
const TEXT_B = "#0b6aa8";

export default function TeamComparison() {
  const [teams, setTeams] = useState<TeamProfile[]>([]);
  const [teamAId, setTeamAId] = useState<number | null>(null);
  const [teamBId, setTeamBId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTeams()
      .then((loaded) => {
        const byStage = [...loaded].sort(compareByFinish);
        const fromA = Number(readQuery("a"));
        const fromB = Number(readQuery("b"));
        const validA = loaded.some((t) => t.team_id === fromA) ? fromA : byStage[0]?.team_id;
        const fallbackB = byStage.find((t) => t.team_id !== validA)?.team_id ?? null;
        const validB = loaded.some((t) => t.team_id === fromB) && fromB !== validA ? fromB : fallbackB;
        setTeams(loaded);
        setTeamAId(validA ?? null);
        setTeamBId(validB);
      })
      .catch((requestError: Error) => setError(requestError.message));
  }, []);

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.team_name.localeCompare(b.team_name)),
    [teams],
  );
  const teamA = teams.find((team) => team.team_id === teamAId) ?? null;
  const teamB = teams.find((team) => team.team_id === teamBId) ?? null;

  function choose(side: "a" | "b", teamId: number) {
    if (side === "a") setTeamAId(teamId);
    else setTeamBId(teamId);
    writeQuery({ a: side === "a" ? teamId : teamAId, b: side === "b" ? teamId : teamBId });
  }

  function swap() {
    setTeamAId(teamBId);
    setTeamBId(teamAId);
    writeQuery({ a: teamBId, b: teamAId });
  }

  return (
    <main className="sheet">
      <PageHeader
        tag="48 teams"
        title="Teams"
        tagline="Put any two of the 48 teams side by side: results, per-match stats, xG, and when in a match each team builds momentum."
      >
        {teams.length > 0 && (
          <div className="pickerRow">
            <TeamSelect label="Team A" value={teamAId} teams={sortedTeams} onChange={(id) => choose("a", id)} color={TEXT_A} />
            <button type="button" className="iconButton" onClick={swap} aria-label="Swap teams">
              <ArrowLeftRight size={18} />
            </button>
            <TeamSelect label="Team B" value={teamBId} teams={sortedTeams} onChange={(id) => choose("b", id)} color={TEXT_B} />
          </div>
        )}
      </PageHeader>

      <StatusBanner error={error} loading={teams.length === 0 && !error} />

      {teamA && teamB && (
        <>
          <section className="matchHeader">
            <TeamHeader team={teamA} />
            <div className="scoreBlock">
              <div className="recordLine">
                <span style={{ color: TEXT_A }}>{teamA.won}-{teamA.drawn}-{teamA.lost}</span>
                <small>W-D-L</small>
                <span style={{ color: TEXT_B }}>{teamB.won}-{teamB.drawn}-{teamB.lost}</span>
              </div>
            </div>
            <TeamHeader team={teamB} alignRight />
          </section>

          <HeadToHead teamA={teamA} teamB={teamB} />

          <section className="dashboardGrid">
            <div className="panel">
              <div className="panelTitle">
                <BarChart3 size={18} />
                <h2>Results and Attack</h2>
              </div>
              <CompareHeader teamA={teamA} teamB={teamB} />
              <CompareRow label="Matches played" a={teamA.played} b={teamB.played} />
              <CompareRow label="Goals per match" a={teamA.goals_per_match} b={teamB.goals_per_match} format={fixed(2)} />
              <CompareRow label="Conceded per match" a={teamA.conceded_per_match} b={teamB.conceded_per_match} format={fixed(2)} lowerIsBetter />
              <CompareRow label="Clean sheets" a={teamA.clean_sheets} b={teamB.clean_sheets} />
              <CompareRow label="xG for" a={teamA.xg_for} b={teamB.xg_for} format={fixed(1)} />
              <CompareRow label="xG against" a={teamA.xg_against} b={teamB.xg_against} format={fixed(1)} lowerIsBetter />
              <CompareRow label="Goals minus xG" a={teamA.goals_minus_xg} b={teamB.goals_minus_xg} format={signed} />
              <CompareRow label="Turning points / match" a={teamA.turning_points_per_match} b={teamB.turning_points_per_match} format={fixed(2)} />
            </div>

            <div className="panel">
              <div className="panelTitle">
                <ListOrdered size={18} />
                <h2>Per-Match Averages</h2>
              </div>
              <CompareHeader teamA={teamA} teamB={teamB} />
              <CompareRow label="Possession %" a={teamA.per_match.possession_pct} b={teamB.per_match.possession_pct} format={fixed(1)} />
              <CompareRow label="Shots" a={teamA.per_match.total_shots} b={teamB.per_match.total_shots} format={fixed(1)} />
              <CompareRow label="Shots on target" a={teamA.per_match.shots_on_target} b={teamB.per_match.shots_on_target} format={fixed(1)} />
              <CompareRow label="Corners" a={teamA.per_match.corners} b={teamB.per_match.corners} format={fixed(1)} />
              <CompareRow label="Saves" a={teamA.per_match.saves} b={teamB.per_match.saves} format={fixed(1)} />
              <CompareRow label="Fouls" a={teamA.per_match.fouls} b={teamB.per_match.fouls} format={fixed(1)} lowerIsBetter />
              <CompareRow label="Yellow cards" a={teamA.per_match.yellow_cards} b={teamB.per_match.yellow_cards} format={fixed(1)} lowerIsBetter />
              <CompareRow label="Offsides" a={teamA.per_match.offsides} b={teamB.per_match.offsides} format={fixed(1)} lowerIsBetter />
            </div>

            <div className="widePanel">
              <div className="panelTitle">
                <Activity size={18} />
                <h2>When Each Team Builds Momentum</h2>
              </div>
              <p className="panelNote">
                Average event score per match in each 15-minute period, using the same weights as the momentum model.
                Goals scored in each period are shown on hover.
              </p>
              <PeriodChart teamA={teamA} teamB={teamB} />
            </div>

            <MatchList team={teamA} color={TEXT_A} />
            <MatchList team={teamB} color={TEXT_B} />
          </section>
        </>
      )}
    </main>
  );
}

function TeamSelect({
  label,
  value,
  teams,
  onChange,
  color,
}: {
  label: string;
  value: number | null;
  teams: TeamProfile[];
  onChange: (teamId: number) => void;
  color: string;
}) {
  return (
    <label className="pickerSelect" style={{ borderColor: color }}>
      <span style={{ color }}>{label}</span>
      <select value={value ?? ""} onChange={(event) => onChange(Number(event.target.value))}>
        {teams.map((team) => (
          <option key={team.team_id} value={team.team_id}>
            {team.team_name}
          </option>
        ))}
      </select>
    </label>
  );
}

function TeamHeader({ team, alignRight = false }: { team: TeamProfile; alignRight?: boolean }) {
  return (
    <div className={`teamBlock ${alignRight ? "alignRight" : ""}`}>
      <span>
        {team.fifa_code} · Group {team.group} · {team.confederation}
      </span>
      <strong>{team.team_name}</strong>
      <span className={`stageBadge ${team.stage_reached === "Champion" ? "gold" : ""}`}>{team.stage_reached}</span>
      <small className="mutedSmall">
        FIFA rank {team.fifa_ranking ?? "–"} · Elo {team.elo_rating ?? "–"} · {team.manager_name}
      </small>
    </div>
  );
}

function CompareHeader({ teamA, teamB }: { teamA: TeamProfile; teamB: TeamProfile }) {
  return (
    <div className="compareHeader">
      <span style={{ color: TEXT_A }}>{teamA.fifa_code}</span>
      <span style={{ color: TEXT_B }}>{teamB.fifa_code}</span>
    </div>
  );
}

function HeadToHead({ teamA, teamB }: { teamA: TeamProfile; teamB: TeamProfile }) {
  const meetings = teamA.matches.filter((match) => match.opponent?.team_id === teamB.team_id);

  return (
    <section className="explanationPanel sectionGap">
      <div className="panelTitle">
        <Swords size={18} />
        <h2>Head to Head</h2>
      </div>
      {meetings.length === 0 ? (
        <p className="emptyState">
          {teamA.team_name} and {teamB.team_name} did not play each other at this tournament.
        </p>
      ) : (
        <div className="matchLineList">
          {meetings.map((match) => (
            <Link key={match.match_id} href={matchHref(match.match_id)} className="matchLine">
              <span className="matchLineTeams">
                {teamA.fifa_code} {match.goals_for}–{match.goals_against} {teamB.fifa_code}
                {match.penalties_for != null && ` (${match.penalties_for}–${match.penalties_against} pens)`}
              </span>
              <small>
                {match.stage_name} · {match.date} · {resultWord(match.result, teamA.team_name, teamB.team_name)}
              </small>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function PeriodChart({ teamA, teamB }: { teamA: TeamProfile; teamB: TeamProfile }) {
  const traces: Data[] = [
    { team: teamA, color: COLOR_A },
    { team: teamB, color: COLOR_B },
  ].map(({ team, color }) => ({
    type: "bar",
    name: team.fifa_code,
    x: team.momentum_by_period.map((p) => p.period),
    y: team.momentum_by_period.map((p) => p.event_score_per_match),
    customdata: team.momentum_by_period.map((p) => p.goals),
    hovertemplate: `${team.fifa_code} · %{x}<br>Event score per match: %{y}<br>Goals: %{customdata}<extra></extra>`,
    marker: { color },
  }));

  const layout: Partial<Layout> = {
    autosize: true,
    height: 320,
    barmode: "group",
    margin: { l: 44, r: 20, t: 12, b: 42 },
    paper_bgcolor: "transparent",
    plot_bgcolor: "transparent",
    font: { color: "#454d61", family: "var(--font-ui), sans-serif" },
    xaxis: { title: { text: "Match period (minutes)" } },
    yaxis: { title: { text: "Event score per match" }, gridcolor: "#e9edf5", zerolinecolor: "#b8c0d3" },
    legend: { orientation: "h", y: -0.25 },
  };

  return (
    <div className="chartFrame short">
      <Plot data={traces} layout={layout} config={{ displayModeBar: false, responsive: true }} style={{ width: "100%" }} />
    </div>
  );
}

function MatchList({ team, color }: { team: TeamProfile; color: string }) {
  return (
    <div className="panel">
      <div className="panelTitle">
        <span className="colorDot" style={{ background: color }} />
        <h2>{team.team_name} Matches</h2>
      </div>
      <div className="tableWrap">
        <table className="compactTable">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Opponent</th>
              <th>Score</th>
              <th>Result</th>
              <th title="Turning points for this team">TP</th>
            </tr>
          </thead>
          <tbody>
            {team.matches.map((match) => (
              <tr key={match.match_id}>
                <td>{shortStage(match.stage_name)}</td>
                <td>
                  <Link href={matchHref(match.match_id)}>{teamCode(match.opponent)}</Link>
                </td>
                <td>
                  {match.goals_for}–{match.goals_against}
                  {match.penalties_for != null && (
                    <small>
                      {" "}
                      ({match.penalties_for}–{match.penalties_against}p)
                    </small>
                  )}
                </td>
                <td>
                  <span className={`resultPill ${match.result}`}>{match.result}</span>
                </td>
                <td>{match.turning_points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {team.biggest_swing && (
        <p className="panelNote">
          Biggest swing: +{team.biggest_swing.change_size.toFixed(0)} between {team.biggest_swing.start_minute}' and{" "}
          {team.biggest_swing.end_minute}' against {team.biggest_swing.opponent?.team_name}.
        </p>
      )}
    </div>
  );
}

const STAGE_ORDER = [
  "Champion",
  "Runner-up",
  "Third place",
  "Fourth place",
  "Quarter-finals",
  "Round of 16",
  "Round of 32",
  "Group Stage",
];

function compareByFinish(a: TeamProfile, b: TeamProfile) {
  return STAGE_ORDER.indexOf(a.stage_reached) - STAGE_ORDER.indexOf(b.stage_reached);
}

function shortStage(stage: string | null) {
  if (!stage) return "";
  return (
    {
      "Group Stage": "Group",
      "Round of 32": "R32",
      "Round of 16": "R16",
      "Quarter-finals": "QF",
      "Semi-finals": "SF",
      "Third-place match": "3rd",
      Final: "Final",
    }[stage] ?? stage
  );
}

function resultWord(result: "W" | "D" | "L", nameA: string, nameB: string) {
  if (result === "W") return `${nameA} won`;
  if (result === "L") return `${nameB} won`;
  return "Draw";
}

function fixed(digits: number) {
  return (value: number) => value.toFixed(digits);
}

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}
