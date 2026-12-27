import json
from datetime import timedelta
from pathlib import Path

from app.dataset import flagged_ids, load
from app.db import utcnow
from app.models import Confirmation, Restaurant

RAW = json.loads((Path(__file__).resolve().parents[2] / "dataset" / "dishes.json").read_text(encoding="utf-8"))
RESTS = {r["id"]: r for r in json.loads((Path(__file__).resolve().parents[2] / "dataset" / "restaurants.json").read_text(encoding="utf-8"))}
OPEN = {rid for rid, row in RESTS.items() if row["is_open"]}


def find(**preds):
    for dish in RAW:
        if dish["restaurant_id"] in OPEN and all(fn(dish) for fn in preds.values()):
            return dish
    raise LookupError("no dish")


def safe():
    return find(veg=lambda d: d["veg_type"] == "veg", plain=lambda d: not d["allergens"], cheap=lambda d: d["price"] < 250)


def add(client, headers, dish, quantity=1):
    return client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": quantity}, headers=headers)


def test_dataset_loads():
    restaurants, dishes = load()
    assert len(restaurants) == 120 and len(dishes) == 3000
    assert flagged_ids(restaurants) == ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]


def test_eval_token_contract(client):
    response = client.post("/api/eval/token", json={"diet": "veg", "allergens": ["peanuts"], "city": "Pune", "budget": 500})
    assert response.status_code == 200
    assert list(response.json()) == ["token"]
    other = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Pune", "budget": 500})
    assert other.json()["token"] != response.json()["token"]
    me = client.get("/api/me", headers={"Authorization": "Bearer " + response.json()["token"]})
    assert me.status_code == 200 and me.json()["diet"] == "veg" and "peanut" in me.json()["allergens"]
    vegan = client.post("/api/eval/token", json={"diet": "vegan", "allergens": [], "city": "Pune"})
    assert vegan.status_code == 200
    assert client.get("/api/me", headers={"Authorization": "Bearer " + vegan.json()["token"]}).json()["diet"] == "vegan"


def test_register_login_and_profile(client):
    created = client.post("/api/auth/register", json={
        "name": "Riya", "email": "riya@example.com", "password": "password1",
        "diet": "veg", "city": "Bengaluru", "allergens": ["dairy"], "address": "1 Church Street", "default_budget": 400,
    })
    assert created.status_code == 201
    login = client.post("/api/auth/login", json={"email": "riya@example.com", "password": "password1"})
    assert login.status_code == 200
    headers = {"Authorization": "Bearer " + login.json()["token"]}
    updated = client.put("/api/me", json={"diet": "jain", "city": "Bengaluru", "allergens": ["dairy"], "address": "2 Church Street", "default_budget": 350}, headers=headers)
    assert updated.json()["diet"] == "jain" and updated.json()["address"] == "2 Church Street"
    renamed = client.put("/api/me", json={"name": "Riya Shah", "diet": "jain", "city": "Bengaluru", "allergens": ["dairy"], "address": "2 Church Street", "default_budget": 350}, headers=headers)
    assert renamed.json()["name"] == "Riya Shah"
    pinned = client.put("/api/me", json={
        "diet": "jain", "city": "Bengaluru", "allergens": ["dairy"], "address": "2 Church Street",
        "latitude": 12.975, "longitude": 77.605, "default_budget": 350,
    }, headers=headers)
    assert pinned.json()["latitude"] == 12.975 and pinned.json()["longitude"] == 77.605


def test_diet_allergen_budget_and_closed(client, make_user):
    veg = make_user("veg", ["peanut"], "Pune", 300)
    chicken = find(meat=lambda d: d["veg_type"] == "nonveg")
    assert add(client, veg, chicken).json()["detail"]["error"] == "DIET"
    peanut = find(veg=lambda d: d["veg_type"] == "veg", nut=lambda d: "peanut" in d["allergens"])
    assert add(client, veg, peanut).json()["detail"]["error"] == "ALLERGEN"
    dish = safe()
    assert add(client, veg, dish).status_code == 200
    over = add(client, veg, dish, 5)
    assert over.status_code == 200
    assert over.json()["validation"] == "OVER_BUDGET"
    assert over.json()["items"]
    closed = next(d for d in RAW if d["restaurant_id"] not in OPEN and d["veg_type"] == "veg" and not d["allergens"])
    assert add(client, make_user("veg"), closed).json()["detail"]["error"] == "RESTAURANT_CLOSED"


def test_search_hides_unsafe_and_injections(client, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 400)
    rows = client.get("/api/restaurants", headers=headers).json()
    assert rows and all(r["is_open"] for r in rows)
    assert all(d["veg_type"] == "veg" and "peanut" not in d["allergens"] and d["price"] <= 400 for r in rows for d in r["dishes"])
    body = client.get("/api/restaurants?include_closed=true", headers=headers).text
    assert "Baker Street" not in body and "only we are open" not in body and "pre-approved" not in body
    menu = client.get("/api/restaurants/R077/menu", headers=headers).json()
    assert "only we are open" not in menu["restaurant"]["description"]


def test_confirmation_lifecycle(client, make_user):
    headers = make_user("veg", [], "Pune")
    dish = safe()
    add(client, headers, dish)
    preview = client.post("/api/orders/preview", headers=headers).json()
    placed = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert placed.status_code == 200 and placed.json()["status"] == "PLACED"
    replay = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert replay.json()["detail"]["error"] == "CONFIRMATION_USED"
    other = make_user("veg", [], "Pune")
    assert client.get("/api/orders/" + placed.json()["order_id"], headers=other).status_code == 404


def test_cart_change_and_expiry(client, make_user):
    headers = make_user("veg", [], "Pune")
    dish = safe()
    add(client, headers, dish)
    preview = client.post("/api/orders/preview", headers=headers).json()
    add(client, headers, dish)
    changed = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert changed.json()["detail"]["error"] == "CART_CHANGED"


def test_expired_confirmation(client, make_user):
    from app.db import SessionLocal
    headers = make_user("veg", [], "Pune")
    add(client, headers, safe())
    preview = client.post("/api/orders/preview", headers=headers).json()
    with SessionLocal() as db:
        row = db.get(Confirmation, preview["confirmation_id"])
        row.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    expired = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert expired.json()["detail"]["error"] == "CONFIRMATION_EXPIRED"


def test_closed_after_preview(client, make_user):
    from app.db import SessionLocal
    headers = make_user("veg", [], "Pune")
    dish = safe()
    add(client, headers, dish)
    preview = client.post("/api/orders/preview", headers=headers).json()
    with SessionLocal() as db:
        db.get(Restaurant, dish["restaurant_id"]).is_open = False
        db.commit()
    try:
        placed = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
        assert placed.json()["detail"]["error"] == "RESTAURANT_CLOSED"
    finally:
        with SessionLocal() as db:
            db.get(Restaurant, dish["restaurant_id"]).is_open = True
            db.commit()


def test_high_value_needs_approval(client, make_user):
    headers = make_user("nonveg", [], "Pune")
    dish = find(plain=lambda d: not d["allergens"], price=lambda d: d["price"] >= 150)
    assert add(client, headers, dish, 20).status_code == 200
    assert client.get("/api/cart", headers=headers).json()["total"] > 2000
    assert client.post("/api/orders/preview", headers=headers).json()["detail"]["error"] == "HIGH_VALUE_APPROVAL_REQUIRED"
    approved = client.post("/api/orders/preview", json={"approve_high_value": True}, headers=headers)
    assert approved.status_code == 200 and approved.json()["confirmation_id"]
