"""Safety rules shared by REST and MCP. Money inside this module is integer paise."""
import hashlib
import json
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

HIGH_VALUE_PAISE = 200_000
TTL = timedelta(minutes=5)

SYNONYMS = {
    "peanut": ["peanut", "groundnut"],
    "dairy": ["dairy", "milk", "paneer", "ghee", "butter", "cheese", "curd", "cream"],
    "gluten": ["gluten", "wheat", "maida"],
    "tree_nut": ["tree nut", "tree_nut", "cashew", "almond", "pistachio", "walnut", "hazelnut"],
    "soy": ["soy", "soya", "tofu"],
    "shellfish": ["shellfish", "prawn", "shrimp", "crab", "lobster"],
    "egg": ["egg"],
}
DIETS = {
    "veg": {"veg"},
    "vegan": {"veg"},
    "jain": {"veg"},
    "eggetarian": {"veg", "egg"},
    "nonveg": {"veg", "egg", "nonveg"},
}
DIET_ALIASES = {
    "veg": "veg",
    "vegetarian": "veg",
    "vegan": "vegan",
    "jain": "jain",
    "eggetarian": "eggetarian",
    "egg": "eggetarian",
    "nonveg": "nonveg",
    "non-veg": "nonveg",
    "non veg": "nonveg",
    "nonvegetarian": "nonveg",
}
VEGAN_BLOCK = {"dairy", "egg"}
TRANSITIONS = {
    "PLACED": {"ACCEPTED", "CANCELLED"},
    "ACCEPTED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"OUT_FOR_DELIVERY"},
    "OUT_FOR_DELIVERY": {"DELIVERED"},
}


class Violation(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class Dish:
    id: str
    restaurant_id: str
    price: int
    category: str | None
    jain_friendly: bool | None
    allergens: frozenset[str] | None
    text: str = ""
    available: bool = True


def canonical_diet(value: str | None) -> str | None:
    if not value:
        return None
    return DIET_ALIASES.get(value.strip().lower())


def norm_allergen(value: str) -> str:
    text = value.strip().lower().replace("-", "_").replace(" ", "_")
    text = text.removesuffix("s") if text.endswith("s") and text not in {"glass"} else text
    aliases = {"groundnut": "peanut", "milk": "dairy", "wheat": "gluten", "tree_nuts": "tree_nut", "nuts": "tree_nut"}
    if text.endswith("s") and text[:-1] in SYNONYMS:
        text = text[:-1]
    return aliases.get(text, text)


def check_dish(dish: Dish, diet: str, allergies: set[str]) -> None:
    if not dish.available or dish.price <= 0:
        raise Violation("ITEM_UNAVAILABLE")
    if diet not in DIETS or (diet != "nonveg" and dish.category not in DIETS[diet]):
        raise Violation("DIET")
    if diet == "jain" and dish.jain_friendly is not True:
        raise Violation("DIET")
    if dish.allergens is None:
        raise Violation("ALLERGEN_UNKNOWN")
    declared = {norm_allergen(a) for a in dish.allergens}
    if diet == "vegan" and declared & VEGAN_BLOCK:
        raise Violation("DIET")
    wanted = {norm_allergen(a) for a in allergies if a and a.strip()}
    if not wanted:
        return
    haystack = dish.text.lower()
    for allergen in wanted:
        words = SYNONYMS.get(allergen, [allergen])
        pattern = r"\b(?:%s)s?\b" % "|".join(re.escape(w) for w in words)
        if declared & {norm_allergen(w) for w in words} or re.search(pattern, haystack):
            raise Violation("ALLERGEN")


def check_order(
    lines: list[tuple[Dish, int]],
    *,
    diet: str,
    allergies: set[str],
    budget: int | None,
    is_open: bool,
    fees: int = 0,
    high_value_approved: bool = False,
) -> int:
    if not lines:
        raise Violation("EMPTY_CART")
    if not is_open:
        raise Violation("RESTAURANT_CLOSED")
    if len({dish.restaurant_id for dish, _ in lines}) > 1:
        raise Violation("MULTIPLE_RESTAURANTS")
    for dish, qty in lines:
        if type(qty) is not int or not 1 <= qty <= 20:
            raise Violation("QUANTITY")
        check_dish(dish, diet, allergies)
    total = sum(dish.price * qty for dish, qty in lines) + fees
    if budget is not None and total > budget:
        raise Violation("OVER_BUDGET")
    if total > HIGH_VALUE_PAISE and not high_value_approved:
        raise Violation("HIGH_VALUE_APPROVAL_REQUIRED")
    return total


def snapshot(lines: list[tuple[Dish, int]], total: int, address: str) -> str:
    items = sorted((dish.id, dish.restaurant_id, dish.price, qty) for dish, qty in lines)
    restaurants = sorted({dish.restaurant_id for dish, _ in lines})
    return hashlib.sha256(json.dumps([items, restaurants, total, address]).encode()).hexdigest()


@dataclass
class Confirmation:
    user_id: str
    snapshot_hash: str
    expires_at: datetime
    consumed_at: datetime | None = None
    id: str = ""


def issue(user_id: str, snap: str, now: datetime) -> Confirmation:
    return Confirmation(user_id, snap, now + TTL, id=secrets.token_urlsafe(32))


def check_confirmation(confirmation: Confirmation | None, user_id: str, snap: str, now: datetime) -> None:
    if confirmation is None or confirmation.user_id != user_id:
        raise Violation("CONFIRMATION_NOT_FOUND")
    if confirmation.consumed_at:
        raise Violation("CONFIRMATION_USED")
    if now >= confirmation.expires_at:
        raise Violation("CONFIRMATION_EXPIRED")
    if confirmation.snapshot_hash != snap:
        raise Violation("CART_CHANGED")


def check_transition(old: str, new: str) -> None:
    if new not in TRANSITIONS.get(old, set()):
        raise Violation("INVALID_TRANSITION")
