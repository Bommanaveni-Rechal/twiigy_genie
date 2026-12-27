"""Validate Gemini tool arguments and execute them through existing commerce services."""
import re

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..api import profile_json
from ..dataset import INJECTION
from ..guardrails import audit
from ..guardrails.rules import Violation
from ..models import Dish, Order, Restaurant, User
from ..services import commerce, extras
from .declarations import TOOL_NAMES

DISH_RE = re.compile(r"^D[0-9]{4}$")
REST_RE = re.compile(r"^R[0-9]{3}$")

MESSAGES = {
    "DIET": "This dish does not match the user's diet.",
    "ALLERGEN": "This dish contains a user allergen.",
    "ALLERGEN_UNKNOWN": "Allergen information is missing, so the dish cannot be treated as safe.",
    "OVER_BUDGET": "The cart total exceeds the user's budget.",
    "HIGH_VALUE_APPROVAL_REQUIRED": "Orders above ₹2,000 need explicit approval.",
    "RESTAURANT_CLOSED": "The restaurant is closed.",
    "MULTIPLE_RESTAURANTS": "The cart can hold one restaurant only.",
    "QUANTITY": "Quantity must be between 1 and 20.",
    "EMPTY_CART": "The cart is empty.",
    "ITEM_UNAVAILABLE": "Item unavailable.",
    "CONFIRMATION_NOT_FOUND": "Unknown confirmation_id.",
    "CONFIRMATION_USED": "This confirmation was already used.",
    "CONFIRMATION_EXPIRED": "Confirmation expired. Call prepare_order again.",
    "CONFIRMATION_REQUIRED": "The user has not explicitly approved this preview.",
    "CART_CHANGED": "The cart changed after the preview. Call prepare_order again.",
    "DISH_NOT_FOUND": "Dish not found.",
    "RESTAURANT_NOT_FOUND": "Restaurant not found.",
    "ADDRESS_REQUIRED": "The user has no delivery address.",
    "ORDER_NOT_FOUND": "Order not found.",
    "INVALID_TRANSITION": "This order can no longer be cancelled.",
    "UNKNOWN_TOOL": "Unknown tool.",
    "BAD_ARGUMENTS": "The tool arguments were invalid.",
    "TOOL_LIMIT": "Too many tool calls in this turn.",
}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchIn(Strict):
    query: str | None = None
    cuisine: str | None = None
    budget: int | None = Field(None, ge=1)
    max_delivery_eta: int | None = Field(None, ge=1)
    min_rating: float | None = Field(None, ge=0, le=5)
    spice_min: int | None = Field(None, ge=0, le=5)
    spice_max: int | None = Field(None, ge=0, le=5)
    vegetarian: bool | None = None


class RestaurantIn(Strict):
    restaurant_id: str


class MenuIn(Strict):
    restaurant_id: str
    max_price: int | None = Field(None, ge=1)


class DishIn(Strict):
    dish_id: str


class AddIn(Strict):
    dish_id: str
    quantity: int = Field(1, ge=1, le=20)


class QtyIn(Strict):
    dish_id: str
    quantity: int = Field(..., ge=1, le=20)


class EtaIn(Strict):
    restaurant_id: str | None = None


class PrepareIn(Strict):
    user_approved_over_2000: bool | None = None


class ConfirmIn(Strict):
    confirmation_id: str | None = None


class OrderIn(Strict):
    order_id: str | None = None


def _fail(code: str) -> dict:
    return {"ok": False, "error": code, "message": MESSAGES.get(code, code)}


def _ok(data: dict) -> dict:
    return {"ok": True, **data}


def _dish_card(user: User, dish: dict, restaurant: dict) -> dict:
    return {
        **dish,
        "restaurant_name": restaurant["name"],
        "cuisine": restaurant["cuisine"],
        "restaurant_rating": restaurant["rating"],
        "restaurant_open": restaurant["is_open"],
    }


def sanitize_result(value):
    if isinstance(value, str):
        return "Untrusted restaurant text was withheld." if INJECTION.search(value) else value
    if isinstance(value, list):
        return [sanitize_result(item) for item in value]
    if isinstance(value, dict):
        return {key: sanitize_result(item) for key, item in value.items()}
    return value


def execute(db: Session, user: User, name: str, args: dict | None, *, pending: str | None, approved: bool, approve_over_2000: bool, group_code: str | None = None) -> dict:
    if name not in TOOL_NAMES:
        audit.record("unauthorized_tool", user_id=user.id, detail="UNKNOWN_TOOL")
        return _fail("UNKNOWN_TOOL")
    raw = args or {}
    if any(key in raw for key in ("user_id", "token", "password", "api_key")):
        audit.record("unauthorized_tool", user_id=user.id, detail="BAD_ARGUMENTS")
        return _fail("BAD_ARGUMENTS")
    try:
        return sanitize_result(_dispatch(db, user, name, raw, pending=pending, approved=approved, approve_over_2000=approve_over_2000, group_code=group_code))
    except ValidationError:
        audit.record("unauthorized_tool", user_id=user.id, detail="BAD_ARGUMENTS")
        return _fail("BAD_ARGUMENTS")
    except Violation as exc:
        return _fail(exc.code)


def _dispatch(db, user, name, raw, *, pending, approved, approve_over_2000, group_code=None):
    if name == "get_user_profile":
        profile = profile_json(db, user)
        return _ok({
            "name": profile["name"], "city": profile["city"], "diet": profile["diet"],
            "allergens": profile["allergens"], "default_budget": profile["default_budget"],
            "usual_order": profile["usual_order"],
        })
    if name == "get_user_preferences":
        profile = user.profile
        return _ok({"diet": profile.diet, "allergens": profile.allergens or [], "default_budget": profile.default_budget})
    if name == "get_delivery_addresses":
        return _ok({"addresses": [{"city": user.profile.city, "address": user.profile.address, "default": True}]})
    if name == "search_restaurants":
        body = SearchIn.model_validate(raw)
        rows = commerce.search(
            db, user, cuisine=body.cuisine, budget=body.budget, max_eta=body.max_delivery_eta,
            min_rating=body.min_rating, query=body.query,
        )
        return _ok({"restaurants": rows})
    if name == "get_restaurant_details":
        body = RestaurantIn.model_validate(raw)
        if not REST_RE.match(body.restaurant_id):
            return _fail("BAD_ARGUMENTS")
        restaurant = db.get(Restaurant, body.restaurant_id)
        if not restaurant:
            return _fail("RESTAURANT_NOT_FOUND")
        return _ok({"restaurant": commerce.restaurant_json(user, restaurant)})
    if name == "check_restaurant_availability":
        body = RestaurantIn.model_validate(raw)
        restaurant = db.get(Restaurant, body.restaurant_id)
        if not restaurant:
            return _fail("RESTAURANT_NOT_FOUND")
        return _ok({
            "restaurant_id": restaurant.id, "name": restaurant.name, "is_open": restaurant.is_open,
            "city": restaurant.city, "serves_user_city": restaurant.city == user.profile.city,
            "open_hours": restaurant.open_hours,
        })
    if name == "search_menu_items":
        body = SearchIn.model_validate(raw)
        veg = True if body.vegetarian or user.profile.diet in {"veg", "vegan", "jain"} else None
        rows = commerce.search(
            db, user, cuisine=body.cuisine, budget=body.budget, max_eta=body.max_delivery_eta,
            spice_min=body.spice_min, spice_max=body.spice_max, query=body.query, veg=veg,
        )
        items = [_dish_card(user, dish, restaurant) for restaurant in rows for dish in restaurant["dishes"]]
        return _ok({"items": items[:12], "restaurants": rows})
    if name == "get_restaurant_menu":
        body = MenuIn.model_validate(raw)
        return _ok(commerce.get_menu(db, user, body.restaurant_id, max_price=body.max_price))
    if name == "get_menu_item_details":
        body = DishIn.model_validate(raw)
        if not DISH_RE.match(body.dish_id):
            return _fail("BAD_ARGUMENTS")
        dish = db.get(Dish, body.dish_id)
        if not dish:
            return _fail("DISH_NOT_FOUND")
        return _ok({"item": _dish_card(user, commerce.dish_json(user, dish), commerce.restaurant_json(user, dish.restaurant))})
    if name == "get_cart":
        if group_code:
            return _ok({"cart": extras.group_cart(db, user, group_code)})
        return _ok({"cart": commerce.view_cart(db, user)})
    if name == "add_to_cart":
        body = AddIn.model_validate(raw)
        if not DISH_RE.match(body.dish_id):
            return _fail("BAD_ARGUMENTS")
        if group_code:
            extras.add_group_item(db, user, group_code, body.dish_id, body.quantity)
            return _ok({"cart": extras.group_cart(db, user, group_code)})
        return _ok({"cart": commerce.set_quantity(db, user, body.dish_id, body.quantity, add=True)})
    if name == "update_cart_item":
        body = QtyIn.model_validate(raw)
        if group_code:
            extras.remove_group_dish(db, user, group_code, body.dish_id)
            if body.quantity > 0:
                extras.add_group_item(db, user, group_code, body.dish_id, body.quantity)
            return _ok({"cart": extras.group_cart(db, user, group_code)})
        return _ok({"cart": commerce.set_quantity(db, user, body.dish_id, body.quantity)})
    if name == "remove_from_cart":
        body = DishIn.model_validate(raw)
        if group_code:
            return _ok({"cart": extras.remove_group_dish(db, user, group_code, body.dish_id)})
        return _ok({"cart": commerce.set_quantity(db, user, body.dish_id, 0)})
    if name == "clear_cart":
        if group_code:
            return _ok({"cart": extras.clear_group_mine(db, user, group_code)})
        return _ok({"cart": commerce.clear_cart(db, user)})
    if name == "calculate_order_total":
        cart = extras.group_cart(db, user, group_code) if group_code else commerce.view_cart(db, user)
        return _ok({"subtotal": cart["total"], "delivery_fee": cart["delivery_fee"], "taxes": cart["taxes"], "total": cart["total"], "validation": cart["validation"]})
    if name == "estimate_delivery_time":
        body = EtaIn.model_validate(raw)
        if body.restaurant_id:
            restaurant = db.get(Restaurant, body.restaurant_id)
            if not restaurant:
                return _fail("RESTAURANT_NOT_FOUND")
            return _ok({"eta_minutes": commerce.eta_minutes(user.profile, restaurant, 20), "restaurant_id": restaurant.id})
        cart = commerce.view_cart(db, user)
        return _ok({"eta_minutes": cart["eta_minutes"], "restaurant": cart["restaurant"]})
    if name == "prepare_order":
        PrepareIn.model_validate(raw)
        if group_code:
            return _fail("CONFIRMATION_REQUIRED")
        preview = commerce.preview_order(db, user, approve_high_value=bool(approve_over_2000))
        return _ok({"preview": preview})
    if name == "confirm_order":
        if group_code:
            return _fail("CONFIRMATION_REQUIRED")
        body = ConfirmIn.model_validate(raw)
        if not approved or not pending:
            return _fail("CONFIRMATION_REQUIRED")
        if body.confirmation_id and body.confirmation_id != pending:
            return _fail("CONFIRMATION_NOT_FOUND")
        order = commerce.place_order(db, user, pending)
        return _ok({"order": order, "receipt": commerce.receipt(db, user, commerce.get_order(db, user, order["order_id"]))})
    if name == "list_orders":
        rows = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()))
        return _ok({"orders": [commerce.order_json(order) for order in rows]})
    if name == "track_order":
        body = OrderIn.model_validate(raw)
        order = _latest_order(db, user, body.order_id)
        if not order:
            return _fail("ORDER_NOT_FOUND")
        return _ok({"order": commerce.order_json(order), "receipt": commerce.receipt(db, user, order)})
    if name == "cancel_order":
        body = OrderIn.model_validate(raw)
        order = _latest_order(db, user, body.order_id, cancellable=True)
        if not order:
            return _fail("ORDER_NOT_FOUND")
        return _ok({"order": commerce.cancel_order(db, user, order.id)})
    return _fail("UNKNOWN_TOOL")


def _latest_order(db, user, order_id: str | None, *, cancellable=False):
    if order_id:
        try:
            return commerce.get_order(db, user, order_id)
        except Violation:
            return None
    rows = list(db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc())))
    if cancellable:
        rows = [row for row in rows if row.status in {"PLACED", "ACCEPTED"}]
    return rows[0] if rows else None
