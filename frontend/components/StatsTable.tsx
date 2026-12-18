import type { Team, TeamStats } from "@/lib/api";
import { CompareRow } from "./ui";

type Props = {
  stats: TeamStats[];
  homeTeam: Team;
  awayTeam: Team;
};

const ROWS: Array<{ key: keyof TeamStats; label: string; lowerIsBetter?: boolean; suffix?: string }> = [
  { key: "possession_pct", label: "Possession", suffix: "%" },
  { key: "total_shots", label: "Shots" },
  { key: "shots_on_target", label: "On target" },
  { key: "corners", label: "Corners" },
  { key: "saves", label: "Saves" },
  { key: "fouls", label: "Fouls", lowerIsBetter: true },
  { key: "offsides", label: "Offsides", lowerIsBetter: true },
];

export default function StatsTable({ stats, homeTeam, awayTeam }: Props) {
  const home = stats.find((row) => row.team_id === homeTeam.team_id);
  const away = stats.find((row) => row.team_id === awayTeam.team_id);

  return (
    <section className="sticker statsCard">
      <div className="cardHead">
        <h2>Team stats</h2>
        <ul className="seriesKey">
          <li><i style={{ background: "var(--home)" }} />{homeTeam.fifa_code}</li>
          <li><i style={{ background: "var(--away)" }} />{awayTeam.fifa_code}</li>
        </ul>
      </div>
      {!home || !away ? (
        <p className="empty">No team stats are recorded for this match.</p>
      ) : (
        <div className="compareList">
          {ROWS.map((row) => (
            <CompareRow
              key={row.key}
              label={row.label}
              a={Number(home[row.key])}
              b={Number(away[row.key])}
              format={(value) => `${value}${row.suffix ?? ""}`}
              lowerIsBetter={row.lowerIsBetter}
            />
          ))}
        </div>
      )}
    </section>
  );
}
