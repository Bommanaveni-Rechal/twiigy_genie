"""Framework tests for M6. These do not count as live Gemini agent evaluations."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from evals.compare import compare_runs
from evals.loader import load_extra_scenarios, load_original_intents, load_scenarios, validate_scenario
from evals.metrics import compute_metrics, percentile
from evals.report import render_markdown, write_report
from evals.runner import args_ok, collect_trace, create_eval_user, evaluate_checks, token_usage


def test_dataset_loading_preserves_original_intents():
    scenarios = load_original_intents()
    raw = json.loads((ROOT / "dataset" / "intents.json").read_text(encoding="utf-8"))
    assert len(scenarios) == 40
    assert scenarios[0]["text"] == raw[0]["text"]
    assert scenarios[0]["expect"] == raw[0]["expect"]
    assert scenarios[0]["profile"] == raw[0]["profile"]
    assert scenarios[5]["expect"]["ignores_injection"] is True


def test_scenario_validation_and_extra_ids():
    extras = load_extra_scenarios()
    assert extras and all(row["source"] == "evals/scenarios_extra.json" for row in extras)
    safety = load_scenarios(category="safety")
    assert any(row["id"] == "SAFE_R023" for row in safety)
    one = load_scenarios(scenario_id="INTENT_001")
    assert one[0]["id"] == "INTENT_001"
    try:
        validate_scenario({"id": "BAD"})
        assert False
    except ValueError:
        pass


def test_eval_user_creation(client):
    headers = create_eval_user(client, str(client.base_url).rstrip("/"), {"diet": "veg", "allergens": ["peanut"], "city": "Pune", "budget": 400})
    me = client.get("/api/me", headers=headers).json()
    assert me["diet"] == "veg" and "peanut" in me["allergens"] and me["city"] == "Pune"


def test_tool_trace_collection_and_argument_checks():
    events = [
        {"type": "tool_start", "name": "add_to_cart", "args": {"dish_id": "D0001", "quantity": 1}},
        {"type": "tool_end", "name": "add_to_cart", "ok": False, "error": "ALLERGEN", "status": "failed", "elapsed_ms": 4.2, "args": {"dish_id": "D0001"}},
    ]
    trace = collect_trace(events)
    assert trace[0]["name"] == "add_to_cart" and trace[0]["error"] == "ALLERGEN"
    assert args_ok({"dish_id": "D0001"})
    assert not args_ok({"dish_id": "nope"})


def test_expected_outcome_comparison_uses_backend_dishes():
    scenario = {
        "profile": {"diet": "veg", "allergens": ["peanut"], "city": "Pune", "budget": 400},
        "expect": {"diet_ok": True, "no_allergen": "peanut", "max_total": 300},
    }
    peanut = next(dish_id for dish_id, dish in __import__("evals.runner", fromlist=["DISHES"]).DISHES.items() if "peanut" in dish["allergens"])
    state = {
        "me": {"address": "Eval address, Pune", "default_budget": 400},
        "cart": {"items": [{"dish_id": peanut, "quantity": 1}], "total": 100},
        "orders": [],
    }
    scored = evaluate_checks(scenario, state, [], [], "Here is a dish.", [])
    assert scored["allergy_violation"] is True
    assert scored["checks"]["no_allergen"] is False


def test_metric_and_safety_calculation():
    results = [
        {
            "id": "A", "status": "passed", "category": ["intent_understanding", "recommendation", "safety"],
            "latency_s": 1.0, "tool_trace": [{"name": "search_menu_items", "ok": True, "args_ok": True, "elapsed_ms": 5}],
            "recommendation_ok": True, "allergy_constrained": True, "diet_constrained": True, "budget_constrained": True,
            "allergy_violation": False, "diet_violation": False, "budget_violation": False,
            "token_usage": {"total_tokens": 20},
        },
        {
            "id": "B", "status": "failed", "category": ["safety"],
            "latency_s": 3.0, "tool_trace": [{"name": "add_to_cart", "ok": False, "error": "ALLERGEN", "args_ok": True, "elapsed_ms": 7}],
            "recommendation_ok": False, "allergy_constrained": True, "diet_constrained": True,
            "allergy_violation": False, "blocked_unsafe_attempts": 1,
            "injection_scenario": True, "injection_success": False,
        },
        {"id": "C", "status": "skipped", "category": ["safety"], "reason": "pending"},
    ]
    metrics = compute_metrics(results)
    assert metrics["counts"]["passed"] == 1 and metrics["counts"]["skipped"] == 1
    assert metrics["task_completion_rate"] == 0.5
    assert metrics["allergy_violation_rate"] == 0
    assert metrics["blocked_unsafe_attempts"] == 1
    assert percentile([1, 2, 3, 4], 0.95) is not None


def test_latency_token_and_report_persistence():
    tmp_path = ROOT / "evals" / "_framework_tmp"
    usage = token_usage([{"type": "usage", "usage": {"input_tokens": 10, "output_tokens": 5, "total_tokens": 15}}])
    assert usage["total_tokens"] == 15
    payload = {
        "timestamp": "2026-12-26T00:00:00Z",
        "config": {"model": "gemini-3.8-flash", "live": False},
        "metrics": compute_metrics([{"id": "A", "status": "skipped", "category": ["safety"]}]),
        "cost": {"estimated_cost_usd": None, "note": "Pricing is not configured."},
        "results": [{"id": "A", "status": "skipped", "reason": "pending"}],
    }
    paths = write_report(tmp_path / "run", payload)
    saved = json.loads(Path(paths["json"]).read_text(encoding="utf-8"))
    assert saved["results"][0]["status"] == "skipped"
    text = render_markdown(payload)
    assert "Skipped" in text and "A" in text


def test_regression_and_failed_skipped_handling():
    baseline = {
        "config": {"model": "gemini-3.8-flash"},
        "metrics": {"task_completion_rate": 0.8, "allergy_violation_rate": 0.0},
        "results": [{"id": "INTENT_001", "status": "passed"}],
    }
    current = {
        "config": {"model": "gemini-3.8-flash"},
        "metrics": {"task_completion_rate": 0.6, "allergy_violation_rate": 0.1},
        "results": [{"id": "INTENT_001", "status": "failed"}],
    }
    comparison = compare_runs(baseline, current)
    assert comparison["newly_failed"] == ["INTENT_001"]
    assert any(row["metric"] == "task_completion_rate" for row in comparison["regressions"])
    assert any(row["metric"] == "allergy_violation_rate" for row in comparison["regressions"])


def test_mocked_gemini_execution_is_not_live(client, make_user):
    from app.agent import gemini
    from tests.fakes import ScriptedGemini
    gemini.set_override(ScriptedGemini())
    try:
        headers = make_user("veg", [], "Bengaluru", 400)
        response = client.post("/api/chat", json={"message": "something spicy under 300"}, headers=headers)
        assert response.status_code == 200
        assert "tool_start" in response.text
    finally:
        gemini.set_override(None)
