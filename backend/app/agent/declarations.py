"""Gemini function declarations. Execution stays in the backend tool executor."""

DISH_ID = {"type": "string", "description": "Dataset dish id such as D0001.", "pattern": "^D[0-9]{4}$"}
RESTAURANT_ID = {"type": "string", "description": "Dataset restaurant id such as R001.", "pattern": "^R[0-9]{3}$"}
QUANTITY = {"type": "integer", "description": "Item quantity from 1 to 20.", "minimum": 1, "maximum": 20}


def _fn(name: str, description: str, properties: dict | None = None, required: list[str] | None = None) -> dict:
    return {
        "name": name,
        "description": description,
        "parameters_json_schema": {
            "type": "object",
            "properties": properties or {},
            "required": required or [],
            "additionalProperties": False,
        },
    }


DECLARATIONS = [
    _fn("get_user_profile", "Return the signed-in user's name, city, diet, allergens, budget and usual order."),
    _fn("get_user_preferences", "Return the signed-in user's diet, allergens and default budget. These cannot be widened."),
    _fn("get_delivery_addresses", "Return the signed-in user's saved delivery address and city."),
    _fn(
        "search_restaurants",
        "Search open restaurants in the user's city. Results already respect the saved diet and allergens.",
        {
            "query": {"type": "string", "description": "Restaurant or dish text."},
            "cuisine": {"type": "string"},
            "budget": {"type": "integer", "minimum": 1, "description": "Maximum dish price in rupees."},
            "max_delivery_eta": {"type": "integer", "minimum": 1},
            "min_rating": {"type": "number", "minimum": 0, "maximum": 5},
        },
    ),
    _fn("get_restaurant_details", "Return one restaurant's public details.", {"restaurant_id": RESTAURANT_ID}, ["restaurant_id"]),
    _fn("check_restaurant_availability", "Check whether a restaurant is open for the signed-in user.", {"restaurant_id": RESTAURANT_ID}, ["restaurant_id"]),
    _fn(
        "search_menu_items",
        "Search available dishes that match the request and the saved profile. Never invent dishes.",
        {
            "query": {"type": "string"},
            "cuisine": {"type": "string"},
            "budget": {"type": "integer", "minimum": 1},
            "spice_min": {"type": "integer", "minimum": 0, "maximum": 5},
            "spice_max": {"type": "integer", "minimum": 0, "maximum": 5},
            "max_delivery_eta": {"type": "integer", "minimum": 1},
            "vegetarian": {"type": "boolean"},
        },
    ),
    _fn(
        "get_restaurant_menu",
        "Return a restaurant menu. Unsafe dishes stay visible with safe_for_you false.",
        {"restaurant_id": RESTAURANT_ID, "max_price": {"type": "integer", "minimum": 1}},
        ["restaurant_id"],
    ),
    _fn("get_menu_item_details", "Return one dish from the catalog.", {"dish_id": DISH_ID}, ["dish_id"]),
    _fn("get_cart", "Return the signed-in user's current cart, total and ETA."),
    _fn("add_to_cart", "Add a dish to the cart. This does not place an order.", {"dish_id": DISH_ID, "quantity": QUANTITY}, ["dish_id"]),
    _fn("update_cart_item", "Set the quantity of a cart item. This does not place an order.", {"dish_id": DISH_ID, "quantity": QUANTITY}, ["dish_id", "quantity"]),
    _fn("remove_from_cart", "Remove one dish from the cart.", {"dish_id": DISH_ID}, ["dish_id"]),
    _fn("clear_cart", "Remove every item from the cart."),
    _fn("calculate_order_total", "Recalculate the current cart total through the backend. Does not place an order."),
    _fn("estimate_delivery_time", "Estimate delivery minutes for the current cart or a restaurant.", {"restaurant_id": RESTAURANT_ID}),
    _fn(
        "prepare_order",
        "Validate the cart and create a confirmation preview. This never places an order and cannot approve totals above Rs 2000.",
    ),
    _fn(
        "confirm_order",
        "Place the prepared order only after the user explicitly approved the current preview.",
        {"confirmation_id": {"type": "string", "description": "Must match the current preview confirmation id."}},
    ),
    _fn("list_orders", "List the signed-in user's recent orders, newest first."),
    _fn(
        "track_order",
        "Track one order that belongs to the signed-in user. Omit order_id to use the latest order.",
        {"order_id": {"type": "string"}},
    ),
    _fn(
        "cancel_order",
        "Cancel an order while it is PLACED or ACCEPTED. Omit order_id to use the latest cancellable order.",
        {"order_id": {"type": "string"}},
    ),
]

TOOL_NAMES = {item["name"] for item in DECLARATIONS}
