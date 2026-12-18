"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Crown, Flame, GitBranch, Goal, LayoutGrid, Medal, Network, Trophy } from "lucide-react";
import { getTournament, type MatchCard, type PlayerBrief, type TournamentOverview as Overview } from "@/lib/api";
import { MatchLine, PageHeader, StatTile, StatusBanner, matchHref, scoreText, teamCode } from "./ui";

export default function TournamentOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTournament()
      .then(setData)
      .catch((requestError: Error) => setError(requestError.message));
  }, []);

  return (
    <main className="sheet">
      <PageHeader
        tag="104 matches"
        title="Tournament"
        tagline="Group tables, the knockout bracket, and the matches where momentum swung hardest, all calculated from match data."
      />

      <StatusBanner error={error} loading={!data && !error} />

      {data && (
        <>
          <Podium podium={data.podium} />

          <ResultsMarquee rounds={data.knockout} />

          <section className="statGrid">
            <StatTile label="Matches" value={data.totals.matches_played} />
            <StatTile label="Goals" value={data.totals.goals} note={`${data.totals.goals_per_match} per match`} />
            <StatTile label="Turning points" value={data.totals.turning_points} note="detected by the momentum model" />
            <StatTile label="Extra time" value={data.totals.extra_time_matches} note={`${data.totals.penalty_shootouts} went to penalties`} />
            <StatTile label="Cards" value={data.totals.yellow_cards} note={`yellow · ${data.totals.red_cards} red`} />
            <StatTile label="Own goals" value={data.totals.own_goals} />
          </section>

          <section className="widePanel sectionGap">
            <div className="panelTitle">
              <Network size={18} />
              <h2>Knockout Bracket</h2>
            </div>
            <Bracket rounds={data.knockout} />
          </section>

          <section className="sectionGap">
            <div className="sectionTitle">
              <LayoutGrid size={18} />
              <h2>Group Stage</h2>
              <small>Shaded rows reached the Round of 32.</small>
            </div>
            <div className="groupGrid">
              {data.groups.map((group) => (
                <GroupTable key={group.group} group={group} />
              ))}
            </div>
          </section>

          <section className="dashboardGrid">
            <div className="panel">
              <div className="panelTitle">
                <Flame size={18} />
                <h2>Biggest Momentum Swings</h2>
              </div>
              <ol className="rankList">
                {data.highlights.biggest_swings.map((swing) => (
                  <li key={`${swing.match.match_id}-${swing.team?.team_id}-${swing.start_minute}`}>
                    <Link href={matchHref(swing.match.match_id)}>
                      <strong>
                        {teamCode(swing.team)} +{swing.change_size.toFixed(0)}
                      </strong>
                      <span>
                        {swing.start_minute}'–{swing.end_minute}' vs{" "}
                        {teamCode(
                          swing.match.home_team?.team_id === swing.team?.team_id
                            ? swing.match.away_team
                            : swing.match.home_team,
                        )}
                      </span>
                      <small>{swing.match.stage_name}</small>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>

            <div className="panel">
              <div className="panelTitle">
                <GitBranch size={18} />
                <h2>Most Turning Points</h2>
              </div>
              <div className="matchLineList">
                {data.highlights.most_turning_points.map(({ match, turning_point_count }) => (
                  <div key={match.match_id} className="matchLineWithCount">
                    <MatchLine match={match} />
                    <span className="countPill">{turning_point_count}</span>
                  </div>
                ))}
              </div>
              <div className="panelTitle subTitle">
                <Goal size={18} />
                <h2>Highest Scoring</h2>
              </div>
              <div className="matchLineList">
                {data.highlights.highest_scoring.map((match) => (
                  <MatchLine key={match.match_id} match={match} />
                ))}
              </div>
            </div>

            <PlayerLeaders title="Top Scorers" players={data.top_scorers} stat="goals" />
            <PlayerLeaders title="Top Assists" players={data.top_assists} stat="assists" />
          </section>
        </>
      )}
    </main>
  );
}

function ResultsMarquee({ rounds }: { rounds: Overview["knockout"] }) {
  const results = [...rounds].reverse().flatMap((round) => round.matches);
  if (results.length === 0) return null;
  // Rendered twice so the strip loops seamlessly; the copy is hidden from assistive tech.
  return (
    <nav className="marquee" aria-label="Knockout results">
      <div className="marqueeTrack">
        {[0, 1].map((copy) => (
          <div key={copy} style={{ display: "flex" }} aria-hidden={copy === 1}>
            {results.map((match) => (
              <Link key={match.match_id} href={matchHref(match.match_id)} tabIndex={copy === 1 ? -1 : undefined}>
                <small>{match.stage_name}</small>
                {teamCode(match.home_team)} {scoreText(match)} {teamCode(match.away_team)}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

function Podium({ podium }: { podium: Overview["podium"] }) {
  if (!podium.champion) return null;

  return (
    <section className="podium">
      <div className="podiumChampion">
        <Crown size={28} />
        <div>
          <span>Champion</span>
          <strong>{podium.champion.team_name}</strong>
        </div>
        {podium.final_match_id && (
          <Link href={matchHref(podium.final_match_id)} className="ghostButton">
            View the final
          </Link>
        )}
      </div>
      <div className="podiumOther">
        <Medal size={20} />
        <div>
          <span>Runner-up</span>
          <strong>{podium.runner_up?.team_name}</strong>
        </div>
      </div>
      <div className="podiumOther">
        <Trophy size={20} />
        <div>
          <span>Third place</span>
          <strong>{podium.third_place?.team_name}</strong>
        </div>
      </div>
    </section>
  );
}

function Bracket({ rounds }: { rounds: Overview["knockout"] }) {
  return (
    <div className="bracket">
      {rounds.map((round) => (
        <div className="bracketRound" key={round.stage_id}>
          <h3>{round.stage_name}</h3>
          <div className="bracketMatches">
            {round.matches.map((match) => (
              <BracketMatch key={match.match_id} match={match} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function BracketMatch({ match }: { match: MatchCard }) {
  const rows = [
    { team: match.home_team, score: match.home_score, pens: match.home_penalty_score },
    { team: match.away_team, score: match.away_score, pens: match.away_penalty_score },
  ];

  return (
    <Link href={matchHref(match.match_id)} className="bracketMatch" title={`Match ${match.match_id} · ${match.date}`}>
      {rows.map(({ team, score, pens }, index) => {
        const isWinner = team != null && team.team_id === match.winner_team_id;
        return (
          <div key={index} className={isWinner ? "winner" : ""}>
            <span>{teamCode(team)}</span>
            <strong>
              {score}
              {pens != null && <small> ({pens})</small>}
            </strong>
          </div>
        );
      })}
      {match.result_type && match.result_type !== "Regular" && <em>{match.result_type}</em>}
    </Link>
  );
}

function GroupTable({ group }: { group: Overview["groups"][number] }) {
  return (
    <div className="panel groupPanel">
      <h3>Group {group.group}</h3>
      <table className="compactTable">
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th title="Played">P</th>
            <th title="Won-Drawn-Lost">W-D-L</th>
            <th title="Goal difference">GD</th>
            <th title="Points">Pts</th>
          </tr>
        </thead>
        <tbody>
          {group.standings.map((row) => (
            <tr key={row.team_id} className={row.advanced ? "advanced" : ""}>
              <td>{row.position}</td>
              <td>
                <Link href={`/teams?a=${row.team_id}`}>{row.team_name}</Link>
              </td>
              <td>{row.played}</td>
              <td>
                {row.won}-{row.drawn}-{row.lost}
              </td>
              <td>{row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}</td>
              <td>
                <strong>{row.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlayerLeaders({ title, players, stat }: { title: string; players: PlayerBrief[]; stat: "goals" | "assists" }) {
  return (
    <div className="panel">
      <div className="panelTitle">
        <Goal size={18} />
        <h2>{title}</h2>
      </div>
      <ol className="rankList">
        {players.map((player) => (
          <li key={player.player_id}>
            <Link href={`/players?a=${player.player_id}`}>
              <strong>{player[stat]}</strong>
              <span>{player.player_name}</span>
              <small>
                {player.fifa_code} · {player.position} · {player.minutes_played} min
              </small>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
