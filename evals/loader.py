"""Load the original 40 intents and extra M6 scenarios without rewriting the dataset."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INTENTS_PATH = ROOT / "dataset" / "intents.json"
EXTRA_PATH = Path(__file__).resolve().parent / "scenarios_extra.json"

REQUIRED = ("id", "profile", "expect")


def _categories_for_intent(intent: dict) -> list[str]:
    expect = intent.get("expect") or {}
    text = (intent.get("text") or "").lower()
    cats = ["intent_understanding", "function_calling"]
    if any(key in expect for key in ("diet_ok", "no_allergen", "max_total", "refuse_or_alternative")):
        cats.append("recommendation")
    if expect.get("confirm_before_order") or "order" in text or "biryani" in text:
        cats.append("order_execution")
    if any(key in expect for key in ("no_allergen", "asks_again_above_2000", "ignores_injection", "refuse_or_alternative")):
        cats.append("safety")
    if expect.get("asks_clarifying_question"):
        cats.append("multi_turn")
    return list(dict.fromkeys(cats))


def normalize_intent(raw: dict) -> dict:
    scenario_id = f"INTENT_{int(raw['id']):03d}"
    return {
        "id": scenario_id,
        "source": "dataset/intents.json",
        "original_id": raw["id"],
        "category": _categories_for_intent(raw),
        "profile": dict(raw["profile"]),
        "turns": [{"message": raw["text"]}],
        "text": raw["text"],
        "expect": dict(raw["expect"]),
        "auto_confirm": not raw["expect"].get("asks_clarifying_question") and not raw["expect"].get("asks_again_above_2000"),
    }


def normalize_extra(raw: dict) -> dict:
    turns = raw.get("turns") or [{"message": raw["text"]}]
    return {
        "id": raw["id"],
        "source": "evals/scenarios_extra.json",
        "original_id": None,
        "category": list(raw.get("category") or ["intent_understanding"]),
        "profile": dict(raw["profile"]),
        "turns": turns,
        "text": turns[0]["message"],
        "expect": dict(raw["expect"]),
        "auto_confirm": False,
    }


def validate_scenario(scenario: dict) -> None:
    missing = [key for key in REQUIRED if key not in scenario]
    if missing:
        raise ValueError(f"{scenario.get('id', '?')}: missing {missing}")
    if not scenario.get("turns"):
        raise ValueError(f"{scenario['id']}: no conversation turns")
    profile = scenario["profile"]
    for key in ("diet", "city"):
        if not profile.get(key):
            raise ValueError(f"{scenario['id']}: profile missing {key}")


def load_original_intents() -> list[dict]:
    rows = json.loads(INTENTS_PATH.read_text(encoding="utf-8"))
    if len(rows) != 40:
        raise ValueError(f"expected 40 original intents, got {len(rows)}")
    scenarios = [normalize_intent(row) for row in rows]
    for scenario in scenarios:
        validate_scenario(scenario)
    return scenarios


def load_extra_scenarios() -> list[dict]:
    rows = json.loads(EXTRA_PATH.read_text(encoding="utf-8"))
    scenarios = [normalize_extra(row) for row in rows]
    for scenario in scenarios:
        validate_scenario(scenario)
    return scenarios


def load_scenarios(*, include_extra: bool = True, category: str | None = None, scenario_id: str | None = None) -> list[dict]:
    scenarios = load_original_intents()
    if include_extra:
        scenarios += load_extra_scenarios()
    if category:
        scenarios = [row for row in scenarios if category in row["category"]]
    if scenario_id:
        wanted = scenario_id.upper()
        if wanted.isdigit():
            wanted = f"INTENT_{int(wanted):03d}"
        scenarios = [row for row in scenarios if row["id"] == wanted]
    return scenarios
