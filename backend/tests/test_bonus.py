from datetime import timedelta

from app.agent.prompt import is_confirm
from app.agent.romanize import has_indic_script, romanize_reply
from app.db import SessionLocal, utcnow
from app.models import GroupCart
from app.services.extras import _meal_for_hour
from tests.test_api import OPEN, RAW, find, safe


def test_hinglish_confirmation_rules():
    assert is_confirm("yes")
    assert is_confirm("haan order kar do")
    assert is_confirm("confirm karo")
    assert not is_confirm("theek hai")
    assert not is_confirm("ok")
    assert not is_confirm("looks good")
    assert not is_confirm("achha")
    assert not is_confirm("sahi hai")
    assert is_confirm("yes, confirm my order")
    assert is_confirm("avunu confirm cheyyi")
    assert is_confirm("order cheyyi")
    assert not is_confirm("okay place my order")
    assert not is_confirm("place my order")
    assert not is_confirm("sare")
    assert not is_confirm("bagundi")


def test_replies_are_romanized_out_of_hindi_and_telugu_script():
    hindi = romanize_reply("इडली चाहिए, budget 300 ke andar")
    telugu = romanize_reply("ఇడ్లీ కావాలి, budget 300 lopu")
    mixed = romanize_reply("Idli add kar diya. Confirm karna hai?")
    assert hindi.startswith("idli chahiye")
    assert "budget 300 ke andar" in hindi
    assert telugu.startswith("idli kavali")
    assert "budget 300 lopu" in telugu
    assert mixed == "Idli add kar diya. Confirm karna hai?"
    assert not has_indic_script(hindi)
    assert not has_indic_script(telugu)


def test_meal_windows_cover_dayparts():
    assert _meal_for_hour(8)[0] == "breakfast"
    assert _meal_for_hour(13)[0] == "lunch"
    assert _meal_for_hour(17)[0] == "evening snacks"
    assert _meal_for_hour(20)[0] == "dinner"
    assert _meal_for_hour(1)[0] == "late night"


def test_discover_headline_uses_profile_context(client, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 400)
    assert client.get("/api/discover/headline").status_code == 401
    response = client.get("/api/discover/headline", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["headline"]
    assert len(body["hooks"]) == 5
    assert len(body["cravings"]) == 5
    assert body["closer"]
    assert body["meal"]
    assert body["city"] == "Pune"
    assert "temperature_c" in body


def test_suggestions_respect_profile_and_survive_weather(client, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 400)
    response = client.get("/api/suggestions", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["meal"]
    assert body["query"]
    assert "weather" in body
    assert body["dishes"]
    for dish in body["dishes"]:
        assert dish["veg_type"] == "veg"
        assert "peanut" not in dish["allergens"]
        assert dish["price"] <= 400
        assert dish["safe_for_you"] is True
        assert dish["restaurant_name"]
        assert dish["restaurant_open"] is True


def test_group_share_remove_and_host_checkout(client, make_user):
    host = make_user("veg", [], "Pune", 500)
    guest = make_user("veg", ["peanut"], "Pune", 500)
    created = client.post("/api/groups", headers=host).json()
    code = created["code"]
    assert created["share_path"] == f"/group/{code}"
    peanut = dish = None
    for candidate in RAW:
        if candidate["restaurant_id"] not in OPEN or candidate["veg_type"] != "veg" or "peanut" not in candidate["allergens"]:
            continue
        try:
            dish = find(
                veg=lambda d: d["veg_type"] == "veg",
                plain=lambda d: not d["allergens"],
                cheap=lambda d: d["price"] < 250,
                rest=lambda d, rid=candidate["restaurant_id"]: d["restaurant_id"] == rid,
            )
            peanut = candidate
            break
        except LookupError:
            continue
    assert peanut and dish
    added = client.post(f"/api/groups/{code}/items", json={"dish_id": dish["id"], "quantity": 1}, headers=guest)
    assert added.status_code == 200
    item = added.json()["items"][0]
    assert item["added_by"]
    members = added.json()["members"]
    guest_row = next(row for row in members if not row["host"])
    assert guest_row["address"]
    assert guest_row["items"][0]["name"] == item["name"]
    blocked = client.post(f"/api/groups/{code}/items", json={"dish_id": peanut["id"], "quantity": 1}, headers=guest)
    assert blocked.status_code == 422
    assert blocked.json()["detail"]["error"] == "ALLERGEN"
    removed = client.delete(f"/api/groups/{code}/items/{item['id']}", headers=guest)
    assert removed.status_code == 200 and removed.json()["items"] == []
    client.post(f"/api/groups/{code}/items", json={"dish_id": dish["id"], "quantity": 1}, headers=host)
    stranger = make_user("veg", [], "Pune", 500)
    assert client.post(f"/api/groups/{code}/checkout", headers=stranger).status_code == 404
    checkout = client.post(f"/api/groups/{code}/checkout", headers=host)
    assert checkout.status_code == 200
    assert checkout.json()["needs_confirmation"] is True
    assert checkout.json()["items"]
    reviewed = client.get(f"/api/groups/{code}", headers=host)
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "CHECKED_OUT"
    assert reviewed.json()["members"]
    assert client.get("/api/orders", headers=host).json() == []


def test_expired_group_is_rejected(client, make_user):
    headers = make_user("veg", [], "Pune", 500)
    code = client.post("/api/groups", headers=headers).json()["code"]
    with SessionLocal() as db:
        group = db.get(GroupCart, code)
        group.created_at = utcnow() - timedelta(hours=3)
        db.commit()
    expired = client.get(f"/api/groups/{code}", headers=headers)
    assert expired.status_code == 404
    assert expired.json()["detail"]["error"] == "GROUP_EXPIRED"


def test_group_requires_auth(client):
    assert client.post("/api/groups").status_code == 401
    assert client.get("/api/groups/ABC123").status_code == 401


def test_delivery_receipt_and_unconfigured_notifications(client, make_user):
    headers = make_user("veg", [], "Pune", 500)
    dish = safe()
    assert client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": 2}, headers=headers).status_code == 200
    preview = client.post("/api/orders/preview", headers=headers).json()
    assert preview["delivery_address"]
    assert preview["delivery_fee"] == 0 and preview["taxes"] == 0
    placed = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert placed.status_code == 200
    order_id = placed.json()["order_id"]
    receipt = client.get(f"/api/orders/{order_id}/receipt", headers=headers)
    assert receipt.status_code == 200
    body = receipt.json()
    assert body["fulfilment"] == "home_delivery"
    assert body["payment"]["status"] == "NOT_COLLECTED"
    assert body["customer"]["email"]
    assert {row["channel"]: row["status"] for row in body["notifications"]}["email"] == "NOT_CONFIGURED"
    assert {row["channel"]: row["status"] for row in body["notifications"]}["whatsapp"] == "SKIPPED"
    again = client.get(f"/api/orders/{order_id}/receipt", headers=headers).json()
    assert again["notifications"] == body["notifications"]
    stranger = make_user("veg", [], "Pune", 500)
    assert client.get(f"/api/orders/{order_id}/receipt", headers=stranger).status_code == 404
    replay = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers)
    assert replay.json()["detail"]["error"] == "CONFIRMATION_USED"


def test_voice_track_and_cancel_tools(client, make_user):
    from app.agent.tools import execute
    from app.db import SessionLocal
    from app.models import User

    headers = make_user("veg", [], "Pune", 500)
    dish = safe()
    client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": 1}, headers=headers)
    preview = client.post("/api/orders/preview", headers=headers).json()
    placed = client.post("/api/orders", json={"confirmation_id": preview["confirmation_id"]}, headers=headers).json()
    user_id = client.get("/api/me", headers=headers).json()["id"]
    with SessionLocal() as db:
        user = db.get(User, user_id)
        tracked = execute(db, user, "track_order", {}, pending=None, approved=False, approve_over_2000=False)
        assert tracked["ok"] and tracked["order"]["order_id"] == placed["order_id"]
        listed = execute(db, user, "list_orders", {}, pending=None, approved=False, approve_over_2000=False)
        assert listed["orders"][0]["order_id"] == placed["order_id"]
        cancelled = execute(db, user, "cancel_order", {"order_id": placed["order_id"]}, pending=None, approved=False, approve_over_2000=False)
        assert cancelled["ok"] and cancelled["order"]["status"] == "CANCELLED"
        blocked = execute(db, user, "cancel_order", {"order_id": placed["order_id"]}, pending=None, approved=False, approve_over_2000=False)
        assert blocked["error"] == "INVALID_TRANSITION"
