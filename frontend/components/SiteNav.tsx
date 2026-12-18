"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, Shield, Trophy, Users } from "lucide-react";
import { getMatchList, type MatchListItem } from "@/lib/api";
import { SHOWN_EVENT, requestMatch } from "@/lib/album";

const LINKS = [
  { href: "/", label: "Matches", count: "104", icon: Activity },
  { href: "/tournament", label: "Tournament", count: "", icon: Trophy },
  { href: "/teams", label: "Teams", count: "48", icon: Shield },
  { href: "/players", label: "Players", count: "1,248", icon: Users },
];

const STAGES = ["Group Stage", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Third-place match", "Final"];

export default function SiteNav() {
  const pathname = usePathname();
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    getMatchList().then(setMatches).catch(() => setMatches([]));
    const onShown = (event: Event) => setShown((event as CustomEvent<number>).detail);
    window.addEventListener(SHOWN_EVENT, onShown);
    return () => window.removeEventListener(SHOWN_EVENT, onShown);
  }, []);

  const onMatchPage = pathname === "/";
  const knockout = matches.filter((m) => m.stage_name && m.stage_name !== "Group Stage");

  return (
    <>
      <aside className="rail">
        <Link href="/" className="wordmark" aria-label="MatchIQ AI home">
          <span>
            Match<b>IQ</b>
          </span>{" "}
          <span className="aiChip">AI</span>
        </Link>
        <p className="railNote">FIFA World Cup 2026, every match explained by momentum.</p>

        <nav aria-label="Main" className="railNav">
          {LINKS.map(({ href, label, count, icon: Icon }) => {
            const isActive = href === "/" ? onMatchPage : pathname.startsWith(href);
            return (
              <Link key={href} href={href} className={isActive ? "on" : ""} aria-current={isActive ? "page" : undefined}>
                <Icon size={17} strokeWidth={2.2} />
                <span>{label}</span>
                {count && <small>{count}</small>}
              </Link>
            );
          })}
        </nav>

        {knockout.length > 0 && (
          <div className="railAlbum">
            <p>Knockout pages</p>
            <div className="railSlots">
              {knockout.map((match) => (
                <Link
                  key={match.match_id}
                  href={`/?match=${match.match_id}`}
                  tabIndex={-1}
                  aria-hidden="true"
                  title={`#${match.match_id} · ${match.home_code} ${match.home_score}–${match.away_score} ${match.away_code} · ${match.stage_name}`}
                  className={`${match.match_id === shown && onMatchPage ? "on" : ""} s${STAGES.indexOf(match.stage_name ?? "")}`}
                  onClick={(event) => {
                    if (onMatchPage) {
                      event.preventDefault();
                      requestMatch(match.match_id);
                    }
                  }}
                />
              ))}
            </div>
            <small>Round of 32 to the Final · 32 matches</small>
          </div>
        )}
      </aside>

      <header className="mobileBar">
        <Link href="/" className="wordmark" aria-label="MatchIQ AI home">
          <span>
            Match<b>IQ</b>
          </span>{" "}
          <span className="aiChip">AI</span>
        </Link>
      </header>

      <nav aria-label="Main" className="dock">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const isActive = href === "/" ? onMatchPage : pathname.startsWith(href);
          return (
            <Link key={href} href={href} className={isActive ? "on" : ""} aria-current={isActive ? "page" : undefined}>
              <Icon size={18} strokeWidth={2.2} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
