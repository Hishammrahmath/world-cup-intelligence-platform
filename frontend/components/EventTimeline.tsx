import type { Event, Team } from "@/lib/api";

type Props = {
  events: Event[];
  homeTeamId: number;
  teamsById: Map<number, Team>;
  players: Record<string, string | null>;
};

export default function EventTimeline({ events, homeTeamId, teamsById, players }: Props) {
  if (events.length === 0) {
    return <p className="empty">No events are tracked for this match.</p>;
  }

  return (
    <ol className="timeline">
      {events.map((event, index) => {
        const team = teamsById.get(event.team_id);
        const side = event.team_id === homeTeamId ? "home" : "away";
        const name = event.player_id != null ? players[String(event.player_id)] : null;
        return (
          <li className={`timelineRow ${side}`} key={`${event.event_id ?? index}-${event.minute}`}>
            <span className="minute">{event.minute}'</span>
            <span className={`evIcon ${iconClass(event.event_type)}`} aria-hidden="true" />
            <div>
              <strong>{event.event_type}</strong>
              <span>
                {name ? `${name} · ` : ""}
                {team?.team_name ?? `Team ${event.team_id}`}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function iconClass(type: string) {
  if (type === "Goal" || type === "Penalty Shootout Goal") return "goal";
  if (type === "Own Goal") return "own";
  if (type === "Yellow Card") return "yellow";
  if (type === "Red Card" || type === "Second Yellow Card") return "red";
  if (type === "Penalty Shootout Miss") return "miss";
  if (type === "Assist") return "assist";
  return "other";
}
