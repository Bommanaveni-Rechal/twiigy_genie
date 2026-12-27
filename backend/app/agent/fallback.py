"""Conversational ordering replies used when Gemini cannot answer this turn."""
import re
import time

from ..db import SessionLocal
from ..models import User
from .prompt import is_confirm
from .tools import execute

FILLER = {
    "i", "me", "my", "a", "an", "the", "please", "want", "wanna", "would", "like", "to",
    "can", "you", "find", "suggest", "show", "get", "give", "some", "something", "for",
    "under", "below", "within", "rupees", "rs", "in", "of", "and", "or", "with", "order",
    "add", "cart", "food", "dish", "dishes", "eat", "hungry", "hello", "hi", "hey", "genie",
    "need", "looking", "search", "any", "good", "nice", "should", "it",
}
ORDINALS = {"first": 0, "1st": 0, "one": 0, "second": 1, "2nd": 1, "two": 1, "third": 2, "3rd": 2, "three": 2}
NO_MORE = {
    "no", "nope", "nah", "that's all", "thats all", "that is all", "nothing else", "no thanks",
    "no thank you", "bas", "enough", "checkout", "check out", "preview", "place order",
    "that's it", "thats it", "done",
}
YES_MORE = {"yes", "yep", "yeah", "haan", "avunu", "yes please", "one more", "something else"}
PLACED_LINE = "Order confirmed. Thank you. Check My Orders for tracking."


def _clean(text: str) -> str:
    return re.sub(r"[.!]+$", "", text.strip().lower())


def _query(text: str) -> str | None:
    words = [word for word in re.findall(r"[A-Za-z]+", text.lower()) if word not in FILLER]
    return " ".join(words[:5]) or None


def _budget(text: str, default: int | None) -> int | None:
    match = re.search(r"(?:under|below|within)\s*₹?\s*(\d+)", text, re.I)
    if match:
        return int(match.group(1))
    return default


def _pick_index(text: str) -> int | None:
    lower = text.lower()
    for word, index in ORDINALS.items():
        if re.search(rf"\b{word}\b", lower):
            return index
    return None


def _label(name: str) -> str:
    return {
        "search_menu_items": "Searching dishes",
        "add_to_cart": "Updating the cart",
        "get_cart": "Reading the cart",
        "prepare_order": "Preparing the order preview",
        "confirm_order": "Placing the order",
        "track_order": "Tracking your order",
        "get_delivery_addresses": "Checking the delivery address",
    }.get(name, name)


def _match_recommendation(text: str, recs: list) -> dict | None:
    lower = text.lower()
    hits = [item for item in recs if (item.get("name") or "").lower() in lower or lower in (item.get("name") or "").lower()]
    if len(hits) == 1:
        return hits[0]
    index = _pick_index(text)
    if recs and index is not None and index < len(recs):
        return recs[index]
    return None


async def run(message: str, *, user_id: str, profile: dict, pending: str | None, state: dict,
              confirm_button=False, approve_over_2000=False, group_code=None):
    text = message.strip()
    lower = _clean(text)
    new_state = dict(state)
    if group_code:
        new_state["group_code"] = group_code
    new_pending = pending
    approved = bool(pending) and (confirm_button or is_confirm(text))
    group = new_state.get("group_code")
    awaiting = new_state.get("awaiting")
    address = (profile.get("address") or "").strip()

    def call(name, args=None):
        started = time.perf_counter()
        with SessionLocal() as db:
            user = db.get(User, user_id)
            result = execute(
                db, user, name, args or {},
                pending=new_pending, approved=approved, approve_over_2000=approve_over_2000,
                group_code=group,
            )
        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        failed = not result.get("ok")
        events = [
            {"type": "tool_start", "name": name, "label": _label(name), "args": args or {}},
            {
                "type": "tool_end", "name": name, "status": "failed" if failed else "completed",
                "summary": result.get("message") or _label(name), "args": args or {}, "ok": not failed,
                "error": result.get("error"), "elapsed_ms": elapsed_ms,
            },
        ]
        return result, events

    async def emit_call(name, args=None):
        result, events = call(name, args)
        for event in events:
            yield event
        yield {"type": "_result", "result": result}

    def finish(reply: str, pending_id=None):
        new_state["awaiting"] = new_state.get("awaiting")
        return [
            {"type": "text", "text": reply},
            {"type": "pending", "confirmation_id": pending_id},
            {"type": "state", "contents": state.get("contents") or [], "state": new_state, "pending": pending_id},
        ]

    async def preview_order():
        nonlocal new_pending
        if group:
            new_state["awaiting"] = None
            for event in finish("This is a group order. The host reviews the combined cart and places it from Group Order."):
                yield event
            return
        if not address:
            new_state["awaiting"] = "address"
            for event in finish("Please save your delivery address first. Then say preview, and I will read the order back to you."):
                yield event
            return
        result = None
        async for event in emit_call("prepare_order", {"user_approved_over_2000": approve_over_2000}):
            if event["type"] == "_result":
                result = event["result"]
            else:
                yield event
        if not result or not result.get("ok"):
            new_pending = None
            new_state["awaiting"] = "more"
            message_text = (result or {}).get("message") or "I could not preview that order."
            if (result or {}).get("error") == "ADDRESS_REQUIRED":
                message_text = "Please save your delivery address first. Then say preview, and I will read the order back to you."
                new_state["awaiting"] = "address"
            for event in finish(message_text):
                yield event
            return
        preview = result["preview"]
        new_pending = preview["confirmation_id"]
        new_state["awaiting"] = "confirm"
        items = ", ".join(f"{item['quantity']} × {item['name']}" for item in preview["items"])
        yield {"type": "order_preview", "preview": preview}
        reply = (
            f"Your order is {items}. Total ₹{preview['total']}, about {preview['eta_minutes']} min. "
            f"Home delivery to {preview.get('delivery_address') or address}. Say yes to confirm this order."
        )
        for event in finish(reply, new_pending):
            yield event

    async def add_dish(dish: dict):
        nonlocal new_pending
        add = None
        async for event in emit_call("add_to_cart", {"dish_id": dish["id"], "quantity": 1}):
            if event["type"] == "_result":
                add = event["result"]
            else:
                yield event
        if not add or not add.get("ok"):
            new_state["awaiting"] = "choice"
            for event in finish((add or {}).get("message") or "I could not add that dish. Which dish should I add?"):
                yield event
            return
        new_pending = None
        yield {"type": "cart_changed"}
        if group:
            new_state["awaiting"] = None
            for event in finish(f"Added {dish['name']} from {dish.get('restaurant_name', 'the restaurant')} to the group cart."):
                yield event
            return
        new_state["awaiting"] = "more"
        new_state["choice_id"] = None
        for event in finish(
            f"Added {dish['name']} from {dish.get('restaurant_name', 'the restaurant')} for ₹{dish['price']}. "
            "Do you want anything else?"
        ):
            yield event

    if re.fullmatch(r"(hi|hello|hey|namaste|namaskar)( genie)?", lower):
        name = profile.get("name") or "there"
        new_state["awaiting"] = "dish"
        for event in finish(f"Hi {name}. What would you like to order?"):
            yield event
        return

    if pending and not approved:
        new_state["awaiting"] = "confirm"
        for event in finish(
            f"The order is ready for home delivery to {address or 'your saved address'}. Say yes to confirm this order, or tell me what to change.",
            pending,
        ):
            yield event
        return

    if pending and approved:
        result = None
        async for event in emit_call("confirm_order", {"confirmation_id": pending}):
            if event["type"] == "_result":
                result = event["result"]
            else:
                yield event
        new_pending = None
        new_state["awaiting"] = None
        if not result or not result.get("ok"):
            for event in finish((result or {}).get("message") or "I could not place that order."):
                yield event
            return
        yield {"type": "order_placed", "order": result["order"], "receipt": result.get("receipt")}
        yield {"type": "cart_changed"}
        for event in finish(PLACED_LINE):
            yield event
        return

    if any(word in lower for word in ("my cart", "show cart", "view cart")) or lower in {"cart", "what's in my cart", "whats in my cart"}:
        result = None
        async for event in emit_call("get_cart"):
            if event["type"] == "_result":
                result = event["result"]
            else:
                yield event
        cart = (result or {}).get("cart") or {}
        items = cart.get("items") or []
        if not items:
            new_state["awaiting"] = "dish"
            for event in finish("Your cart is empty. What would you like to order?"):
                yield event
        else:
            names = ", ".join(f"{item['quantity']} × {item['name']}" for item in items)
            new_state["awaiting"] = "more"
            for event in finish(f"Your cart has {names}. Total ₹{cart.get('total', 0)}. Do you want anything else?"):
                yield event
        return

    if any(word in lower for word in ("track", "where is my order", "order status")):
        result = None
        async for event in emit_call("track_order"):
            if event["type"] == "_result":
                result = event["result"]
            else:
                yield event
        if not result or not result.get("ok"):
            for event in finish((result or {}).get("message") or "I could not find an order to track."):
                yield event
        else:
            order = result["order"]
            yield {"type": "order_update", "order": order, "receipt": result.get("receipt")}
            for event in finish(f"Order {order['order_id']} is {order['status']}. Check My Orders for tracking."):
                yield event
        return

    recs = list(new_state.get("recommendations") or [])
    wants_preview = any(word in lower for word in ("preview", "checkout", "check out", "place order", "place the order", "that's all", "thats all", "nothing else"))
    if awaiting == "more" and (lower in NO_MORE or wants_preview or lower in {"no", "nope"}):
        async for event in preview_order():
            yield event
        return
    if awaiting == "more" and (lower in YES_MORE or lower.startswith("yes")):
        new_state["awaiting"] = "dish"
        for event in finish("What else would you like to order?"):
            yield event
        return
    if wants_preview and not is_confirm(text):
        async for event in preview_order():
            yield event
        return

    if awaiting == "add" and (lower in YES_MORE or is_confirm(text) or lower.startswith("yes")):
        chosen = next((item for item in recs if item.get("id") == new_state.get("choice_id")), recs[0] if recs else None)
        if chosen:
            async for event in add_dish(chosen):
                yield event
            return
    if awaiting in {"choice", "add"} and (lower in {"no", "nope"} or lower.startswith("no ")):
        new_state["awaiting"] = "dish"
        for event in finish("Okay. What would you like to order instead?"):
            yield event
        return

    chosen = _match_recommendation(text, recs) if recs else None
    if chosen and (awaiting in {"choice", "add"} or any(word in lower for word in ("add", "first", "second", "third", "that", "one"))):
        async for event in add_dish(chosen):
            yield event
        return

    query = _query(text)
    if not query:
        new_state["awaiting"] = "dish"
        for event in finish("What would you like to order?"):
            yield event
        return

    budget = _budget(text, profile.get("default_budget"))
    args = {"query": query, "budget": budget}
    args = {key: value for key, value in args.items() if value is not None}
    result = None
    async for event in emit_call("search_menu_items", args):
        if event["type"] == "_result":
            result = event["result"]
        else:
            yield event
    items = (result or {}).get("items") or []
    if query:
        items = [item for item in items if query.lower() in (item.get("name") or "").lower()]
    if not items and query:
        loose = {"budget": budget} if budget else {}
        async for event in emit_call("search_menu_items", loose):
            if event["type"] == "_result":
                result = event["result"]
            else:
                yield event
        items = [item for item in ((result or {}).get("items") or []) if query.lower() in (item.get("name") or "").lower()]
    if items:
        new_state["recommendations"] = items[:12]
        yield {"type": "recommendations", "items": new_state["recommendations"]}

    wants_add = any(word in lower for word in ("add", "order", "get me", "i want", "i'll have", "ill have"))
    if items and (wants_add or awaiting == "dish") and len(items) == 1:
        async for event in add_dish(items[0]):
            yield event
        return
    if items and wants_add and _pick_index(text) is not None:
        chosen = items[_pick_index(text)] if _pick_index(text) < len(items) else items[0]
        async for event in add_dish(chosen):
            yield event
        return
    if not items:
        new_state["awaiting"] = "dish"
        for event in finish(f"I could not find a {query} dish that fits your diet, allergens, and budget. What else would you like?"):
            yield event
        return

    new_state["awaiting"] = "choice"
    for event in finish("Here are the suggested items. Which one should I add?"):
        yield event
