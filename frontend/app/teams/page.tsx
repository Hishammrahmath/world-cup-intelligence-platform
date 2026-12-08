import type { Metadata } from "next";
import TeamComparison from "@/components/TeamComparison";

export const metadata: Metadata = {
  title: "Team Comparison · MatchIQ",
};

export default function TeamsPage() {
  return <TeamComparison />;
}
