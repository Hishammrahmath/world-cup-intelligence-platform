import Link from "next/link";
import type { MatchCard, TeamRef } from "@/lib/api";

export function PageHeader({
  title,
  tagline,
  tag,
  children,
}: {
  title: string;
  tagline: string;
  tag?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="pageHead">
      {tag && <span className="pageTag">{tag}</span>}
      <div className="pageTitle">
        <h1>{title}</h1>
        <p>{tagline}</p>
      </div>
      {children}
    </header>
  );
}

export function StatTile({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="statTile">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}

export function StatusBanner({ error, loading }: { error: string | null; loading: boolean }) {
  if (error) return <div className="notice error">{error}</div>;
  if (loading) return <div className="notice loading">Loading the album…</div>;
  return null;
}

export function matchHref(matchId: number) {
  return `/?match=${matchId}`;
}

export function scoreText(match: Pick<MatchCard, "home_score" | "away_score" | "home_penalty_score" | "away_penalty_score">) {
  const pens =
    match.home_penalty_score != null && match.away_penalty_score != null
      ? ` (${match.home_penalty_score}–${match.away_penalty_score} pens)`
      : "";
  return `${match.home_score}–${match.away_score}${pens}`;
}

export function MatchLine({ match }: { match: MatchCard }) {
  return (
    <Link href={matchHref(match.match_id)} className="matchLine">
      <span className="matchLineTeams">
        {teamCode(match.home_team)} {scoreText(match)} {teamCode(match.away_team)}
      </span>
      <small>
        {match.stage_name} · {match.date}
        {match.result_type && match.result_type !== "Regular" ? ` · ${match.result_type}` : ""}
      </small>
    </Link>
  );
}

export function teamCode(team: TeamRef | null) {
  return team?.fifa_code ?? "TBD";
}

/**
 * Two values on a shared scale: A's bar grows left from the centre, B's grows
 * right. `lowerIsBetter` flips which side is highlighted as the leader.
 */
export function CompareRow({
  label,
  a,
  b,
  format = (value) => String(value),
  lowerIsBetter = false,
}: {
  label: string;
  a: number | null;
  b: number | null;
  format?: (value: number) => string;
  lowerIsBetter?: boolean;
}) {
  const aValue = a ?? 0;
  const bValue = b ?? 0;
  const max = Math.max(Math.abs(aValue), Math.abs(bValue), 0.0001);
  const aLeads = a != null && b != null && (lowerIsBetter ? aValue < bValue : aValue > bValue);
  const bLeads = a != null && b != null && (lowerIsBetter ? bValue < aValue : bValue > aValue);

  return (
    <div className="compareRow">
      <span className={`compareValue ${aLeads ? "leads" : ""}`}>{a == null ? "–" : format(a)}</span>
      <div className="compareBar left">
        <div style={{ width: `${(Math.abs(aValue) / max) * 100}%` }} />
      </div>
      <span className="compareLabel">{label}</span>
      <div className="compareBar right">
        <div style={{ width: `${(Math.abs(bValue) / max) * 100}%` }} />
      </div>
      <span className={`compareValue right ${bLeads ? "leads" : ""}`}>{b == null ? "–" : format(b)}</span>
    </div>
  );
}

export function readQuery(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function writeQuery(values: Record<string, string | number | null>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value == null || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  window.history.replaceState(null, "", url);
}
