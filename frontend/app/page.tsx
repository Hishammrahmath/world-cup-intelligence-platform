import Intro from "@/components/Intro";
import MatchDashboard from "@/components/MatchDashboard";

export default function Home() {
  return (
    <>
      <Intro />
      <div id="matches">
        <MatchDashboard initialMatchId={104} />
      </div>
    </>
  );
}
