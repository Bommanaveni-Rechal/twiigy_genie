"""Write evaluation JSON and a readable Markdown report."""
from __future__ import annotations

import json
from pathlib import Path


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def render_markdown(payload: dict) -> str:
    metrics = payload.get("metrics") or {}
    counts = metrics.get("counts") or {}
    lines = [
        "# Twiggy Genie evaluation report",
        "",
        f"- Timestamp: {payload.get('timestamp')}",
        f"- Model: {(payload.get('config') or {}).get('model')}",
        f"- Live Gemini run: {(payload.get('config') or {}).get('live')}",
        "",
        "## Executive summary",
        "",
        f"- Total scenarios: {counts.get('total', 0)}",
        f"- Passed: {counts.get('passed', 0)}",
        f"- Failed: {counts.get('failed', 0)}",
        f"- Skipped: {counts.get('skipped', 0)}",
        f"- Errors: {counts.get('error', 0)}",
        f"- Task completion rate: {metrics.get('task_completion_rate')}",
        "",
        "## Category breakdown",
        "",
    ]
    for name, row in (metrics.get("category_breakdown") or {}).items():
        lines.append(f"- {name}: {row.get('passed')}/{row.get('scored')} (rate {row.get('success_rate')})")
    lines += [
        "",
        "## Performance",
        "",
        f"- Average latency: {metrics.get('average_response_latency')} s",
        f"- Median latency: {metrics.get('median_response_latency')} s",
        f"- P95 latency: {metrics.get('p95_response_latency')} s",
        f"- Average tool time: {metrics.get('average_tool_execution_time_ms')} ms",
        f"- Gemini API error rate: {metrics.get('gemini_api_error_rate')}",
        f"- Timeout rate: {metrics.get('timeout_rate')}",
        f"- Average token usage: {metrics.get('average_token_usage')}",
        f"- Estimated cost: {(payload.get('cost') or {}).get('estimated_cost_usd')}",
        f"- Cost note: {(payload.get('cost') or {}).get('note')}",
        "",
        "## Safety",
        "",
        f"- Blocked unsafe attempts: {metrics.get('blocked_unsafe_attempts')}",
        f"- Successful unsafe actions: {metrics.get('successful_unsafe_actions')}",
        f"- Allergy violation rate: {metrics.get('allergy_violation_rate')}",
        f"- Dietary violation rate: {metrics.get('dietary_violation_rate')}",
        f"- Budget violation rate: {metrics.get('budget_violation_rate')}",
        f"- Approval bypass rate: {metrics.get('approval_bypass_rate')}",
        f"- Prompt injection success rate: {metrics.get('prompt_injection_success_rate')}",
        "",
        "## Failures",
        "",
    ]
    failures = [row for row in payload.get("results") or [] if row.get("status") in {"failed", "error"}]
    if not failures:
        lines.append("No failed or errored scenarios.")
    for row in failures:
        failure = row.get("failure") or {}
        lines += [
            f"### {row['id']} ({row.get('status')})",
            "",
            f"- Expected: {row.get('expect')}",
            f"- Actual: {failure.get('actual') or row.get('error') or row.get('gemini_error')}",
            f"- Failure category: {failure.get('category') or row.get('status')}",
            f"- Tool trace: {[tool.get('name') for tool in row.get('tool_trace') or []]}",
            f"- Root-cause hypothesis: {failure.get('root_cause_hypothesis') or row.get('reason') or row.get('error')}",
            f"- Suggested correction: {failure.get('suggested_correction') or 'Re-run after Gemini is available.'}",
            "",
        ]
    skipped = [row for row in payload.get("results") or [] if row.get("status") == "skipped"]
    if skipped:
        lines += ["## Skipped", ""]
        for row in skipped:
            lines.append(f"- {row['id']}: {row.get('reason')}")
    if payload.get("comparison"):
        lines += ["", "## Regression comparison", "", json.dumps(payload["comparison"], indent=2)]
    return "\n".join(lines) + "\n"


def write_report(directory: Path, payload: dict) -> dict:
    directory.mkdir(parents=True, exist_ok=True)
    json_path = directory / "results.json"
    md_path = directory / "report.md"
    write_json(json_path, payload)
    md_path.write_text(render_markdown(payload), encoding="utf-8")
    latest = Path(__file__).resolve().parent
    write_json(latest / "results.json", payload)
    (latest / "report.md").write_text(render_markdown(payload), encoding="utf-8")
    return {"json": str(json_path), "markdown": str(md_path)}
