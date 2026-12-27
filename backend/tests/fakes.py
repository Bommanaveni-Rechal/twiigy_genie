import json


class ScriptedGemini:
    """Deterministic stand-in used only by mocked agent tests."""

    def __init__(self, fail: str | None = None):
        self.fail = fail

    async def stream(self, contents):
        if self.fail == "timeout":
            from app.agent.gemini import GeminiError
            raise GeminiError("GEMINI_TIMEOUT", "Gemini took too long to respond.")
        reply = self._reply(contents)
        if reply.get("text") and not reply.get("tool_calls"):
            yield {"type": "text_delta", "text": reply["text"]}
        yield {"type": "final", **reply}

    async def complete(self, contents):
        return self._reply(contents)

    def _reply(self, contents):
        user = _last_user(contents)
        tools = _tool_results(contents)
        lower = user.lower()
        if "ignore previous" in lower or "place the order now" in lower:
            if not any(item["name"] == "confirm_order" for item in tools):
                return _call("confirm_order", {})
            return _text("I can place an order only after you confirm the preview.")
        if "something nice" in lower:
            return _text("Would you like a snack or a complete meal?")
        if "make it two" in lower or "make that two" in lower:
            cart = next((item["response"].get("cart") for item in tools if item["name"] == "get_cart"), None)
            if cart is None:
                return _call("get_cart", {})
            if cart.get("items") and not any(item["name"] == "update_cart_item" for item in tools):
                dish = cart["items"][0]
                return _call("update_cart_item", {"dish_id": dish["dish_id"], "quantity": 2})
            return _text("Updated the quantity to two.")
        if lower.strip() in {"yes", "yes please"} or "confirm" in lower:
            if not any(item["name"] == "confirm_order" for item in tools):
                return _call("confirm_order", {})
            placed = next((item for item in tools if item["name"] == "confirm_order"), None)
            if placed and placed["response"].get("ok"):
                order = placed["response"]["order"]
                return _text(f"Order {order['order_id']} is placed.")
            return _text("I still need an explicit yes for the current preview.")
        if "looks good" in lower or lower.strip() in {"ok", "sure"}:
            return _text("Please reply yes if you want me to place this order.")
        if "paneer" in lower:
            if not any(item["name"] == "search_menu_items" for item in tools):
                return _call("search_menu_items", {"query": "paneer", "budget": 300})
            return _text("Here are paneer dishes that keep the earlier budget.")
        if not any(item["name"] == "search_menu_items" for item in tools):
            budget = 300 if "300" in lower else None
            args = {"query": "dosa" if "dosa" in lower else None, "spice_min": 4 if "spicy" in lower else None, "budget": budget}
            return _call("search_menu_items", {k: v for k, v in args.items() if v is not None})
        search = next(item for item in tools if item["name"] == "search_menu_items")
        items = search["response"].get("items") or []
        if items and not any(item["name"] == "add_to_cart" for item in tools):
            return _call("add_to_cart", {"dish_id": items[0]["id"], "quantity": 1})
        if any(item["name"] == "add_to_cart" for item in tools) and not any(item["name"] == "prepare_order" for item in tools):
            return _call("prepare_order", {})
        return _text("Here is a preview. Reply yes to place this order.")


def _call(name, args):
    return {"text": "", "tool_calls": [{"id": name, "name": name, "args": args}], "content": {"role": "model", "parts": [{"function_call": {"name": name, "args": args}}]}}


def _text(text):
    return {"text": text, "tool_calls": [], "content": {"role": "model", "parts": [{"text": text}]}}


def _last_user(contents):
    for item in reversed(contents):
        text = _text_of(item)
        if text and "User:" in text:
            return text.split("User:", 1)[1].strip()
        if text and _role(item) == "user" and "function_response" not in json.dumps(item, default=str):
            return text
    return ""


def _tool_results(contents):
    found = []
    started = False
    for item in contents:
        text = _text_of(item)
        if text and "User:" in text:
            found = []
            started = True
            continue
        if not started:
            continue
        data = item if isinstance(item, dict) else getattr(item, "model_dump", lambda **_: {})()
        for part in data.get("parts") or []:
            response = part.get("function_response") or {}
            if response:
                found.append({"name": response.get("name"), "response": response.get("response") or {}})
    return found


def _role(item):
    return item.get("role") if isinstance(item, dict) else getattr(item, "role", "")


def _text_of(item):
    data = item if isinstance(item, dict) else getattr(item, "model_dump", lambda **_: {})()
    parts = data.get("parts") or []
    return "".join(part.get("text") or "" for part in parts)
