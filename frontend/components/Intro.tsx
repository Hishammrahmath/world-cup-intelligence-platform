"use client";

import { useEffect } from "react";
import { ArrowDown } from "lucide-react";
import { SELECT_EVENT } from "@/lib/album";

function scrollToMatches(behavior: ScrollBehavior) {
  document.getElementById("matches")?.scrollIntoView({ behavior, block: "start" });
}

export default function Intro() {
  useEffect(() => {
    // A shared link to a specific match (/?match=103) skips the intro and opens on that match.
    // While the match loads the page grows, so keep it pinned to the dashboard until it settles
    // (at most 3 s) or the visitor scrolls themselves.
    const cleanups: Array<() => void> = [];
    if (new URLSearchParams(window.location.search).has("match")) {
      const target = document.getElementById("matches");
      scrollToMatches("auto");
      if (target) {
        const observer = new ResizeObserver(() => scrollToMatches("auto"));
        observer.observe(target);
        const stop = () => observer.disconnect();
        const timer = window.setTimeout(stop, 3000);
        const userEvents = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
        userEvents.forEach((name) => window.addEventListener(name, stop, { once: true, passive: true }));
        cleanups.push(() => {
          stop();
          window.clearTimeout(timer);
          userEvents.forEach((name) => window.removeEventListener(name, stop));
        });
      }
    }
    // Picking a match from the album rail also brings the dashboard into view.
    const onSelect = () => scrollToMatches("smooth");
    window.addEventListener(SELECT_EVENT, onSelect);
    cleanups.push(() => window.removeEventListener(SELECT_EVENT, onSelect));
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return (
    <section className="intro" aria-labelledby="intro-title">
      <div className="introInner">
        <h1 id="intro-title" className="introMark">
          <span className="srOnly">MatchIQ AI</span>
          {/* "AI" opens up: the A becomes an a and M, t, c, h and Q unfold to spell MatchIQ. */}
          <span className="introWord" aria-hidden="true">
            <span className="introGone">M</span>
            <span className="introA">
              <span className="introLower">a</span>
              <span className="introUpper">A</span>
            </span>
            <span className="introGone">t</span>
            <span className="introGone">c</span>
            <span className="introGone">h</span>
            <b className="introI">I</b>
            <b className="introGone">Q</b>
          </span>
        </h1>
        <p className="introLead">
          Every match of the FIFA World Cup 2026, explained by momentum. MatchIQ AI scores each minute from goals,
          assists and cards, finds the turning points, and has an AI analyst that answers your questions using only
          the match data.
        </p>
        <p className="introFacts">104 matches · 48 teams · 1,248 players</p>
        <button type="button" className="introCue" onClick={() => scrollToMatches("smooth")}>
          Scroll to the matches
          <ArrowDown size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
