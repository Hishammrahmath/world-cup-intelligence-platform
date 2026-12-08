import type { Metadata } from "next";
import PlayerComparison from "@/components/PlayerComparison";

export const metadata: Metadata = {
  title: "Player Comparison · MatchIQ",
};

export default function PlayersPage() {
  return <PlayerComparison />;
}
