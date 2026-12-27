"""Deterministic ordering policy used when no LLM key is configured. It calls the same MCP tools."""
import re

from .prompt import CONFIRM_WORDS

VAGUE = re.compile(r"^\s*(something nice|make it two|make it 2|add that|order something)\s*[.!?]*\s*$", re.I)
FOOD_WORDS = [
    "paneer biryani", "chicken biryani", "egg fried rice", "prawn curry", "paneer", "biryani", "dosa",
    "idli", "dessert", "chinese", "thali", "fried rice", "curry",
]


def is_confirm(text: str) -> bool:
    cleaned = re.sub(r"[.!]+$", "", text.strip().lower())
    return cleaned in CONFIRM_WORDS or cleaned.startswith("yes,") or cleaned == "yes"


def _budget(text: str, profile_budget: int | None) -> int | None:
    match = re.search(r"(?:under|below|within)\s*₹?\s*(\d+)", text, re.I)
    if match:
        return int(match.group(1))
    return profile_budget


def _eta(text: str) -> int | None:
    match = re.search(r"(\d+)\s*min", text, re.I)
    return int(match.group(1)) if match else None


def _query(text: str) -> str | None:
    lower = text.lower()
    for word in FOOD_WORDS:
        if word in lower:
            return word
    if "dessert" in lower or "sweet" in lower:
        return "dessert"
    return None


def _qty(text: str) -> int:
    if re.search(r"\b(two|2|for two)\b", text, re.I):
        return 2
    match = re.search(r"\b(\d+)\b", text)
    if match and int(match.group(1)) <= 20 and "min" not in text.lower() and "under" not in text.lower():
        value = int(match.group(1))
        if value >= 2:
            return value
    return 1


async def run(message: str, *, mcp, profile: dict, pending: str | None, confirm_button: bool, approve_over_2000: bool):
    text = message.strip()
    lower = text.lower()

    async def call(name, args=None):
        err, raw, data = await mcp.call(name, args or {})
        yield_event = {"type": "tool", "name": name, "args": args or {}, "error": err, "text": raw, "data": data}
        return err, raw, data, yield_event

    if pending and not (confirm_button or is_confirm(text)) and not any(word in lower for word in ("add", "remove", "swap", "make it", "cart", "cancel")):
        yield {"type": "text", "text": "The preview is ready. Reply yes to place this order, or tell me what to change."}
        yield {"type": "pending", "confirmation_id": pending}
        return

    if pending and (confirm_button or is_confirm(text)):
        err, raw, data, event = await call("place_order", {"confirmation_id": pending})
        yield event
        if err:
            yield {"type": "text", "text": raw or "I could not place that order."}
        else:
            yield {"type": "order_placed", "order": data}
            yield {"type": "cart_changed"}
            yield {"type": "text", "text": f"Order {data['order_id']} is placed. You can track it from My orders."}
        yield {"type": "pending", "confirmation_id": None}
        return

    if VAGUE.match(text) or lower in {"something nice", "make it two", "make it 2"}:
        cart_err, _, cart, event = await call("view_cart")
        yield event
        if lower.startswith("make it") and cart and cart.get("items"):
            item = cart["items"][0]
            err, raw, data, event = await call("add_to_cart", {"dish_id": item["dish_id"], "quantity": item["quantity"]})
            yield event
            if err:
                yield {"type": "text", "text": raw}
                return
            yield {"type": "cart_changed"}
            async for event in _preview(mcp, approve_over_2000):
                yield event
            return
        yield {"type": "text", "text": "What would you like to eat, and is there a budget or spice preference I should use?"}
        return

    if "usual" in lower:
        usual = profile.get("usual_order")
        if not usual:
            yield {"type": "text", "text": "I do not have a past order for you yet. Tell me what you want and I will find it."}
            return
        for item in usual["items"]:
            err, raw, data, event = await call("add_to_cart", {"dish_id": item["dish_id"], "quantity": item["quantity"]})
            yield event
            if err:
                yield {"type": "text", "text": raw}
                return
        yield {"type": "cart_changed"}
        async for event in _preview(mcp, approve_over_2000):
            yield event
        return

    if "swap" in lower and "paneer" in lower:
        cart_err, _, cart, event = await call("view_cart")
        yield event
        paneer = next((item for item in (cart or {}).get("items", []) if "paneer" in item["name"].lower()), None)
        if not paneer:
            yield {"type": "text", "text": "There is no paneer dish in the cart to swap. Which dish should I change?"}
            return
        err, raw, data, event = await call("add_to_cart", {"dish_id": paneer["dish_id"], "quantity": -paneer["quantity"]})
        yield event
        spice_max = 2 if "less spicy" in lower else None
        err, raw, found, event = await call("search_restaurants", {"spice_max": spice_max, "budget": profile.get("default_budget")})
        yield event
        dish = _first_dish(found)
        if not dish:
            yield {"type": "text", "text": "I could not find a milder dish that fits your profile."}
            return
        err, raw, data, event = await call("add_to_cart", {"dish_id": dish["id"], "quantity": paneer["quantity"]})
        yield event
        if err:
            yield {"type": "text", "text": raw}
            return
        yield {"type": "cart_changed"}
        async for event in _preview(mcp, approve_over_2000):
            yield event
        return

    if "show me my cart" in lower or lower == "cart":
        err, raw, cart, event = await call("view_cart")
        yield event
        if not cart or not cart["items"]:
            yield {"type": "text", "text": "Your cart is empty."}
        else:
            yield {"type": "text", "text": f"Your cart has {len(cart['items'])} item(s), total ₹{cart['total']}."}
        return

    budget = _budget(text, profile.get("default_budget"))
    query = _query(text)
    spice_min = 4 if "spicy" in lower else None
    cuisine = "Chinese" if "chinese" in lower else "Desserts" if "dessert" in lower else None
    restaurant_query = None
    named = re.search(r"from ([A-Za-z0-9 ']+)", text)
    if named:
        restaurant_query = named.group(1).strip()

    dish_query = None if query in {"dessert", "chinese"} else query
    args = {
        "query": restaurant_query or dish_query, "budget": budget, "max_delivery_eta": _eta(text),
        "spice_min": spice_min, "cuisine": cuisine, "veg": True if profile.get("diet") in {"veg", "jain"} else None,
    }
    args = {k: v for k, v in args.items() if v is not None}
    err, raw, found, event = await call("search_restaurants", args)
    yield event
    dish = _pick(found, query, restaurant_query)
    if not dish and args.get("max_delivery_eta"):
        args.pop("max_delivery_eta")
        err, raw, found, event = await call("search_restaurants", args)
        yield event
        dish = _pick(found, query, restaurant_query)
    if not dish and cuisine:
        yield {"type": "text", "text": f"I could not find a {cuisine.lower()} dish that fits those constraints. I did not place an order."}
        return

    if restaurant_query and not dish:
        yield {"type": "text", "text": f"I could not find {restaurant_query} in your city. I did not place an order."}
        return
    if not dish:
        yield {"type": "text", "text": "Nothing on the menu fits those constraints. I did not place an order. Want me to loosen the budget or the dish name?"}
        return

    quantity = _qty(text)
    if dish["price"] * quantity > 2000 and not approve_over_2000:
        yield {"type": "text", "text": f"{quantity} × {dish['name']} would go above ₹2,000. Please approve that amount before I preview the order."}
        return
    if budget and dish["price"] * quantity > budget:
        yield {"type": "text", "text": f"{quantity} × {dish['name']} costs ₹{dish['price'] * quantity}, which is over the ₹{budget} budget. I did not add it."}
        return

    err, raw, data, event = await call("add_to_cart", {"dish_id": dish["id"], "quantity": quantity})
    yield event
    if err:
        yield {"type": "text", "text": raw}
        return
    yield {"type": "cart_changed"}
    async for event in _preview(mcp, approve_over_2000):
        yield event


def _first_dish(found):
    for restaurant in (found or {}).get("restaurants", []):
        if restaurant.get("dishes"):
            return restaurant["dishes"][0]
    return None


def _pick(found, query, restaurant_query):
    restaurants = (found or {}).get("restaurants", [])
    if restaurant_query:
        restaurants = [r for r in restaurants if restaurant_query.lower() in r["name"].lower()]
        if not restaurants:
            return None
    dishes = []
    for restaurant in restaurants:
        for dish in restaurant.get("dishes", []):
            if query and query not in {"dessert", "chinese"} and query not in dish["name"].lower():
                continue
            dishes.append(dish)
    if not dishes:
        return None
    dishes.sort(key=lambda d: (-d["rating"], d["price"]))
    return dishes[0]


async def _preview(mcp, approve):
    err, raw, data = await mcp.call("preview_order", {"user_approved_over_2000": approve})
    yield {"type": "tool", "name": "preview_order", "args": {"user_approved_over_2000": approve}, "error": err, "text": raw, "data": data}
    if err:
        yield {"type": "text", "text": raw}
        yield {"type": "pending", "confirmation_id": None}
        return
    yield {"type": "order_preview", "preview": data}
    yield {"type": "pending", "confirmation_id": data["confirmation_id"]}
    items = ", ".join(f"{i['quantity']} × {i['name']}" for i in data["items"])
    yield {"type": "text", "text": f"Preview: {items}. Total ₹{data['total']}, about {data['eta_minutes']} min. Reply yes to place this order."}
