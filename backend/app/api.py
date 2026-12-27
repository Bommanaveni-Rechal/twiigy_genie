import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import hash_password, make_token, read_token, verify_password
from .dataset import CITIES
from .db import SessionLocal, utcnow
from .guardrails.rules import Violation, canonical_diet, norm_allergen
from .models import Conversation, Message, Order, Profile, User
from .agent.romanize import romanize_reply
from .services import commerce, extras, geo

router = APIRouter()
bearer = HTTPBearer(auto_error=False)
Diet = Literal["veg", "vegan", "nonveg", "jain", "eggetarian"]


def get_db():
    with SessionLocal() as db:
        yield db


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    user_id = read_token(cred.credentials) if cred else None
    user = db.get(User, user_id) if user_id else None
    if not user:
        raise HTTPException(401, {"error": "UNAUTHENTICATED"})
    return user


def guarded(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except Violation as exc:
        status = 404 if exc.code.endswith("NOT_FOUND") or exc.code == "GROUP_EXPIRED" else 400 if exc.code in {"UNKNOWN_CITY", "BAD_PROFILE"} else 422
        from .guardrails import audit
        audit.record("policy_violation", user_id=None, detail=exc.code)
        raise HTTPException(status, {"error": exc.code})


def profile_json(db: Session, user: User) -> dict:
    profile = user.profile
    return {
        "id": user.id, "name": user.name, "email": user.email, "address": profile.address, "city": profile.city,
        "latitude": profile.latitude, "longitude": profile.longitude,
        "diet": profile.diet, "allergens": profile.allergens, "default_budget": profile.default_budget,
        "usual_order": commerce.usual_order(db, user),
    }


class ProfileIn(BaseModel):
    diet: str
    city: str
    allergens: list[str] = []
    address: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    default_budget: int | None = Field(None, gt=0)
    name: str | None = None


class RegisterIn(ProfileIn):
    name: str
    email: EmailStr
    password: str = Field(min_length=8)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class EvalIn(BaseModel):
    diet: str
    allergens: list[str] = []
    city: str
    budget: int | None = Field(None, gt=0)


def _normalize_profile(diet: str, city: str, allergens: list[str]) -> tuple[str, str, list[str]]:
    canon = canonical_diet(diet)
    if not canon or city not in CITIES:
        raise Violation("BAD_PROFILE")
    return canon, city, [norm_allergen(a) for a in allergens if a and a.strip()]


def create_user(db: Session, name: str, email: str, password: str, diet: str, city: str, allergens: list[str], address: str, budget: int | None, user_id: str | None = None) -> User:
    diet, city, allergens = _normalize_profile(diet, city, allergens)
    lat, lng = commerce.city_centroid(db, city)
    user = User(id=user_id or secrets.token_hex(12), name=name, email=email.lower(), password_hash=hash_password(password))
    user.profile = Profile(address=address, city=city, latitude=lat, longitude=lng, diet=diet, allergens=allergens, default_budget=budget)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/api/eval/token")
def eval_token(body: EvalIn, db: Session = Depends(get_db)):
    tag = secrets.token_hex(6)
    try:
        user = create_user(
            db, "Eval User", f"eval-{tag}@eval.twiggy.local", secrets.token_urlsafe(18),
            body.diet, body.city, body.allergens, f"Eval address, {body.city}", body.budget,
        )
    except Violation:
        raise HTTPException(400, {"error": "BAD_PROFILE"})
    return {"token": make_token(user.id)}


@router.post("/api/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, {"error": "EMAIL_TAKEN"})
    try:
        user = create_user(db, body.name, body.email, body.password, body.diet, body.city, body.allergens, body.address or "", body.default_budget)
    except Violation:
        raise HTTPException(400, {"error": "BAD_PROFILE"})
    return {"token": make_token(user.id), "user": profile_json(db, user)}


@router.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, {"error": "BAD_CREDENTIALS"})
    return {"token": make_token(user.id), "user": profile_json(db, user)}


@router.get("/api/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return profile_json(db, user)


@router.put("/api/me")
def update_me(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        diet, city, allergens = _normalize_profile(body.diet, body.city, body.allergens)
        city_changed = city != user.profile.city
    except Violation as exc:
        raise HTTPException(400, {"error": exc.code})
    user.profile.diet = diet
    user.profile.city = city
    user.profile.allergens = allergens
    user.profile.default_budget = body.default_budget
    if body.latitude is not None and body.longitude is not None:
        if not (-90 <= body.latitude <= 90 and -180 <= body.longitude <= 180):
            raise HTTPException(400, {"error": "BAD_PROFILE"})
        user.profile.latitude = body.latitude
        user.profile.longitude = body.longitude
    elif city_changed:
        user.profile.latitude, user.profile.longitude = commerce.city_centroid(db, city)
    if body.address is not None:
        user.profile.address = body.address
    if body.name is not None and body.name.strip():
        user.name = body.name.strip()[:120]
    commerce._invalidate_confirmations(db, user.id)
    db.commit()
    return profile_json(db, user)


@router.get("/api/geo/search")
def geo_search(q: str, city: str | None = None, user: User = Depends(current_user)):
    try:
        return {"results": geo.search(q, city=city if city in CITIES else None)}
    except Exception:
        raise HTTPException(502, {"error": "MAP_LOOKUP_FAILED"})


@router.get("/api/geo/reverse")
def geo_reverse(lat: float, lng: float, user: User = Depends(current_user)):
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise HTTPException(400, {"error": "BAD_PROFILE"})
    try:
        return geo.reverse(lat, lng)
    except Exception:
        raise HTTPException(502, {"error": "MAP_LOOKUP_FAILED"})


@router.get("/api/restaurants")
def restaurants(
    city: str | None = None, cuisine: str | None = None, veg: bool | None = None, max_price: int | None = None,
    budget: int | None = None, min_rating: float | None = None, max_eta: int | None = None,
    spice_min: int | None = None, spice_max: int | None = None, q: str | None = None, include_closed: bool = False,
    user: User = Depends(current_user), db: Session = Depends(get_db),
):
    return guarded(
        commerce.search, db, user, city=city, cuisine=cuisine, veg=veg, budget=max_price or budget,
        max_eta=max_eta, min_rating=min_rating, spice_min=spice_min, spice_max=spice_max, query=q, include_closed=include_closed,
    )


@router.get("/api/restaurants/{restaurant_id}/menu")
def menu(restaurant_id: str, max_price: int | None = None, vegetarian: bool | None = None, jain: bool | None = None,
         user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.get_menu, db, user, restaurant_id, max_price=max_price, vegetarian=vegetarian, jain=jain)


class ItemIn(BaseModel):
    dish_id: str
    quantity: int = 1


@router.get("/api/cart")
def cart(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return commerce.view_cart(db, user)


@router.post("/api/cart/items")
def add_item(body: ItemIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.set_quantity, db, user, body.dish_id, body.quantity, add=True)


@router.patch("/api/cart/items/{dish_id}")
def set_item(dish_id: str, body: ItemIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.set_quantity, db, user, dish_id, body.quantity)


@router.delete("/api/cart/items/{dish_id}")
def remove_item(dish_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.set_quantity, db, user, dish_id, 0)


@router.delete("/api/cart")
def clear(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return commerce.clear_cart(db, user)


class PreviewIn(BaseModel):
    approve_high_value: bool = False


class PlaceIn(BaseModel):
    confirmation_id: str


@router.post("/api/orders/high-value-approval")
def high_value_approval(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.approve_high_value, db, user)


@router.post("/api/orders/preview")
def preview(body: PreviewIn = PreviewIn(), user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.preview_order, db, user, approve_high_value=body.approve_high_value)


@router.post("/api/orders")
def place(body: PlaceIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.place_order, db, user, body.confirmation_id)


@router.get("/api/orders")
def orders(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()))
    return [commerce.order_json(order) for order in rows]


@router.get("/api/orders/{order_id}")
def track(order_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(lambda: commerce.order_json(commerce.get_order(db, user, order_id)))


@router.get("/api/orders/{order_id}/receipt")
def receipt(order_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(lambda: commerce.receipt(db, user, commerce.get_order(db, user, order_id)))


@router.post("/api/orders/{order_id}/cancel")
def cancel(order_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(commerce.cancel_order, db, user, order_id)


@router.get("/api/suggestions")
def suggestions(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return extras.suggestions(db, user)


@router.get("/api/discover/headline")
def discover_headline(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return extras.discover_headline(db, user)


class GroupItemIn(BaseModel):
    dish_id: str
    quantity: int = 1


@router.post("/api/groups")
def create_group(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return extras.create_group(db, user)


@router.get("/api/groups/{code}")
def get_group(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(extras.group_view, db, user, code)


@router.post("/api/groups/{code}/items")
def add_group(code: str, body: GroupItemIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(extras.add_group_item, db, user, code, body.dish_id, body.quantity)


@router.delete("/api/groups/{code}/items/{item_id}")
def remove_group(code: str, item_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(extras.remove_group_item, db, user, code, item_id)


@router.post("/api/groups/{code}/checkout")
def checkout_group(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return guarded(extras.checkout_group, db, user, code)


@router.get("/api/conversations")
def conversations(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Conversation).where(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc()))
    return [{"id": row.id, "title": romanize_reply(row.title)} for row in rows]


@router.get("/api/conversations/{conversation_id}")
def conversation(conversation_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.get(Conversation, conversation_id)
    if not row or row.user_id != user.id:
        raise HTTPException(404, {"error": "CONVERSATION_NOT_FOUND"})
    messages = db.scalars(select(Message).where(Message.conversation_id == row.id).order_by(Message.id))
    state = row.state or {}
    return {
        "id": row.id, "title": romanize_reply(row.title),
        "messages": [{"id": m.id, "role": m.role, "content": romanize_reply(m.content)} for m in messages],
        "recommendations": state.get("recommendations") or [],
        "pending_confirmation": row.pending_confirmation,
    }


class RewindIn(BaseModel):
    message_id: int


@router.post("/api/conversations/{conversation_id}/rewind")
def rewind_conversation(conversation_id: str, body: RewindIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.get(Conversation, conversation_id)
    if not row or row.user_id != user.id:
        raise HTTPException(404, {"error": "CONVERSATION_NOT_FOUND"})
    message = db.get(Message, body.message_id)
    if not message or message.conversation_id != row.id or message.role != "user":
        raise HTTPException(404, {"error": "MESSAGE_NOT_FOUND"})
    state = dict(row.state or {})
    placed_after = state.get("placed_after_message_id")
    if placed_after and message.id <= int(placed_after):
        raise HTTPException(409, {"error": "ORDER_ALREADY_PLACED"})
    snapshot = (state.get("rewinds") or {}).get(str(message.id))
    if not snapshot:
        raise HTTPException(409, {"error": "REWIND_UNAVAILABLE"})
    commerce.clear_cart(db, user)
    for item in snapshot.get("cart") or []:
        commerce.set_quantity(db, user, item["dish_id"], item["quantity"])
    later = db.scalars(select(Message).where(Message.conversation_id == row.id, Message.id >= message.id)).all()
    for item in later:
        db.delete(item)
    rewinds = {key: value for key, value in (state.get("rewinds") or {}).items() if int(key) < message.id}
    row.pending_confirmation = snapshot.get("pending")
    row.state = {
        "contents": snapshot.get("contents") or [],
        "recommendations": snapshot.get("recommendations") or [],
        "constraints": snapshot.get("constraints"),
        "summary": snapshot.get("summary"),
        "placed_after_message_id": snapshot.get("placed_after_message_id"),
        "rewinds": rewinds,
    }
    row.updated_at = utcnow()
    db.commit()
    return {"ok": True, "conversation_id": row.id, "cart": commerce.view_cart(db, user)}
