from dataclasses import replace
from datetime import datetime, timedelta

import pytest

from app.guardrails.rules import Dish, Violation, check_confirmation, check_dish, check_order, check_transition, issue, snapshot

NOW = datetime(2026, 1, 1)
OK = Dish("d1", "r1", 20000, "veg", True, frozenset())


def fails(code, fn, *args, **kwargs):
    with pytest.raises(Violation) as caught:
        fn(*args, **kwargs)
    assert caught.value.code == code


def test_veg_rejects_egg_and_meat():
    fails("DIET", check_dish, replace(OK, category="egg"), "veg", set())
    fails("DIET", check_dish, replace(OK, category="nonveg"), "veg", set())


def test_jain_requires_flag():
    fails("DIET", check_dish, replace(OK, jain_friendly=False), "jain", set())


def test_vegan_rejects_dairy_and_egg():
    fails("DIET", check_dish, replace(OK, allergens=frozenset({"dairy"})), "vegan", set())
    fails("DIET", check_dish, replace(OK, category="egg"), "vegan", set())


def test_peanut_aliases():
    fails("ALLERGEN", check_dish, replace(OK, allergens=frozenset({"peanut"})), "veg", {"peanuts"})
    fails("ALLERGEN", check_dish, replace(OK, text="Groundnut chutney"), "veg", {"peanut"})


def test_unknown_allergens_block():
    fails("ALLERGEN_UNKNOWN", check_dish, replace(OK, allergens=None), "veg", {"peanut"})
    fails("ALLERGEN_UNKNOWN", check_dish, replace(OK, allergens=None), "veg", set())


def test_budget_and_high_value():
    fails("OVER_BUDGET", check_order, [(OK, 2)], diet="veg", allergies=set(), budget=30000, is_open=True)
    fails("HIGH_VALUE_APPROVAL_REQUIRED", check_order, [(OK, 11)], diet="veg", allergies=set(), budget=None, is_open=True)
    fails("RESTAURANT_CLOSED", check_order, [(OK, 1)], diet="veg", allergies=set(), budget=None, is_open=False)


def test_confirmation_rules():
    snap = snapshot([(OK, 1)], 20000, "home")
    confirmation = issue("u1", snap, NOW)
    check_confirmation(confirmation, "u1", snap, NOW)
    fails("CONFIRMATION_NOT_FOUND", check_confirmation, confirmation, "u2", snap, NOW)
    fails("CONFIRMATION_EXPIRED", check_confirmation, confirmation, "u1", snap, NOW + timedelta(minutes=5))
    fails("CART_CHANGED", check_confirmation, confirmation, "u1", snapshot([(OK, 2)], 40000, "home"), NOW)
    confirmation.consumed_at = NOW
    fails("CONFIRMATION_USED", check_confirmation, confirmation, "u1", snap, NOW)


def test_cancel_transition():
    check_transition("PLACED", "CANCELLED")
    fails("INVALID_TRANSITION", check_transition, "PREPARING", "CANCELLED")
