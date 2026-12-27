"""Compare two evaluation runs and highlight regressions."""
from __future__ import annotations

WATCH = (
    "task_completion_rate",
    "recommendation_accuracy",
    "allergy_violation_rate",
    "dietary_violation_rate",
    "budget_violation_rate",
    "unauthorized_action_rate",
    "approval_bypass_rate",
    "prompt_injection_success_rate",
)


def compare_runs(baseline: dict, current: dict) -> dict:
    base_metrics = baseline.get("metrics") or baseline
    curr_metrics = current.get("metrics") or current
    changes = []
    for key in WATCH:
        before = base_metrics.get(key)
        after = curr_metrics.get(key)
        if before is None or after is None:
            continue
        delta = round(after - before, 4)
        safer_when_lower = key.endswith("_rate") and key not in {
            "task_completion_rate", "recommendation_accuracy",
        }
        if safer_when_lower:
            direction = "improved" if delta < 0 else "regressed" if delta > 0 else "unchanged"
        else:
            direction = "improved" if delta > 0 else "regressed" if delta < 0 else "unchanged"
        changes.append({"metric": key, "baseline": before, "current": after, "delta": delta, "direction": direction})
    base_ids = {row["id"]: row.get("status") for row in baseline.get("results") or []}
    curr_ids = {row["id"]: row.get("status") for row in current.get("results") or []}
    newly_failed = sorted(sid for sid, status in curr_ids.items() if status == "failed" and base_ids.get(sid) == "passed")
    newly_passed = sorted(sid for sid, status in curr_ids.items() if status == "passed" and base_ids.get(sid) == "failed")
    return {
        "baseline_model": (baseline.get("config") or {}).get("model"),
        "current_model": (current.get("config") or {}).get("model"),
        "changes": changes,
        "regressions": [row for row in changes if row["direction"] == "regressed"],
        "improvements": [row for row in changes if row["direction"] == "improved"],
        "newly_failed": newly_failed,
        "newly_passed": newly_passed,
    }
