"use client";

import { useEffect, useState } from "react";
import { GitBranch, MessageSquareText, Send } from "lucide-react";
import { ANALYST_API_URL, askAnalyst, type AnalystAnswer, type Team } from "@/lib/api";

type Props = {
  matchId: number;
  homeTeam: Team;
  awayTeam: Team;
};

const TOOL_LABELS: Record<string, string> = {
  get_match_summary: "match summary",
  get_momentum_window: "momentum",
  get_turning_points: "turning points",
  get_events: "events",
};

export default function AskAnalyst({ matchId, homeTeam, awayTeam }: Props) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AnalystAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  // A new match clears the previous answer.
  useEffect(() => {
    setAnswer(null);
    setError(null);
    setQuestion("");
  }, [matchId]);

  if (!ANALYST_API_URL) return null;

  const suggestions = [
    "What was the biggest momentum swing?",
    `When did ${awayTeam.team_name} have the most momentum?`,
    `How did ${homeTeam.team_name} score their goals?`,
  ];

  async function submit(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 3 || isAsking) return;
    setQuestion(trimmed);
    setIsAsking(true);
    setError(null);
    setAnswer(null);
    try {
      setAnswer(await askAnalyst(matchId, trimmed));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The analyst could not answer.");
    } finally {
      setIsAsking(false);
    }
  }

  return (
    <section className="explanationPanel sectionGap askPanel">
      <div className="panelTitle">
        <MessageSquareText size={18} />
        <h2>Ask the Analyst</h2>
        <small className="mutedSmall pushRight">Answers use only MatchIQ&apos;s data for this match</small>
      </div>

      <form
        className="askForm"
        onSubmit={(event) => {
          event.preventDefault();
          submit(question);
        }}
      >
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="e.g. Why did the momentum change in the second half?"
          maxLength={500}
          aria-label="Question about this match"
          disabled={isAsking}
        />
        <button type="submit" disabled={isAsking || question.trim().length < 3}>
          <Send size={16} />
          {isAsking ? "Thinking..." : "Ask"}
        </button>
      </form>

      {!answer && !isAsking && !error && (
        <div className="suggestions">
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" onClick={() => submit(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {isAsking && <p className="emptyState">Reading the match data...</p>}
      {error && <div className="statusBanner error">{error}</div>}

      {answer && (
        <div className="askAnswer">
          {!answer.answerable && <span className="stageBadge">Not in MatchIQ&apos;s data</span>}
          <p>{answer.answer}</p>

          {answer.turning_points.length > 0 && (
            <div className="askTurningPoints">
              <strong>
                <GitBranch size={14} /> Turning points referenced
              </strong>
              <ul>
                {answer.turning_points.map((point) => (
                  <li key={`${point.team}-${point.start_minute}`}>
                    {point.team}, {point.start_minute}&apos;–{point.end_minute}&apos;: momentum +
                    {point.momentum_change.toFixed(0)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <small className="mutedSmall">
            {answer.cited_minutes.length > 0 && <>Minutes cited: {answer.cited_minutes.map((m) => `${m}'`).join(", ")} · </>}
            Checked: {Array.from(new Set(answer.tools_used.map((tool) => TOOL_LABELS[tool.name] ?? tool.name))).join(", ") || "none"}
            {" · "}
            {(answer.latency_ms / 1000).toFixed(1)}s
          </small>
        </div>
      )}
    </section>
  );
}
