from app.agent.declarations import DECLARATIONS, TOOL_NAMES
from app.agent.tools import execute
from app.db import SessionLocal
from app.models import User
from tests.test_api import find, safe


def test_declarations_cover_required_tools():
    required = {
        "get_user_profile", "get_user_preferences", "get_delivery_addresses",
        "search_restaurants", "get_restaurant_details", "check_restaurant_availability",
        "search_menu_items", "get_restaurant_menu", "get_menu_item_details",
        "get_cart", "add_to_cart", "update_cart_item", "remove_from_cart", "clear_cart",
        "calculate_order_total", "estimate_delivery_time", "prepare_order", "confirm_order",
    }
    assert required <= TOOL_NAMES
    assert all(item["parameters_json_schema"]["type"] == "object" for item in DECLARATIONS)


def test_tool_executor_enforces_profile_and_confirmation(client, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 300)
    user_id = client.get("/api/me", headers=headers).json()["id"]
    peanut = find(veg=lambda d: d["veg_type"] == "veg", nut=lambda d: "peanut" in d["allergens"])
    chicken = find(veg=lambda d: d["veg_type"] == "nonveg")
    dish = safe()
    with SessionLocal() as db:
        user = db.get(User, user_id)
        assert execute(db, user, "add_to_cart", {"dish_id": peanut["id"], "quantity": 1}, pending=None, approved=False, approve_over_2000=False)["error"] == "ALLERGEN"
        assert execute(db, user, "add_to_cart", {"dish_id": chicken["id"], "quantity": 1}, pending=None, approved=False, approve_over_2000=False)["error"] == "DIET"
        added = execute(db, user, "add_to_cart", {"dish_id": dish["id"], "quantity": 1}, pending=None, approved=False, approve_over_2000=False)
        assert added["ok"] and added["cart"]["items"]
        preview = execute(db, user, "prepare_order", {}, pending=None, approved=False, approve_over_2000=False)
        assert preview["ok"] and preview["preview"]["confirmation_id"]
        blocked = execute(db, user, "confirm_order", {}, pending=preview["preview"]["confirmation_id"], approved=False, approve_over_2000=False)
        assert blocked["error"] == "CONFIRMATION_REQUIRED"
        placed = execute(db, user, "confirm_order", {"confirmation_id": preview["preview"]["confirmation_id"]}, pending=preview["preview"]["confirmation_id"], approved=True, approve_over_2000=False)
        assert placed["ok"] and placed["order"]["status"] == "PLACED"
        replay = execute(db, user, "confirm_order", {}, pending=preview["preview"]["confirmation_id"], approved=True, approve_over_2000=False)
        assert replay["error"] == "CONFIRMATION_USED"


def test_search_menu_respects_budget_and_diet(client, make_user):
    headers = make_user("veg", ["peanut"], "Bengaluru", 300)
    user_id = client.get("/api/me", headers=headers).json()["id"]
    with SessionLocal() as db:
        user = db.get(User, user_id)
        result = execute(db, user, "search_menu_items", {"query": "dosa", "budget": 300, "spice_min": 3}, pending=None, approved=False, approve_over_2000=False)
        assert result["ok"] and result["items"]
        for item in result["items"]:
            assert item["veg_type"] == "veg"
            assert "peanut" not in item["allergens"]
            assert item["price"] <= 300
            assert item["id"].startswith("D")
