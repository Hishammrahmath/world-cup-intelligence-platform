"use client";

import { useMemo, useRef, useState } from "react";
import type { Event, MomentumPoint, Team, TurningPoint } from "@/lib/api";

type Props = {
  momentum: MomentumPoint[];
  homeTeam: Team;
  awayTeam: Team;
  turningPoints: TurningPoint[];
  events: Event[];
  players: Record<string, string | null>;
};

// Same weights as the momentum model (docs/MOMENTUM_MODEL.md). Marker size
// follows the weight on a fixed ramp, so a goal always outranks an assist.
const EVENT_WEIGHT: Record<string, number> = {
  Goal: 5,
  "Penalty Shootout Goal": 3,
  Assist: 2,
  "Shot on Target": 2,
  Shot: 1,
  Corner: 1,
  "VAR Review": 1,
  "Yellow Card": -1,
  "Red Card": -4,
  "Penalty Shootout Miss": -3,
};

const W = 1000;
const H = 300;
const PAD = { l: 52, r: 14, t: 14, b: 30 };
const STICKER_W = 9.5; // percent of the plot width one foil sticker occupies

export function minuteNumber(minute: number | string) {
  if (typeof minute === "number") return minute;
  const [base, added] = minute.split("+");
  return Number(base) + (added ? Number(added) : 0);
}

export default function MomentumChart({ momentum, homeTeam, awayTeam, turningPoints, events, players }: Props) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const model = useMemo(() => {
    const series = [homeTeam, awayTeam].map((team) => ({
      team,
      points: momentum.filter((p) => p.team_id === team.team_id).sort((a, b) => a.minute - b.minute),
    }));
    const minutes = momentum.map((p) => p.minute);
    const lastMinute = Math.max(90, ...minutes);
    const values = momentum.map((p) => p.momentum_score);
    const yMax = Math.max(6, Math.ceil(Math.max(0, ...values)));
    const yMin = Math.min(0, Math.floor(Math.min(0, ...values)));
    const x = (minute: number) => PAD.l + (minute / lastMinute) * (W - PAD.l - PAD.r);
    const y = (value: number) => PAD.t + ((yMax - value) / (yMax - yMin)) * (H - PAD.t - PAD.b);
    const yStep = yMax - yMin > 12 ? 4 : 2;
    const yTicks: number[] = [];
    for (let v = Math.ceil(yMin / yStep) * yStep; v <= yMax; v += yStep) yTicks.push(v);
    const xTicks = [0, 15, 30, 45, 60, 75, 90, 105, 120].filter((m) => m <= lastMinute);

    // Lay foil stickers out on shelf lanes so overlapping turning points never cover each other.
    const lanesEnd: number[] = [];
    const stickers = [...turningPoints]
      .sort((a, b) => a.start_minute - b.start_minute)
      .map((point) => {
        const center = ((x((point.start_minute + point.end_minute) / 2) - PAD.l) / (W - PAD.l - PAD.r)) * 100;
        const left = Math.min(Math.max(center - STICKER_W / 2, 0), 100 - STICKER_W);
        let lane = lanesEnd.findIndex((end) => end <= left - 0.8);
        if (lane === -1) {
          lane = lanesEnd.length;
          lanesEnd.push(0);
        }
        lanesEnd[lane] = left + STICKER_W;
        return { point, left, center, lane };
      });

    return { series, lastMinute, yMin, yMax, x, y, yTicks, xTicks, stickers, lanes: Math.max(1, lanesEnd.length) };
  }, [momentum, homeTeam, awayTeam, turningPoints]);

  const { series, lastMinute, x, y, yTicks, xTicks, stickers, lanes } = model;
  const colorFor = (teamId: number) => (teamId === homeTeam.team_id ? "var(--home)" : "var(--away)");
  const codeFor = (teamId: number) => (teamId === homeTeam.team_id ? homeTeam.fifa_code : awayTeam.fifa_code);

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = (event.clientX - box.left) / box.width;
    const svgX = ratio * W;
    const minute = Math.round(((svgX - PAD.l) / (W - PAD.l - PAD.r)) * lastMinute);
    setHover(minute >= 0 && minute <= lastMinute ? minute : null);
  }

  const hoverValues =
    hover == null
      ? []
      : series.map(({ team, points }) => ({ team, value: points.find((p) => p.minute === hover)?.momentum_score ?? 0 }));
  const hoverEvents = hover == null ? [] : events.filter((e) => minuteNumber(e.minute) === hover);

  return (
    <div className="momentum">
      <div className="stickerShelf" style={{ height: `calc(${lanes} * var(--lane-h) + 8px)` }} aria-label="Turning points">
        {stickers.map(({ point, left, center, lane }, index) => (
          <div
            key={`${point.team_id}-${point.start_minute}`}
            className="foil"
            style={{
              left: `${left}%`,
              top: `calc(${lane} * var(--lane-h))`,
              animationDelay: `${1.05 + index * 0.08}s`,
              ["--leader" as string]: `${(center - left) / STICKER_W}`,
            }}
            title={`Turning point: ${codeFor(point.team_id)} momentum +${point.change_size.toFixed(0)} between ${point.start_minute}' and ${point.end_minute}'`}
          >
            <b>+{point.change_size.toFixed(0)}</b>
            <span>
              <i style={{ background: colorFor(point.team_id) }} />
              {codeFor(point.team_id)}
            </span>
            <small>
              {point.start_minute}'–{point.end_minute}'
            </small>
          </div>
        ))}
        {stickers.length === 0 && <p className="shelfEmpty">No turning points: neither team's momentum rose by 5 or more within five minutes.</p>}
      </div>

      <div
        className="plot"
        ref={plotRef}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Momentum by minute for ${homeTeam.team_name} and ${awayTeam.team_name}`}>
          {stickers.map(({ point }) => (
            <rect
              key={`band-${point.team_id}-${point.start_minute}`}
              className="tpBand"
              x={x(point.start_minute)}
              y={PAD.t}
              width={Math.max(2, x(point.end_minute) - x(point.start_minute))}
              height={H - PAD.t - PAD.b}
            />
          ))}
          {yTicks.map((tick) => (
            <line key={tick} className={tick === 0 ? "zero" : "grid"} x1={PAD.l} x2={W - PAD.r} y1={y(tick)} y2={y(tick)} />
          ))}
          {[45, 90].filter((m) => m < lastMinute).map((m) => (
            <line key={m} className="period" x1={x(m)} x2={x(m)} y1={PAD.t} y2={H - PAD.b} />
          ))}
          {series.map(({ team, points }) => (
            <polyline
              key={team.team_id}
              className="line"
              pathLength={1}
              style={{ stroke: colorFor(team.team_id) }}
              points={points.map((p) => `${x(p.minute)},${y(p.momentum_score)}`).join(" ")}
            />
          ))}
          {hover != null && <line className="cursor" x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} />}
        </svg>

        <div className="axisY" aria-hidden="true">
          {yTicks.map((tick) => (
            <span key={tick} style={{ top: `${(y(tick) / H) * 100}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className="axisX" aria-hidden="true">
          {xTicks.map((tick) => (
            <span key={tick} style={{ left: `${(x(tick) / W) * 100}%` }}>
              {tick}'
            </span>
          ))}
        </div>

        {hover != null && (
          <div className={`tip ${x(hover) > W * 0.7 ? "flip" : ""}`} style={{ left: `${(x(hover) / W) * 100}%` }}>
            <strong>{hover}'</strong>
            {hoverValues.map(({ team, value }) => (
              <span key={team.team_id}>
                <i style={{ background: colorFor(team.team_id) }} />
                {team.fifa_code} <b>{value}</b>
              </span>
            ))}
            {hoverEvents.map((e, i) => (
              <em key={i}>
                {e.event_type} · {e.player_id != null ? players[String(e.player_id)] ?? codeFor(e.team_id) : codeFor(e.team_id)}
              </em>
            ))}
          </div>
        )}
      </div>

      <div className="eventRail" aria-label="Events by minute">
        {[homeTeam, awayTeam].map((team) => (
          <div key={team.team_id} className="eventLane">
            <span className="laneLabel">{team.fifa_code}</span>
            <div className="laneTrack">
              {events
                .filter((e) => e.team_id === team.team_id)
                .map((e, i) => {
                  const weight = EVENT_WEIGHT[e.event_type] ?? 0;
                  const minute = minuteNumber(e.minute);
                  const name = e.player_id != null ? players[String(e.player_id)] : null;
                  return (
                    <span
                      key={`${e.event_id ?? i}`}
                      className={`mark ${markClass(e.event_type)}`}
                      style={{
                        left: `${(x(minute) / W) * 100}%`,
                        ["--size" as string]: `${markSize(weight)}px`,
                        color: colorFor(team.team_id),
                      }}
                      title={`${e.minute}' ${e.event_type}${name ? ` · ${name}` : ""} (weight ${weight > 0 ? "+" : ""}${weight})`}
                    />
                  );
                })}
            </div>
          </div>
        ))}
      </div>

      <div className="legend">
        <span><i className="mark goal" style={{ ["--size" as string]: "12px", color: "var(--ink)" }} /> Goal +5</span>
        <span><i className="mark" style={{ ["--size" as string]: "8px", color: "var(--ink)" }} /> Assist +2</span>
        <span><i className="mark yellow" /> Yellow −1</span>
        <span><i className="mark red" /> Red −4</span>
        <span><i className="foilChip" /> Turning point: momentum up 5+ in five minutes</span>
      </div>
    </div>
  );
}

function markSize(weight: number) {
  const magnitude = Math.abs(weight);
  if (magnitude >= 5) return 14;
  if (magnitude >= 3) return 11;
  if (magnitude >= 2) return 9;
  if (magnitude >= 1) return 7;
  return 6;
}

function markClass(type: string) {
  if (type === "Goal" || type === "Penalty Shootout Goal") return "goal";
  if (type === "Own Goal") return "own";
  if (type === "Yellow Card") return "yellow";
  if (type === "Red Card" || type === "Second Yellow Card") return "red";
  if (type === "Penalty Shootout Miss") return "miss";
  return "";
}
