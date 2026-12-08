import type { Metadata } from "next";
import SiteNav from "@/components/SiteNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "MatchIQ · World Cup 2026 Momentum Analytics",
  description:
    "Event-weighted momentum, turning points, tournament analytics, and team and player comparisons for every FIFA World Cup 2026 match.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}

