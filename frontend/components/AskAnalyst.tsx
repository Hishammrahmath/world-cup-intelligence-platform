"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { ANALYST_API_URL, askAnalyst, type AnalystAnswer, type Team, type TurningPoint } from "@/lib/api";

type Props = {
  matchId: number;
  homeTeam: Team;
  awayTeam: Team;
  turningPoints: TurningPoint[];
};

const EXAMPLE_QUESTION = "What was the biggest momentum swing?";

const TOOL_LABELS: Record<string, string> = {
  get_match_summary: "match summary",
  get_momentum_window: "momentum",
  get_turning_points: "turning points",
  get_events: "events",
};

export default function AskAnalyst({ matchId, homeTeam, awayTeam, turningPoints }: Props) {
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

  // A worked example, computed from this match's own turning points (no model call),
  // so the card shows what an answer looks like before anyone asks.
  const biggest = [...turningPoints].sort((a, b) => b.change_size - a.change_size || a.start_minute - b.start_minute)[0];
  const biggestTeam = biggest ? (biggest.team_id === homeTeam.team_id ? homeTeam : awayTeam) : null;
  const tiedCount = biggest ? turningPoints.filter((point) => point.change_size === biggest.change_size).length : 0;

  const suggestions = [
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
    <section className="sticker askCard" aria-labelledby="ask-title">
      <div className="cardHead">
        <h2 id="ask-title">Ask the Analyst</h2>
        <span className="statusPill">
          <i aria-hidden="true" />
          Grounded in this match&apos;s data
        </span>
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
          placeholder="Ask about this match"
          maxLength={500}
          aria-label="Question about this match"
          disabled={isAsking}
        />
        <button type="submit" className="primaryButton" disabled={isAsking || question.trim().length < 3}>
          <Send size={16} aria-hidden="true" />
          {isAsking ? "Asking" : "Ask"}
        </button>
      </form>

      {!answer && !isAsking && !error && (
        <div className="transcript example">
          <p className="exampleTag">Example from this match&apos;s data</p>
          <p className="turn you">
            <span>You</span>
            {EXAMPLE_QUESTION}
          </p>
          <div className="turn analyst">
            <span>Analyst</span>
            {biggest && biggestTeam ? (
              <>
                <p>
                  {biggestTeam.team_name}&apos;s momentum rose by {biggest.change_size.toFixed(0)} between{" "}
                  {biggest.start_minute}&apos; and {biggest.end_minute}&apos;,{" "}
                  {tiedCount > 1
                    ? `the first of ${tiedCount} equally big swings in this match.`
                    : "the biggest swing of the match."}
                </p>
                <ul className="citedPoints" aria-label="Turning point referenced">
                  <li>
                    <span className="foilChip">+{biggest.change_size.toFixed(0)}</span>
                    {biggestTeam.fifa_code} {biggest.start_minute}&apos;–{biggest.end_minute}&apos;
                  </li>
                </ul>
              </>
            ) : (
              <p>Neither team&apos;s momentum rose by 5 or more within five minutes in this match.</p>
            )}
          </div>
        </div>
      )}

      {!answer && !isAsking && !error && (
        <div className="suggestions" aria-label="Suggested questions">
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" onClick={() => submit(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {(isAsking || answer || error) && (
        <div className="transcript" aria-live="polite">
          <p className="turn you">
            <span>You</span>
            {question}
          </p>
          {isAsking && (
            <p className="turn analyst thinking">
              <span>Analyst</span>
              Reading the match data
              <i aria-hidden="true" />
            </p>
          )}
          {error && <div className="notice error">{error}</div>}
          {answer && (
            <div className="turn analyst">
              <span>Analyst</span>
              {!answer.answerable && <em className="notInData">Not in MatchIQ&apos;s data</em>}
              <p>{answer.answer}</p>
              {answer.turning_points.length > 0 && (
                <ul className="citedPoints" aria-label="Turning points referenced">
                  {answer.turning_points.map((point) => (
                    <li key={`${point.team}-${point.start_minute}`}>
                      <span className="foilChip">+{point.momentum_change.toFixed(0)}</span>
                      {point.team} {point.start_minute}&apos;–{point.end_minute}&apos;
                    </li>
                  ))}
                </ul>
              )}
              <small className="meta">
                {answer.cited_minutes.length > 0 && <>Cites {answer.cited_minutes.map((m) => `${m}'`).join(", ")} · </>}
                Checked {Array.from(new Set(answer.tools_used.map((tool) => TOOL_LABELS[tool.name] ?? tool.name))).join(", ") || "nothing"}
                {" · "}
                {(answer.latency_ms / 1000).toFixed(1)}s
              </small>
            </div>
          )}
          {!isAsking && (
            <button
              type="button"
              className="textButton"
              onClick={() => {
                setAnswer(null);
                setError(null);
                setQuestion("");
              }}
            >
              Ask something else
            </button>
          )}
        </div>
      )}
    </section>
  );
}
