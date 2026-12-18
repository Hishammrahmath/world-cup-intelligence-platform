import type { Metadata, Viewport } from "next";
import { Archivo, Barlow_Condensed } from "next/font/google";
import SiteNav from "@/components/SiteNav";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin", "latin-ext"], variable: "--font-ui", display: "swap" });
const barlow = Barlow_Condensed({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MatchIQ AI · World Cup 2026 Momentum Analytics",
  description:
    "Event-weighted momentum, turning points, tournament analytics, and team and player comparisons for every FIFA World Cup 2026 match.",
};

export const viewport: Viewport = {
  themeColor: "#2433e8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${barlow.variable}`}>
      <body>
        <div className="frame">
          <SiteNav />
          <div className="page">{children}</div>
        </div>
      </body>
    </html>
  );
}
