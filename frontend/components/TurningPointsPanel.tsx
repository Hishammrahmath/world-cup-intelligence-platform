import type { Team, TurningPoint } from "@/lib/api";

type Props = {
  turningPoints: TurningPoint[];
  teamsById: Map<number, Team>;
  homeTeamId: number;
  players: Record<string, string | null>;
};

export default function TurningPointsPanel({ turningPoints, teamsById, homeTeamId, players }: Props) {
  const sorted = [...turningPoints].sort((a, b) => a.start_minute - b.start_minute);

  return (
    <section className="sticker tpCard">
      <div className="cardHead">
        <h2>Turning points</h2>
        <p>
          {sorted.length === 0
            ? "None detected"
            : `${sorted.length} collected · a team's momentum rose by 5 or more within five minutes`}
        </p>
      </div>
      {sorted.length === 0 ? (
        <p className="empty">Neither team's momentum rose by 5 or more within five minutes, so this page has no foil stickers.</p>
      ) : (
        <ol className="tpList">
          {sorted.map((point) => {
            const team = teamsById.get(point.team_id);
            const side = point.team_id === homeTeamId ? "home" : "away";
            const nearby = point.nearby_events
              .map((event) => {
                const name = event.player_id != null ? players[String(event.player_id)] : null;
                return `${event.event_type}${name ? ` (${name})` : ""} ${event.minute}'`;
              })
              .join(", ");
            return (
              <li key={`${point.team_id}-${point.start_minute}-${point.end_minute}`}>
                <span className="foilChip big">+{point.change_size.toFixed(0)}</span>
                <div>
                  <strong>
                    <i className="dot" style={{ background: `var(--${side})` }} />
                    {team?.team_name ?? `Team ${point.team_id}`} · {point.start_minute}'–{point.end_minute}'
                  </strong>
                  <small>{nearby ? `Near: ${nearby}` : "No tracked events within two minutes."}</small>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
