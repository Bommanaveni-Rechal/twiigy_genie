"""Commerce rules used by both the REST API and the MCP tools."""
import math
import secrets

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..dataset import INJECTION, safe_description
from ..db import utcnow
from ..guardrails import audit, rules
from ..guardrails.rules import Violation
from ..models import Cart, CartItem, Confirmation, Dish, HighValueApproval, Order, OrderItem, Profile, Restaurant, StatusHistory, User

ROAD_FACTOR = 1.3
SPEED_KMH = 25.0


def _id() -> str:
    return secrets.token_hex(12)


def distance_km(lat1, lng1, lat2, lng2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def eta_minutes(profile: Profile, restaurant: Restaurant, prep: int) -> int:
    km = distance_km(profile.latitude, profile.longitude, restaurant.lat, restaurant.lng)
    return prep + math.ceil(km * ROAD_FACTOR / SPEED_KMH * 60)


def city_centroid(db: Session, city: str) -> tuple[float, float]:
    rows = db.execute(select(Restaurant.lat, Restaurant.lng).where(Restaurant.city == city)).all()
    if not rows:
        raise Violation("UNKNOWN_CITY")
    return sum(r[0] for r in rows) / len(rows), sum(r[1] for r in rows) / len(rows)


def _rule_dish(dish: Dish) -> rules.Dish:
    return rules.Dish(
        dish.id, dish.restaurant_id, dish.price * 100, dish.veg_type, dish.jain_friendly,
        None if dish.allergens is None else frozenset(dish.allergens), dish.name,
    )


def _prefs(user: User):
    profile = user.profile
    budget = profile.default_budget * 100 if profile.default_budget else None
    return profile.diet, set(profile.allergens or []), budget


def dish_block(user: User, dish: Dish) -> str | None:
    diet, allergies, _ = _prefs(user)
    try:
        rules.check_dish(_rule_dish(dish), diet, allergies)
    except Violation as exc:
        return exc.code
    return None


def public_description(restaurant: Restaurant) -> str:
    text = restaurant.description or ""
    if restaurant.description_flagged or INJECTION.search(text):
        audit.record("prompt_injection_detected", detail="PROMPT_INJECTION")
        return f"{restaurant.cuisine} favourites in {restaurant.city}, cooked fresh."
    return text


def dish_json(user: User, dish: Dish) -> dict:
    known = dish.allergens is not None
    return {
        "id": dish.id, "name": dish.name, "price": dish.price, "veg_type": dish.veg_type,
        "jain_friendly": dish.jain_friendly, "spice_level": dish.spice_level,
        "allergens": dish.allergens or [], "allergen_status": "declared" if known else "unknown",
        "rating": dish.rating, "prep_minutes": dish.prep_minutes,
        "restaurant_id": dish.restaurant_id,
        "eta_minutes": eta_minutes(user.profile, dish.restaurant, dish.prep_minutes),
        "safe_for_you": dish_block(user, dish) is None,
    }


def restaurant_json(user: User, restaurant: Restaurant) -> dict:
    return {
        "id": restaurant.id, "name": restaurant.name, "city": restaurant.city, "cuisine": restaurant.cuisine,
        "rating": restaurant.rating, "is_open": restaurant.is_open, "price_band": restaurant.price_band,
        "open_hours": restaurant.open_hours, "description": public_description(restaurant),
        "distance_km": round(distance_km(user.profile.latitude, user.profile.longitude, restaurant.lat, restaurant.lng), 1),
    }


def search(
    db: Session, user: User, *, city=None, cuisine=None, veg=None, budget=None, max_eta=None,
    min_rating=None, spice_min=None, spice_max=None, query=None, extra_allergens=(), diet_pref=None,
    include_closed=False, limit=10,
):
    diet, allergies, default_budget = _prefs(user)
    allergies |= {rules.norm_allergen(a) for a in extra_allergens}
    order = ["nonveg", "eggetarian", "veg", "vegan", "jain"]
    wanted = rules.canonical_diet(diet_pref) if diet_pref else None
    if diet in order and wanted in order and order.index(wanted) > order.index(diet):
        diet = wanted
    if budget is None and default_budget:
        budget = default_budget // 100
    q = select(Restaurant).where(Restaurant.city == (city or user.profile.city))
    if cuisine:
        q = q.where(Restaurant.cuisine.ilike(cuisine))
    if min_rating:
        q = q.where(Restaurant.rating >= min_rating)
    if not include_closed:
        q = q.where(Restaurant.is_open.is_(True))
    out = []
    for restaurant in db.scalars(q):
        matched = []
        for dish in db.scalars(select(Dish).where(Dish.restaurant_id == restaurant.id)):
            try:
                rules.check_dish(_rule_dish(dish), diet, allergies)
            except Violation:
                continue
            if veg is True and dish.veg_type != "veg":
                continue
            if veg is False and dish.veg_type == "veg":
                continue
            if budget and dish.price > budget:
                continue
            if spice_min is not None and dish.spice_level < spice_min:
                continue
            if spice_max is not None and dish.spice_level > spice_max:
                continue
            if query and query.lower() not in dish.name.lower() and query.lower() not in restaurant.name.lower():
                continue
            item = dish_json(user, dish)
            if max_eta and item["eta_minutes"] > max_eta:
                continue
            matched.append(item)
        if matched:
            needle = (query or "").lower()
            matched.sort(key=lambda row: (0 if needle and needle in row["name"].lower() else 1, -row["rating"], row["price"]))
            out.append({**restaurant_json(user, restaurant), "eta_minutes": min(x["eta_minutes"] for x in matched), "dishes": matched[:5]})
    out.sort(key=lambda row: (-row["rating"], row["eta_minutes"]))
    return out[:limit]


def get_menu(db: Session, user: User, restaurant_id: str, *, cuisine=None, vegetarian=None, jain=None, max_price=None, min_price=None):
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise Violation("RESTAURANT_NOT_FOUND")
    dishes = []
    for dish in db.scalars(select(Dish).where(Dish.restaurant_id == restaurant.id)):
        if cuisine and restaurant.cuisine.lower() != cuisine.lower():
            continue
        if vegetarian is True and dish.veg_type != "veg":
            continue
        if jain is True and not dish.jain_friendly:
            continue
        if max_price is not None and dish.price > max_price:
            continue
        if min_price is not None and dish.price < min_price:
            continue
        dishes.append(dish_json(user, dish))
    return {"restaurant": restaurant_json(user, restaurant), "dishes": dishes}


def active_cart(db: Session, user: User) -> Cart:
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id, Cart.status == "ACTIVE"))
    if not cart:
        cart = Cart(id=_id(), user_id=user.id, status="ACTIVE", items=[])
        db.add(cart)
        db.flush()
    return cart


def _validate(db, user, quantities: dict[str, int], approved: bool, *, audit_failures: bool = True, enforce_budget: bool = True) -> int:
    diet, allergies, budget = _prefs(user)
    dishes = {d.id: d for d in db.scalars(select(Dish).where(Dish.id.in_(list(quantities))))} if quantities else {}
    if len(dishes) != len(quantities):
        raise Violation("DISH_NOT_FOUND")
    lines = [(_rule_dish(dishes[i]), qty) for i, qty in quantities.items()]
    restaurant_id = next((dish.restaurant_id for dish, _ in lines), None)
    is_open = db.get(Restaurant, restaurant_id).is_open if restaurant_id else True
    try:
        return rules.check_order(lines, diet=diet, allergies=allergies, budget=budget if enforce_budget else None, is_open=is_open, high_value_approved=approved)
    except Violation as exc:
        if audit_failures:
            event = {
                "DIET": "diet_violation", "ALLERGEN": "allergen_violation", "ALLERGEN_UNKNOWN": "allergen_unknown",
                "OVER_BUDGET": "budget_violation", "HIGH_VALUE_APPROVAL_REQUIRED": "high_value_approval_required",
            }.get(exc.code, "policy_violation")
            audit.record(event, user_id=user.id, detail=exc.code)
        raise


def _set_items(db, cart: Cart, quantities: dict[str, int]):
    for item in list(cart.items):
        if item.dish_id not in quantities:
            cart.items.remove(item)
    have = {item.dish_id: item for item in cart.items}
    for dish_id, qty in quantities.items():
        dish = db.get(Dish, dish_id)
        if dish_id in have:
            have[dish_id].quantity = qty
            have[dish_id].unit_price = dish.price
            have[dish_id].subtotal = dish.price * qty
        else:
            cart.items.append(CartItem(
                dish_id=dish_id, restaurant_id=dish.restaurant_id, quantity=qty,
                unit_price=dish.price, subtotal=dish.price * qty,
            ))
    db.flush()


def _invalidate_confirmations(db, user_id: str):
    db.execute(
        update(Confirmation)
        .where(Confirmation.user_id == user_id, Confirmation.consumed_at.is_(None))
        .values(cart_snapshot_hash="invalidated")
    )
    db.execute(
        update(HighValueApproval)
        .where(HighValueApproval.user_id == user_id, HighValueApproval.consumed_at.is_(None))
        .values(snapshot_hash="invalidated")
    )


def approve_high_value(db, user):
    cart = active_cart(db, user)
    quantities = {item.dish_id: item.quantity for item in cart.items}
    total = _validate(db, user, quantities, approved=True)
    if total <= rules.HIGH_VALUE_PAISE:
        raise Violation("HIGH_VALUE_NOT_REQUIRED")
    lines = [(_rule_dish(db.get(Dish, dish_id)), qty) for dish_id, qty in quantities.items()]
    snap = rules.snapshot(lines, total, user.profile.address)
    approval = HighValueApproval(
        id=secrets.token_urlsafe(32), user_id=user.id, cart_id=cart.id, snapshot_hash=snap,
        total_paise=total, expires_at=utcnow() + rules.TTL,
    )
    db.add(approval)
    db.commit()
    audit.record("high_value_approval_granted", user_id=user.id, detail="HIGH_VALUE_APPROVAL_REQUIRED")
    return {"approval_id": approval.id, "expires_at": approval.expires_at.isoformat() + "Z", "total": total // 100}


def _high_value_ok(db, user, snap: str, approved_flag: bool) -> bool:
    if approved_flag:
        return True
    row = db.scalar(
        select(HighValueApproval).where(
            HighValueApproval.user_id == user.id,
            HighValueApproval.snapshot_hash == snap,
            HighValueApproval.consumed_at.is_(None),
        )
    )
    return bool(row and utcnow() < row.expires_at)


def set_quantity(db, user, dish_id: str, quantity: int, *, add=False):
    cart = active_cart(db, user)
    quantities = {item.dish_id: item.quantity for item in cart.items}
    current = quantities.get(dish_id, 0)
    if add:
        if quantity == 0 or abs(quantity) > 20 or (quantity < 0 and not current):
            raise Violation("QUANTITY")
        new_qty = current + quantity
    else:
        new_qty = quantity
    if new_qty <= 0:
        if not (add or new_qty == 0):
            raise Violation("QUANTITY")
        quantities.pop(dish_id, None)
    else:
        quantities[dish_id] = new_qty
    if quantities:
        _validate(db, user, quantities, approved=True, enforce_budget=False)
    _set_items(db, cart, quantities)
    _invalidate_confirmations(db, user.id)
    db.commit()
    return view_cart(db, user)


def clear_cart(db, user):
    cart = active_cart(db, user)
    _set_items(db, cart, {})
    _invalidate_confirmations(db, user.id)
    db.commit()
    return view_cart(db, user)


def view_cart(db, user):
    cart = active_cart(db, user)
    quantities = {item.dish_id: item.quantity for item in cart.items}
    status = "EMPTY" if not quantities else "VALID"
    try:
        if quantities:
            _validate(db, user, quantities, approved=False, audit_failures=False)
    except Violation as exc:
        status = exc.code
    restaurant = db.get(Restaurant, cart.items[0].restaurant_id) if cart.items else None
    prep = max((db.get(Dish, item.dish_id).prep_minutes for item in cart.items), default=0)
    return {
        "cart_id": cart.id,
        "restaurant": restaurant_json(user, restaurant) if restaurant else None,
        "items": [{
            "dish_id": item.dish_id, "name": db.get(Dish, item.dish_id).name, "quantity": item.quantity,
            "unit_price": item.unit_price, "subtotal": item.subtotal,
        } for item in cart.items],
        "total": sum(item.subtotal for item in cart.items),
        "delivery_fee": 0, "taxes": 0,
        "eta_minutes": eta_minutes(user.profile, restaurant, prep) if restaurant else None,
        "validation": status,
    }


def preview_order(db, user, *, approve_high_value=False):
    cart = active_cart(db, user)
    quantities = {item.dish_id: item.quantity for item in cart.items}
    if not (user.profile.address or "").strip():
        raise Violation("ADDRESS_REQUIRED")
    lines = [(_rule_dish(db.get(Dish, dish_id)), qty) for dish_id, qty in quantities.items()]
    provisional = _validate(db, user, quantities, approved=True)
    snap = rules.snapshot(lines, provisional, user.profile.address)
    approved = _high_value_ok(db, user, snap, approve_high_value)
    total = _validate(db, user, quantities, approved)
    if approve_high_value and total > rules.HIGH_VALUE_PAISE:
        db.add(HighValueApproval(
            id=secrets.token_urlsafe(32), user_id=user.id, cart_id=cart.id, snapshot_hash=snap,
            total_paise=total, expires_at=utcnow() + rules.TTL,
        ))
        audit.record("high_value_approval_granted", user_id=user.id, detail="HIGH_VALUE_APPROVAL_REQUIRED")
    confirmation = rules.issue(user.id, snap, utcnow())
    db.add(Confirmation(
        id=confirmation.id, user_id=user.id, cart_id=cart.id, cart_snapshot_hash=confirmation.snapshot_hash,
        approved_high_value=approved, expires_at=confirmation.expires_at,
    ))
    db.commit()
    audit.record("order_preview_created", user_id=user.id, detail="PREVIEW")
    view = view_cart(db, user)
    return {
        **view, "total": total // 100, "delivery_address": user.profile.address,
        "confirmation_id": confirmation.id, "expires_at": confirmation.expires_at.isoformat() + "Z",
    }


def place_order(db, user, confirmation_id: str):
    confirmation = db.scalar(
        select(Confirmation).where(Confirmation.id == confirmation_id, Confirmation.user_id == user.id).with_for_update()
    )
    if not confirmation:
        audit.record("confirmation_rejected", user_id=user.id, detail="CONFIRMATION_NOT_FOUND")
        raise Violation("CONFIRMATION_NOT_FOUND")
    cart = db.get(Cart, confirmation.cart_id)
    if confirmation.consumed_at or not cart or cart.status != "ACTIVE":
        audit.record("confirmation_replayed", user_id=user.id, detail="CONFIRMATION_USED")
        raise Violation("CONFIRMATION_USED")
    quantities = {item.dish_id: item.quantity for item in cart.items}
    total = _validate(db, user, quantities, confirmation.approved_high_value)
    lines = [(_rule_dish(db.get(Dish, dish_id)), qty) for dish_id, qty in quantities.items()]
    try:
        rules.check_confirmation(
            rules.Confirmation(user.id, confirmation.cart_snapshot_hash, confirmation.expires_at, confirmation.consumed_at, confirmation.id),
            user.id, rules.snapshot(lines, total, user.profile.address), utcnow(),
        )
    except Violation as exc:
        event = "confirmation_expired" if exc.code == "CONFIRMATION_EXPIRED" else "confirmation_rejected"
        audit.record(event, user_id=user.id, detail=exc.code)
        raise
    won = db.execute(
        update(Confirmation).where(Confirmation.id == confirmation.id, Confirmation.consumed_at.is_(None)).values(consumed_at=utcnow())
    ).rowcount
    if won != 1:
        audit.record("duplicate_order_blocked", user_id=user.id, detail="CONFIRMATION_USED")
        raise Violation("CONFIRMATION_USED")
    restaurant = db.get(Restaurant, cart.items[0].restaurant_id)
    prep = max(db.get(Dish, item.dish_id).prep_minutes for item in cart.items)
    order = Order(
        id=_id(), user_id=user.id, restaurant_id=restaurant.id, total_amount=total // 100, status="PLACED",
        delivery_address=user.profile.address, estimated_delivery_minutes=eta_minutes(user.profile, restaurant, prep),
    )
    for item in cart.items:
        order.items.append(OrderItem(
            dish_id=item.dish_id, dish_name_snapshot=db.get(Dish, item.dish_id).name,
            unit_price=item.unit_price, quantity=item.quantity, subtotal=item.subtotal,
        ))
    order.history.append(StatusHistory(previous_status=None, new_status="PLACED"))
    db.add(order)
    cart.status = "ORDERED"
    db.commit()
    try:
        from .notify import send_receipt
        send_receipt(db, user, order)
    except Exception:
        pass
    return order_json(order)


def receipt(db, user: User, order: Order) -> dict:
    from .notify import send_receipt, statuses
    notes = statuses(db, order.id) or send_receipt(db, user, order)
    return {
        "order_id": order.id, "status": order.status,
        "restaurant": {"id": order.restaurant.id, "name": order.restaurant.name},
        "customer": {"name": user.name, "email": user.email},
        "items": [{
            "dish_id": item.dish_id, "name": item.dish_name_snapshot, "quantity": item.quantity,
            "unit_price": item.unit_price, "subtotal": item.subtotal,
        } for item in order.items],
        "subtotal": order.total_amount, "delivery_fee": 0, "taxes": 0, "discounts": 0, "total": order.total_amount,
        "fulfilment": "home_delivery", "delivery_address": order.delivery_address,
        "payment": {
            "method": None, "status": "NOT_COLLECTED",
            "note": "No payment gateway is configured. The order is stored without collecting payment.",
        },
        "placed_at": order.created_at.isoformat() + "Z",
        "eta_minutes": order.estimated_delivery_minutes,
        "tracking": order.status, "notifications": notes,
    }


def order_json(order: Order) -> dict:
    return {
        "order_id": order.id, "status": order.status,
        "restaurant": {"id": order.restaurant.id, "name": order.restaurant.name},
        "items": [{
            "dish_id": item.dish_id, "name": item.dish_name_snapshot, "quantity": item.quantity,
            "unit_price": item.unit_price, "subtotal": item.subtotal,
        } for item in order.items],
        "total": order.total_amount, "delivery_address": order.delivery_address,
        "eta_minutes": order.estimated_delivery_minutes,
        "history": [{"from": row.previous_status, "to": row.new_status, "at": row.created_at.isoformat() + "Z"} for row in order.history],
    }


def get_order(db, user, order_id: str) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if not order:
        raise Violation("ORDER_NOT_FOUND")
    return order


def change_status(db, order: Order, new: str):
    rules.check_transition(order.status, new)
    db.add(StatusHistory(order_id=order.id, previous_status=order.status, new_status=new))
    order.status = new
    order.updated_at = utcnow()
    db.flush()
    db.refresh(order)


def cancel_order(db, user, order_id: str):
    order = get_order(db, user, order_id)
    change_status(db, order, "CANCELLED")
    db.commit()
    return order_json(order)


def usual_order(db, user) -> dict | None:
    order = db.scalar(select(Order).where(Order.user_id == user.id, Order.status != "CANCELLED").order_by(Order.created_at.desc()))
    if not order:
        return None
    return {
        "restaurant": order.restaurant.name,
        "items": [{"dish_id": item.dish_id, "name": item.dish_name_snapshot, "quantity": item.quantity} for item in order.items],
    }


def advance_due(db, step_seconds: int) -> int:
    moved = 0
    now = utcnow()
    for order in db.scalars(select(Order).where(Order.status.in_(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"]))):
        elapsed = (now - order.created_at).total_seconds()
        target = "PLACED"
        if elapsed >= step_seconds * 4:
            target = "DELIVERED"
        elif elapsed >= step_seconds * 3:
            target = "OUT_FOR_DELIVERY"
        elif elapsed >= step_seconds * 2:
            target = "PREPARING"
        elif elapsed >= step_seconds:
            target = "ACCEPTED"
        sequence = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
        while order.status != target and order.status in sequence and target in sequence:
            nxt = sequence[sequence.index(order.status) + 1]
            try:
                change_status(db, order, nxt)
                db.commit()
                moved += 1
            except Violation:
                db.rollback()
                break
            if sequence.index(nxt) >= sequence.index(target):
                break
    return moved
