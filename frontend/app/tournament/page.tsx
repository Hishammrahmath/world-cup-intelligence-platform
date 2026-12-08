import type { Metadata } from "next";
import TournamentOverview from "@/components/TournamentOverview";

export const metadata: Metadata = {
  title: "Tournament Overview · MatchIQ",
};

export default function TournamentPage() {
  return <TournamentOverview />;
}
