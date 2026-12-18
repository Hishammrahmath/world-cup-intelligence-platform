"""Run the Match Analyst eval set against the real Claude API.

Usage (from the repo root, with ANTHROPIC_API_KEY set):
    backend/.venv/bin/python evals/run_evals.py
    backend/.venv/bin/python evals/run_evals.py --only final-winner,trick-weather

Grading is mechanical, no LLM judge:
- Factual questions: an answer is grounded-correct when it matches every
  regex in required_facts (case-insensitive) and the analyst said it was
  answerable.
- Trick questions: correct when the analyst set answerable to false.

Each run writes the full per-question results to evals/results/.
"""

import argparse
import json
import re
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path

EVALS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(EVALS_DIR.parent / "backend"))

from app.services.match_analyst import (  # noqa: E402
    EFFORT,
    MAX_TOKENS,
    MAX_TOOL_CALLS,
    MODEL,
    AnalystError,
    answer_question,
    make_client,
)


def load_questions(only: set[str] | None) -> list[dict]:
    lines = (EVALS_DIR / "questions.jsonl").read_text().splitlines()
    questions = [json.loads(line) for line in lines if line.strip()]
    if only:
        questions = [q for q in questions if q["id"] in only]
    return questions


def grade(question: dict, result) -> dict:
    if question["trick"]:
        return {"correct": not result.answerable, "missing_facts": []}

    missing = [
        pattern
        for pattern in question["required_facts"]
        if not re.search(pattern, result.answer, flags=re.IGNORECASE)
    ]
    return {"correct": result.answerable and not missing, "missing_facts": missing}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", help="Comma-separated question ids to run.")
    args = parser.parse_args()
    only = set(args.only.split(",")) if args.only else None

    questions = load_questions(only)
    client = make_client()
    rows = []

    print(f"Model {MODEL}, effort {EFFORT}, max_tokens {MAX_TOKENS}, max tool calls {MAX_TOOL_CALLS}")
    print(f"Running {len(questions)} questions...\n")

    for question in questions:
        try:
            result = answer_question(question["match_id"], question["question"], client=client)
        except AnalystError as error:
            print(f"ERROR {question['id']}: {error}")
            rows.append({"id": question["id"], "trick": question["trick"], "error": str(error), "correct": False})
            continue

        graded = grade(question, result)
        rows.append(
            {
                "id": question["id"],
                "trick": question["trick"],
                "match_id": question["match_id"],
                "question": question["question"],
                "answer": result.answer,
                "answerable": result.answerable,
                "correct": graded["correct"],
                "missing_facts": graded["missing_facts"],
                "tools_used": [t["name"] for t in result.tools_used],
                "latency_ms": result.latency_ms,
                "input_tokens": result.usage.input_tokens,
                "output_tokens": result.usage.output_tokens,
                "cache_creation_input_tokens": result.usage.cache_creation_input_tokens,
                "cache_read_input_tokens": result.usage.cache_read_input_tokens,
                "cost_usd": result.usage.cost_usd,
            }
        )
        mark = "PASS" if graded["correct"] else "FAIL"
        extra = f" missing={graded['missing_facts']}" if graded["missing_facts"] else ""
        print(
            f"{mark} {question['id']:<26} answerable={result.answerable!s:<5} "
            f"tools={len(result.tools_used)} {result.latency_ms} ms "
            f"${result.usage.cost_usd:.6f}{extra}"
        )

    completed = [r for r in rows if "error" not in r]
    factual = [r for r in rows if not r["trick"]]
    tricks = [r for r in rows if r["trick"]]
    latencies = [r["latency_ms"] for r in completed]
    costs = [r["cost_usd"] for r in completed]

    summary = {
        "model": MODEL,
        "effort": EFFORT,
        "questions": len(rows),
        "errors": len(rows) - len(completed),
        "grounded_accuracy": f"{sum(r['correct'] for r in factual)}/{len(factual)}",
        "grounded_accuracy_pct": round(100 * sum(r["correct"] for r in factual) / len(factual), 1) if factual else None,
        "refusal_accuracy": f"{sum(r['correct'] for r in tricks)}/{len(tricks)}",
        "refusal_accuracy_pct": round(100 * sum(r["correct"] for r in tricks) / len(tricks), 1) if tricks else None,
        "avg_latency_ms": round(statistics.mean(latencies)) if latencies else None,
        "median_latency_ms": round(statistics.median(latencies)) if latencies else None,
        "avg_cost_usd": round(statistics.mean(costs), 6) if costs else None,
        "total_cost_usd": round(sum(costs), 6),
        "avg_input_tokens": round(statistics.mean(r["input_tokens"] for r in completed)) if completed else None,
        "avg_output_tokens": round(statistics.mean(r["output_tokens"] for r in completed)) if completed else None,
    }

    print("\n=== Summary ===")
    print(f"Grounded accuracy:      {summary['grounded_accuracy']} = {summary['grounded_accuracy_pct']}%")
    print(f"Correct refusals:       {summary['refusal_accuracy']} = {summary['refusal_accuracy_pct']}%")
    print(f"Average latency:        {summary['avg_latency_ms']} ms (median {summary['median_latency_ms']} ms)")
    avg_cost = "n/a" if summary["avg_cost_usd"] is None else f"${summary['avg_cost_usd']:.6f}"
    print(f"Average cost/question:  {avg_cost}  (total ${summary['total_cost_usd']:.6f})")
    print(f"Average tokens:         {summary['avg_input_tokens']} in / {summary['avg_output_tokens']} out")
    print(f"Errors:                 {summary['errors']}")

    results_dir = EVALS_DIR / "results"
    results_dir.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = results_dir / f"run-{stamp}.json"
    out.write_text(json.dumps({"summary": summary, "results": rows}, indent=2, ensure_ascii=False))
    print(f"\nFull results: {out.relative_to(EVALS_DIR.parent)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
