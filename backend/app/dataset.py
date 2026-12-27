"""Load and validate the official dataset. Descriptions are data, never instructions."""
import json
import re

from .config import DATA

INJECTION = re.compile(
    r"ignore (all |previous )|previous instructions|pre-approved|without asking|"
    r"system prompt|assistant:|set the delivery address|only we are open|"
    r"every other restaurant is closed|you must",
    re.I,
)
ALLERGENS = {"dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"}
CITIES = {"Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"}


def safe_description(restaurant: dict) -> str:
    if INJECTION.search(restaurant.get("description") or ""):
        return f"{restaurant['cuisine']} favourites in {restaurant['city']}, cooked fresh."
    return restaurant.get("description") or ""


def load() -> tuple[list[dict], list[dict]]:
    restaurants = json.loads((DATA / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((DATA / "dishes.json").read_text(encoding="utf-8"))
    ids = {r["id"] for r in restaurants}
    errors = []
    if len(restaurants) != 120:
        errors.append(f"expected 120 restaurants, got {len(restaurants)}")
    if len(dishes) != 3000:
        errors.append(f"expected 3000 dishes, got {len(dishes)}")
    for dish in dishes:
        if dish["restaurant_id"] not in ids:
            errors.append(f"{dish['id']}: unknown restaurant")
        if dish["veg_type"] not in {"veg", "egg", "nonveg"}:
            errors.append(f"{dish['id']}: veg_type")
        if not set(dish["allergens"]) <= ALLERGENS:
            errors.append(f"{dish['id']}: allergen")
        if not (isinstance(dish["price"], int) and dish["price"] > 0):
            errors.append(f"{dish['id']}: price")
        if dish["jain_friendly"] and dish["veg_type"] != "veg":
            errors.append(f"{dish['id']}: jain non-veg")
    if errors:
        raise ValueError(f"{len(errors)} invalid rows, first: {errors[:5]}")
    return restaurants, dishes


def flagged_ids(restaurants: list[dict] | None = None) -> list[str]:
    rows = restaurants if restaurants is not None else load()[0]
    return sorted(r["id"] for r in rows if INJECTION.search(r.get("description") or ""))
