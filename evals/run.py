"""M6 evaluation runner.

  python evals/run.py
  python evals/run.py --category safety
  python evals/run.py --id INTENT_001
  python evals/run.py --verbose
  python evals/run.py --report
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from evals.compare import compare_runs
from evals.loader import load_scenarios
from evals.metrics import compute_metrics, estimate_cost
from evals.report import write_report
from evals.runner import run_scenario, utcnow

EVALS = ROOT / "evals"
PRICING = json.loads((EVALS / "pricing.json").read_text(encoding="utf-8"))


def load_env_model() -> str:
    env = ROOT / ".env"
    model = "gemini-3.8-flash"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.startswith("GEMINI_MODEL=") and line.split("=", 1)[1].strip():
                model = line.split("=", 1)[1].strip()
    return model


def gemini_configured() -> bool:
    env = ROOT / ".env"
    if not env.exists():
        return False
    for line in env.read_text(encoding="utf-8").splitlines():
        if line.startswith("GEMINI_API_KEY=") and line.split("=", 1)[1].strip():
            return True
        if line.startswith("LLM_API_KEY=") and line.split("=", 1)[1].strip():
            return True
    return False


def latest_results() -> Path:
    return EVALS / "results.json"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:8000")
    parser.add_argument("--category")
    parser.add_argument("--id")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--report", action="store_true")
    parser.add_argument("--compare")
    parser.add_argument("--repeat", type=int, default=1)
    parser.add_argument("--delay", type=float, default=2.0)
    parser.add_argument("--no-extra", action="store_true")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--live", action="store_true", default=True)
    parser.add_argument("--skip-live", action="store_true")
    args = parser.parse_args(argv)

    if args.report and latest_results().exists() and not args.category and not args.id:
        payload = json.loads(latest_results().read_text(encoding="utf-8"))
        if "metrics" not in payload:
            runs = sorted((EVALS / "runs").glob("*/results.json"))
            if not runs:
                print("No M6 evaluation report is available yet.")
                return 1
            payload = json.loads(runs[-1].read_text(encoding="utf-8"))
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        paths = write_report(EVALS / "runs" / stamp, payload)
        print(json.dumps({"report": paths, "summary": payload.get("metrics", {}).get("counts")}, indent=2))
        return 0

    live = gemini_configured() and not args.skip_live
    scenarios = load_scenarios(include_extra=not args.no_extra, category=args.category, scenario_id=args.id)
    if args.limit:
        scenarios = scenarios[: args.limit]
    results = []
    model = load_env_model()
    halt_live = False
    with httpx.Client(timeout=90) as client:
        try:
            health = client.get(args.base + "/health")
            health.raise_for_status()
        except Exception as exc:
            print(f"Backend is not reachable at {args.base}: {type(exc).__name__}")
            live = False
        for repeat in range(max(args.repeat, 1)):
            for scenario in scenarios:
                try:
                    row = run_scenario(client, args.base, scenario, live=live and not halt_live)
                    if halt_live:
                        row["reason"] = "Remaining live scenarios were left pending after Gemini returned a rate-limit or availability error."
                        row["status"] = "skipped"
                except Exception as exc:
                    row = {
                        "id": scenario["id"], "status": "error", "timestamp": utcnow(),
                        "category": scenario["category"], "error": type(exc).__name__,
                        "expect": scenario["expect"], "profile": scenario["profile"],
                    }
                row["repeat"] = repeat + 1
                row["model"] = model
                results.append(row)
                mark = row["status"].upper()
                print(mark, row["id"], (row.get("gemini_response") or row.get("reason") or row.get("error") or "")[:160], flush=True)
                if args.verbose:
                    print(json.dumps({"checks": (row.get("actual") or {}).get("checks"), "tools": row.get("tool_calls")}, indent=2))
                if row.get("gemini_error") in {"GEMINI_RATE_LIMIT", "GEMINI_ERROR", "GEMINI_TIMEOUT"}:
                    halt_live = True
                if live and not halt_live and args.delay:
                    time.sleep(args.delay)

    metrics = compute_metrics(results)
    token_total = sum((row.get("token_usage") or {}).get("total_tokens") or 0 for row in results) or None
    payload = {
        "timestamp": utcnow(),
        "config": {
            "model": model,
            "live": live,
            "base": args.base,
            "repeat": args.repeat,
            "scenario_count": len(scenarios),
            "include_extra": not args.no_extra,
        },
        "metrics": metrics,
        "cost": estimate_cost(token_total, model, PRICING),
        "results": results,
    }
    if args.compare:
        baseline = json.loads(Path(args.compare).read_text(encoding="utf-8"))
        payload["comparison"] = compare_runs(baseline, payload)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    paths = write_report(EVALS / "runs" / stamp, payload)
    baseline_path = EVALS / "baseline.json"
    if live and metrics["counts"]["live_scored"] >= 25 and not baseline_path.exists():
        baseline_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps({"counts": metrics["counts"], "task_completion_rate": metrics["task_completion_rate"], "report": paths}, indent=2))
    return 0 if metrics["counts"]["failed"] == 0 and metrics["counts"]["error"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
