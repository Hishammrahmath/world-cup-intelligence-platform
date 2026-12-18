"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeftRight, Filter, Search, Users } from "lucide-react";
import { getPlayers, type PlayerProfile } from "@/lib/api";
import { CompareRow, PageHeader, StatusBanner, readQuery, writeQuery } from "./ui";

// Darker shades of the team colours for text, borders and labels (AA on white).
const TEXT_A = "#b8401c";
const TEXT_B = "#0b6aa8";
const PAGE_SIZE = 50;

type SortKey =
  | "goals"
  | "assists"
  | "goal_contributions"
  | "minutes_played"
  | "contributions_per_90"
  | "player_of_the_match"
  | "yellow_cards"
  | "market_value_eur";

const SORT_COLUMNS: Array<{ key: SortKey; label: string; title: string }> = [
  { key: "goals", label: "G", title: "Goals" },
  { key: "assists", label: "A", title: "Assists" },
  { key: "goal_contributions", label: "G+A", title: "Goals plus assists" },
  { key: "contributions_per_90", label: "G+A/90", title: "Goals plus assists per 90 minutes (90+ minutes played)" },
  { key: "minutes_played", label: "Min", title: "Minutes played" },
  { key: "player_of_the_match", label: "POTM", title: "Player of the match awards" },
  { key: "yellow_cards", label: "YC", title: "Yellow cards" },
  { key: "market_value_eur", label: "Value", title: "Market value" },
];

export default function PlayerComparison() {
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [playerAId, setPlayerAId] = useState<number | null>(null);
  const [playerBId, setPlayerBId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all");
  const [playedOnly, setPlayedOnly] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("goals");
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    getPlayers()
      .then((loaded) => {
        const ranked = [...loaded].sort((a, b) => b.goals - a.goals || b.assists - a.assists);
        const ids = new Set(loaded.map((p) => p.player_id));
        const fromA = Number(readQuery("a"));
        const fromB = Number(readQuery("b"));
        const a = ids.has(fromA) ? fromA : ranked[0]?.player_id ?? null;
        const b = ids.has(fromB) && fromB !== a ? fromB : ranked.find((p) => p.player_id !== a)?.player_id ?? null;
        setPlayers(loaded);
        setPlayerAId(a);
        setPlayerBId(b);
      })
      .catch((requestError: Error) => setError(requestError.message));
  }, []);

  const teamOptions = useMemo(() => {
    const seen = new Map<number, string>();
    players.forEach((p) => p.team_name && seen.set(p.team_id, p.team_name));
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [players]);

  const filtered = useMemo(() => {
    const needle = normalize(query);
    return players
      .filter((p) => (playedOnly ? p.matches_played > 0 : true))
      .filter((p) => teamFilter === "all" || String(p.team_id) === teamFilter)
      .filter((p) => positionFilter === "all" || p.position === positionFilter)
      .filter((p) => !needle || normalize(`${p.player_name} ${p.club_team ?? ""} ${p.team_name ?? ""}`).includes(needle))
      .sort((a, b) => (b[sortKey] ?? -1) - (a[sortKey] ?? -1) || b.goals - a.goals || a.player_name.localeCompare(b.player_name));
  }, [players, query, teamFilter, positionFilter, playedOnly, sortKey]);

  useEffect(() => setVisible(PAGE_SIZE), [query, teamFilter, positionFilter, playedOnly, sortKey]);

  const playerA = players.find((p) => p.player_id === playerAId) ?? null;
  const playerB = players.find((p) => p.player_id === playerBId) ?? null;

  function choose(side: "a" | "b", playerId: number) {
    const nextA = side === "a" ? playerId : playerAId;
    const nextB = side === "b" ? playerId : playerBId;
    setPlayerAId(nextA);
    setPlayerBId(nextB);
    writeQuery({ a: nextA, b: nextB });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function swap() {
    setPlayerAId(playerBId);
    setPlayerBId(playerAId);
    writeQuery({ a: playerBId, b: playerAId });
  }

  return (
    <main className="sheet">
      <PageHeader
        tag="1,248 players"
        title="Players"
        tagline="Tournament stats for all 1,248 squad players. Pick any two to compare, or filter the leaderboard by team and position."
      />

      <StatusBanner error={error} loading={players.length === 0 && !error} />

      {playerA && playerB && (
        <section className="dashboardGrid">
          <div className="widePanel">
            <div className="panelTitle">
              <Users size={18} />
              <h2>Head to Head</h2>
              <button type="button" className="iconButton pushRight" onClick={swap} aria-label="Swap players">
                <ArrowLeftRight size={16} />
              </button>
            </div>
            <div className="playerCompareHeader">
              <PlayerCard player={playerA} color={TEXT_A} />
              <PlayerCard player={playerB} color={TEXT_B} alignRight />
            </div>
            <div className="compareColumns">
              <div>
                <CompareRow label="Matches" a={playerA.matches_played} b={playerB.matches_played} />
                <CompareRow label="Minutes" a={playerA.minutes_played} b={playerB.minutes_played} />
                <CompareRow label="Goals" a={playerA.goals} b={playerB.goals} />
                <CompareRow label="Assists" a={playerA.assists} b={playerB.assists} />
                <CompareRow label="Penalty goals" a={playerA.penalty_goals} b={playerB.penalty_goals} />
                <CompareRow label="Player of the match" a={playerA.player_of_the_match} b={playerB.player_of_the_match} />
              </div>
              <div>
                <CompareRow label="Goals / 90" a={playerA.goals_per_90} b={playerB.goals_per_90} format={fixed(2)} />
                <CompareRow label="Assists / 90" a={playerA.assists_per_90} b={playerB.assists_per_90} format={fixed(2)} />
                <CompareRow label="G+A / 90" a={playerA.contributions_per_90} b={playerB.contributions_per_90} format={fixed(2)} />
                <CompareRow label="Yellow cards" a={playerA.yellow_cards} b={playerB.yellow_cards} lowerIsBetter />
                <CompareRow label="Red cards" a={playerA.red_cards} b={playerB.red_cards} lowerIsBetter />
                {playerA.position === "GK" && playerB.position === "GK" ? (
                  <>
                    <CompareRow label="Clean sheets" a={playerA.clean_sheets} b={playerB.clean_sheets} />
                    <CompareRow label="Saves" a={playerA.saves} b={playerB.saves} />
                    <CompareRow label="Goals conceded" a={playerA.goals_conceded} b={playerB.goals_conceded} lowerIsBetter />
                  </>
                ) : (
                  <>
                    <CompareRow label="International caps" a={playerA.caps} b={playerB.caps} />
                    <CompareRow label="International goals" a={playerA.international_goals} b={playerB.international_goals} />
                  </>
                )}
              </div>
            </div>
            <p className="panelNote">Per-90 rates are shown only for players with at least 90 minutes.</p>
          </div>
        </section>
      )}

      {players.length > 0 && (
        <section className="widePanel sectionGap">
          <div className="panelTitle">
            <Filter size={18} />
            <h2>Leaderboard</h2>
            <small className="mutedSmall pushRight">{filtered.length} players</small>
          </div>
          <div className="filterBar">
            <label className="matchSearch">
              <Search size={16} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search player, club, or team"
                aria-label="Search players"
              />
            </label>
            <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} aria-label="Filter by team">
              <option value="all">All teams</option>
              {teamOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select value={positionFilter} onChange={(event) => setPositionFilter(event.target.value)} aria-label="Filter by position">
              <option value="all">All positions</option>
              <option value="GK">Goalkeepers</option>
              <option value="DEF">Defenders</option>
              <option value="MID">Midfielders</option>
              <option value="FWD">Forwards</option>
            </select>
            <label className="checkLabel">
              <input type="checkbox" checked={playedOnly} onChange={(event) => setPlayedOnly(event.target.checked)} />
              Played at least one match
            </label>
          </div>

          <div className="tableWrap">
            <table className="leaderboard">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Team</th>
                  <th>Pos</th>
                  {SORT_COLUMNS.map((column) => (
                    <th key={column.key} title={column.title}>
                      <button
                        type="button"
                        className={`sortButton ${sortKey === column.key ? "active" : ""}`}
                        onClick={() => setSortKey(column.key)}
                      >
                        {column.label}
                        {sortKey === column.key && <ArrowDown size={12} />}
                      </button>
                    </th>
                  ))}
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, visible).map((player, index) => (
                  <tr key={player.player_id} className={player.player_id === playerAId ? "rowA" : player.player_id === playerBId ? "rowB" : ""}>
                    <td>{index + 1}</td>
                    <td>
                      <strong>{player.player_name}</strong>
                      <small className="mutedSmall block">{player.club_team}</small>
                    </td>
                    <td>
                      <Link href={`/teams?a=${player.team_id}`}>{player.fifa_code}</Link>
                    </td>
                    <td>{player.position}</td>
                    <td>{player.goals}</td>
                    <td>{player.assists}</td>
                    <td>{player.goal_contributions}</td>
                    <td>{player.contributions_per_90 == null ? "–" : player.contributions_per_90.toFixed(2)}</td>
                    <td>{player.minutes_played}</td>
                    <td>{player.player_of_the_match}</td>
                    <td>{player.yellow_cards}</td>
                    <td>{formatValue(player.market_value_eur)}</td>
                    <td className="compareButtons">
                      <button type="button" style={{ color: TEXT_A }} onClick={() => choose("a", player.player_id)} aria-label={`Set ${player.player_name} as player A`}>
                        A
                      </button>
                      <button type="button" style={{ color: TEXT_B }} onClick={() => choose("b", player.player_id)} aria-label={`Set ${player.player_name} as player B`}>
                        B
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && <p className="emptyState">No players match these filters.</p>}
          {visible < filtered.length && (
            <button type="button" className="ghostButton showMore" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
              Show {Math.min(PAGE_SIZE, filtered.length - visible)} more
            </button>
          )}
        </section>
      )}
    </main>
  );
}

function PlayerCard({ player, color, alignRight = false }: { player: PlayerProfile; color: string; alignRight?: boolean }) {
  return (
    <div className={`teamBlock playerCard ${alignRight ? "alignRight" : ""}`} style={{ borderColor: color }}>
      <span style={{ color }}>
        {positionName(player.position)} · <Link href={`/teams?a=${player.team_id}`}>{player.team_name}</Link>
      </span>
      <strong>{player.player_name}</strong>
      <small className="mutedSmall">
        {[
          player.club_team,
          player.age != null ? `age ${player.age}` : null,
          player.height_cm ? `${player.height_cm} cm` : null,
          formatValue(player.market_value_eur),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <small className="mutedSmall">
        {player.matches_played} matches, {player.matches_started} started
      </small>
    </div>
  );
}

function positionName(position: string) {
  return { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" }[position] ?? position;
}

function formatValue(value: number | null) {
  if (value == null) return "–";
  if (value >= 1_000_000) return `€${(value / 1_000_000).toFixed(1)}m`;
  return `€${Math.round(value / 1000)}k`;
}

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function fixed(digits: number) {
  return (value: number) => value.toFixed(digits);
}
