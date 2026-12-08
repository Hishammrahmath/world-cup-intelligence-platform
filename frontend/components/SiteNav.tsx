"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Shield, Trophy, Users } from "lucide-react";

const LINKS = [
  { href: "/", label: "Matches", icon: Activity },
  { href: "/tournament", label: "Tournament", icon: Trophy },
  { href: "/teams", label: "Teams", icon: Shield },
  { href: "/players", label: "Players", icon: Users },
];

export default function SiteNav() {
  const pathname = usePathname();

  return (
    <header className="siteNav">
      <div className="siteNavInner">
        <Link href="/" className="brand">
          Match<span>IQ</span>
        </Link>
        <nav aria-label="Main">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link key={href} href={href} className={isActive ? "active" : ""} aria-current={isActive ? "page" : undefined}>
                <Icon size={16} />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
