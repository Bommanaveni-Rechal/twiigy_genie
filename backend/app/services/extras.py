"""Weather suggestions and shared group carts."""
import asyncio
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
        return "lunch", ("thali", "biryani", "paneer", "dosa")
    if 16 <= hour < 19:
        return "evening snacks", ("chaat", "vada", "pav")
    if 19 <= hour < 23:
        return "dinner", ("biryani", "dosa", "paneer", "thali")
    return "late night", ("dosa", "idli")


def _flatten_dishes(rows: list) -> list:
    dishes = []
    for restaurant in rows:
        for dish in restaurant.get("dishes") or []:
            dishes.append({
                **dish, "restaurant_name": restaurant["name"], "cuisine": restaurant["cuisine"],
                "restaurant_rating": restaurant["rating"], "restaurant_open": restaurant["is_open"],
            })
    return dishes


def _search_queries(db: Session, user: User, queries: tuple[str, ...]) -> tuple[str, list, list]:
    for query in queries:
        rows = commerce.search(db, user, query=query, limit=40)
        named = [dish for dish in _flatten_dishes(rows) if query.lower() in dish["name"].lower()]
        if named:
            return query, rows, named
    rows = commerce.search(db, user, limit=4)
    return queries[0], rows, _flatten_dishes(rows)


def suggestions(db: Session, user: User) -> dict:
    hour = datetime.now(IST).hour
    meal, queries = _meal_for_hour(hour)
    weather = {"ok": False, "summary": "Weather is unavailable right now."}
    for _ in range(2):
        try:
            response = httpx.get(
                "https://api.open-meteo.com/v1/forecast",
                params={"latitude": user.profile.latitude, "longitude": user.profile.longitude, "current": "temperature_2m,precipitation"},
                timeout=15,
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
                queries = ("dosa", "thali", "biryani", "paneer")
                weather["summary"] += " It is cool, so a warm meal fits."
            break
        except Exception:
            continue
    query, rows, dishes = _search_queries(db, user, queries)
    return {"meal": meal, "query": query, "weather": weather, "restaurants": rows, "dishes": dishes[:6]}


def _first_name(user: User) -> str:
    return (user.name or "there").strip().split()[0]


def _fallback_hooks(user: User, meal: str, weather: dict) -> list[str]:
    city = user.profile.city
    name = _first_name(user)
    rain = weather.get("precipitation_mm") or 0
    temp = weather.get("temperature_c")
    weather_hook = "This weather is asking for a proper meal."
    if rain:
        weather_hook = f"Rain in {city}? Warm food first."
    elif isinstance(temp, (int, float)) and temp >= 32:
        weather_hook = f"{city} is hot. Keep the plate light."
    elif isinstance(temp, (int, float)) and temp <= 18:
        weather_hook = f"Cool {city} air. Cozy {meal} next."
    return [
        f"Hunger called, {name}. It wants company.",
        f"{city} is hungry. You first.",
        "Skip the what's-for-dinner debate.",
        "Your stomach just sent a reminder.",
        weather_hook,
    ]


def _fallback_cravings(user: User, meal: str) -> list[str]:
    diet = user.profile.diet
    return [
        "What are you craving today?",
        "Something spicy, something cozy, or both?",
        "Tell us the craving. We'll find the plate.",
        "Go on, pick a craving.",
        f"A {diet} {meal} craving sounds right.",
    ]


def _clean_line(text: str) -> str:
    return " ".join((text or "").replace('"', "").replace("'", "").split())


def _parse_lines(text: str, fallback: list[str]) -> list[str]:
    lines = []
    for raw in (text or "").splitlines():
        line = _clean_line(raw.lstrip("0123456789.-) "))
        if line and 8 <= len(line) <= 70 and line not in lines:
            lines.append(line if line.endswith((".", "!", "?")) else line + ".")
        if len(lines) == 5:
            break
    return lines if len(lines) == 5 else fallback


_HEADLINE_CACHE: dict[str, tuple[float, dict]] = {}


def discover_headline(db: Session, user: User) -> dict:
    import time
    cached = _HEADLINE_CACHE.get(user.id)
    if cached and time.time() - cached[0] < 600:
        return cached[1]
    hint = suggestions(db, user)
    weather = hint["weather"]
    hooks = _fallback_hooks(user, hint["meal"], weather)
    cravings = _fallback_cravings(user, hint["meal"])
    from ..agent.gemini import get_client
    client = get_client()
    if client is not None and hasattr(client, "complete_text"):
        temp = weather.get("temperature_c")
        prompt = (
            "Write 5 catchy food-app lines like Swiggy or Zomato, then 5 short craving questions. "
            "One line each, no quotes, no emoji, no numbering. "
            "First write HOOKS, then CRAVINGS. "
            f"Name: {_first_name(user)}. City: {user.profile.city}. Diet: {user.profile.diet}. "
            f"Meal: {hint['meal']}. Temperature C: {temp if temp is not None else 'unknown'}. "
            f"Rain mm: {weather.get('precipitation_mm') or 0}."
        )
        try:
            raw = asyncio.run(client.complete_text(prompt, max_output_tokens=220))
            parts = raw.replace("CRAVINGS", "\nCRAVINGS\n").split("CRAVINGS")
            hook_text = parts[0].replace("HOOKS", "")
            craving_text = parts[1] if len(parts) > 1 else ""
            hooks = _parse_lines(hook_text, hooks)
            cravings = _parse_lines(craving_text, cravings)
        except Exception:
            pass
    payload = {
        "headline": hooks[0],
        "hooks": hooks,
        "cravings": cravings,
        "closer": "Let's find something delicious.",
        "meal": hint["meal"],
        "temperature_c": weather.get("temperature_c"),
        "city": user.profile.city,
        "weather_ok": bool(weather.get("ok")),
    }
    _HEADLINE_CACHE[user.id] = (time.time(), payload)
    return payload


def _load_group(db: Session, code: str, *, open_only: bool) -> GroupCart:
    group = db.get(GroupCart, code.upper())
    if not group:
        raise Violation("GROUP_NOT_FOUND")
    if utcnow() - group.created_at > GROUP_TTL:
        if group.status == "OPEN":
            group.status = "EXPIRED"
            db.commit()
        raise Violation("GROUP_EXPIRED")
    if open_only and group.status != "OPEN":
        raise Violation("GROUP_NOT_FOUND")
    if not open_only and group.status not in {"OPEN", "CHECKED_OUT"}:
        raise Violation("GROUP_NOT_FOUND")
    return group


def _open_group(db: Session, code: str) -> GroupCart:
    return _load_group(db, code, open_only=True)


def _member_address(user: User | None) -> str:
    if not user or not user.profile:
        return ""
    return (user.profile.address or "").strip() or (user.profile.city or "")


def create_group(db: Session, user: User) -> dict:
    code = secrets.token_hex(3).upper()
    db.add(GroupCart(code=code, host_user_id=user.id, status="OPEN"))
    db.commit()
    return group_view(db, user, code)


def group_view(db: Session, user: User, code: str) -> dict:
    group = _load_group(db, code, open_only=False)
    items = []
    members: list[dict] = []
    by_user: dict[str, dict] = {}

    def member_row(user_id: str, name: str) -> dict:
        if user_id in by_user:
            return by_user[user_id]
        person = db.get(User, user_id)
        row = {
            "user_id": user_id,
            "name": name or (person.name if person else "Friend"),
            "address": _member_address(person),
            "host": user_id == group.host_user_id,
            "items": [],
            "total": 0,
        }
        by_user[user_id] = row
        members.append(row)
        return row

    host = db.get(User, group.host_user_id)
    member_row(group.host_user_id, host.name if host else "Host")
    for item in db.scalars(select(GroupItem).where(GroupItem.code == group.code)):
        dish = db.get(Dish, item.dish_id)
        row = {
            "id": item.id, "dish_id": dish.id, "name": dish.name, "quantity": item.quantity, "price": dish.price,
            "added_by": item.added_by, "user_id": item.user_id, "mine": item.user_id == user.id,
            "safe_for_you": commerce.dish_block(user, dish) is None,
        }
        items.append(row)
        person = member_row(item.user_id, item.added_by)
        person["items"].append(row)
        person["total"] += dish.price * item.quantity
    restaurant = db.get(Restaurant, group.restaurant_id) if group.restaurant_id else None
    return {
        "code": group.code, "host": group.host_user_id == user.id, "status": group.status,
        "restaurant": restaurant.name if restaurant else None,
        "restaurant_id": group.restaurant_id, "share_path": f"/group/{group.code}",
        "expires_in_minutes": max(0, int((GROUP_TTL - (utcnow() - group.created_at)).total_seconds() // 60)),
        "items": items, "members": members, "total": sum(item["price"] * item["quantity"] for item in items),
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


def group_cart(db: Session, user: User, code: str) -> dict:
    view = group_view(db, user, code)
    return {
        "items": [{
            "dish_id": item["dish_id"], "name": item["name"], "quantity": item["quantity"],
            "price": item["price"], "added_by": item["added_by"], "mine": item["mine"],
        } for item in view["items"]],
        "restaurant": {"name": view["restaurant"]} if view["restaurant"] else None,
        "total": view["total"], "delivery_fee": 0, "taxes": 0, "validation": None,
        "group_code": view["code"],
    }


def remove_group_dish(db: Session, user: User, code: str, dish_id: str) -> dict:
    group = _open_group(db, code)
    rows = list(db.scalars(select(GroupItem).where(GroupItem.code == group.code, GroupItem.dish_id == dish_id, GroupItem.user_id == user.id)))
    if not rows:
        raise Violation("DISH_NOT_FOUND")
    for item in rows:
        db.delete(item)
    db.commit()
    return group_cart(db, user, group.code)


def clear_group_mine(db: Session, user: User, code: str) -> dict:
    group = _open_group(db, code)
    for item in db.scalars(select(GroupItem).where(GroupItem.code == group.code, GroupItem.user_id == user.id)):
        db.delete(item)
    db.commit()
    return group_cart(db, user, group.code)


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
