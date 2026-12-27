"""Weather suggestions and shared group carts."""
import secrets
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import utcnow
from ..guardrails.rules import Violation
from ..models import Dish, GroupCart, GroupItem, Restaurant, User
from . import commerce

GROUP_TTL = timedelta(hours=2)
IST = timezone(timedelta(hours=5, minutes=30))


def _meal_for_hour(hour: int) -> tuple[str, tuple[str, ...]]:
    if 5 <= hour < 11:
        return "breakfast", ("idli", "dosa", "upma")
    if 11 <= hour < 16:
        return "lunch", ("thali", "biryani")
    if 16 <= hour < 19:
        return "evening snacks", ("chaat", "vada", "pav")
    if 19 <= hour < 23:
        return "dinner", ("biryani", "thali")
    return "late night", ("dosa", "idli")


def _search_queries(db: Session, user: User, queries: tuple[str, ...]) -> tuple[str, list]:
    for query in queries:
        rows = commerce.search(db, user, query=query, limit=4)
        if rows:
            return query, rows
    return queries[0], commerce.search(db, user, limit=4)


def suggestions(db: Session, user: User) -> dict:
    hour = datetime.now(IST).hour
    meal, queries = _meal_for_hour(hour)
    weather = {"ok": False, "summary": "Weather is unavailable right now."}
    try:
        response = httpx.get(
            "https://api.open-meteo.com/v1/forecast",
            params={"latitude": user.profile.latitude, "longitude": user.profile.longitude, "current": "temperature_2m,precipitation"},
            timeout=8,
        )
        response.raise_for_status()
        current = response.json()["current"]
        temp = current["temperature_2m"]
        rain = current.get("precipitation") or 0
        weather = {
            "ok": True,
            "temperature_c": temp,
            "precipitation_mm": rain,
            "summary": f"It is {temp}°C in {user.profile.city}.",
        }
        if rain:
            queries = ("dosa", "idli", "thali")
            weather["summary"] += " Rain is falling, so a warm meal fits."
        elif temp >= 32:
            queries = ("salad", "lemon", "chaat")
            weather["summary"] += " It is hot, so a lighter dish fits."
        elif temp <= 18:
            queries = ("dosa", "thali", "biryani")
            weather["summary"] += " It is cool, so a warm meal fits."
    except Exception:
        pass
    query, rows = _search_queries(db, user, queries)
    dishes = []
    for restaurant in rows:
        for dish in restaurant.get("dishes") or []:
            dishes.append({
                **dish, "restaurant_name": restaurant["name"], "cuisine": restaurant["cuisine"],
                "restaurant_rating": restaurant["rating"], "restaurant_open": restaurant["is_open"],
            })
    return {"meal": meal, "query": query, "weather": weather, "restaurants": rows, "dishes": dishes[:6]}


def _open_group(db: Session, code: str) -> GroupCart:
    group = db.get(GroupCart, code.upper())
    if not group or group.status != "OPEN":
        raise Violation("GROUP_NOT_FOUND")
    if utcnow() - group.created_at > GROUP_TTL:
        group.status = "EXPIRED"
        db.commit()
        raise Violation("GROUP_EXPIRED")
    return group


def create_group(db: Session, user: User) -> dict:
    code = secrets.token_hex(3).upper()
    db.add(GroupCart(code=code, host_user_id=user.id, status="OPEN"))
    db.commit()
    return group_view(db, user, code)


def group_view(db: Session, user: User, code: str) -> dict:
    group = _open_group(db, code)
    items = []
    for item in db.scalars(select(GroupItem).where(GroupItem.code == group.code)):
        dish = db.get(Dish, item.dish_id)
        items.append({
            "id": item.id, "dish_id": dish.id, "name": dish.name, "quantity": item.quantity, "price": dish.price,
            "added_by": item.added_by, "mine": item.user_id == user.id,
            "safe_for_you": commerce.dish_block(user, dish) is None,
        })
    restaurant = db.get(Restaurant, group.restaurant_id) if group.restaurant_id else None
    return {
        "code": group.code, "host": group.host_user_id == user.id, "restaurant": restaurant.name if restaurant else None,
        "restaurant_id": group.restaurant_id, "share_path": f"/group/{group.code}",
        "expires_in_minutes": max(0, int((GROUP_TTL - (utcnow() - group.created_at)).total_seconds() // 60)),
        "items": items, "total": sum(item["price"] * item["quantity"] for item in items),
    }


def add_group_item(db: Session, user: User, code: str, dish_id: str, quantity: int = 1) -> dict:
    group = _open_group(db, code)
    dish = db.get(Dish, dish_id)
    if not dish:
        raise Violation("DISH_NOT_FOUND")
    blocked = commerce.dish_block(user, dish)
    if blocked:
        raise Violation(blocked)
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if not restaurant.is_open:
        raise Violation("RESTAURANT_CLOSED")
    if group.restaurant_id and group.restaurant_id != dish.restaurant_id:
        raise Violation("MULTIPLE_RESTAURANTS")
    group.restaurant_id = dish.restaurant_id
    db.add(GroupItem(code=group.code, user_id=user.id, dish_id=dish.id, quantity=max(1, min(quantity, 20)), added_by=user.name))
    db.commit()
    return group_view(db, user, group.code)


def remove_group_item(db: Session, user: User, code: str, item_id: int) -> dict:
    group = _open_group(db, code)
    item = db.get(GroupItem, item_id)
    if not item or item.code != group.code:
        raise Violation("DISH_NOT_FOUND")
    if item.user_id != user.id and group.host_user_id != user.id:
        raise Violation("GROUP_NOT_FOUND")
    db.delete(item)
    db.commit()
    return group_view(db, user, group.code)


def checkout_group(db: Session, user: User, code: str) -> dict:
    group = _open_group(db, code)
    if group.host_user_id != user.id:
        raise Violation("GROUP_NOT_FOUND")
    commerce.clear_cart(db, user)
    for item in db.scalars(select(GroupItem).where(GroupItem.code == group.code)):
        dish = db.get(Dish, item.dish_id)
        adder = db.get(User, item.user_id)
        if commerce.dish_block(user, dish) or commerce.dish_block(adder, dish):
            continue
        commerce.set_quantity(db, user, dish.id, item.quantity, add=True)
    group.status = "CHECKED_OUT"
    db.commit()
    cart = commerce.view_cart(db, user)
    return {**cart, "needs_confirmation": True, "message": "Review the cart and confirm before placing the order."}
