from app.services import geo


def test_format_address_keeps_place_name():
    label = geo.format_address({
        "name": "Bandra Station",
        "display_name": "Bandra Station, Khar, Mumbai, India",
        "address": {"suburb": "Khar", "city": "Mumbai"},
    })
    assert label == "Bandra Station, Khar, Mumbai"


def test_geo_search_and_reverse(client, make_user, monkeypatch):
    headers = make_user("veg", [], "Bengaluru", 400)
    monkeypatch.setattr(geo, "search", lambda query, city=None, limit=6: [{
        "label": "Church Street, Bengaluru",
        "display_name": "Church Street, Bengaluru, Karnataka, India",
        "latitude": 12.975,
        "longitude": 77.605,
        "city": "Bengaluru",
    }])
    monkeypatch.setattr(geo, "reverse", lambda latitude, longitude: {
        "label": "Church Street, Bengaluru",
        "display_name": "Church Street, Bengaluru, Karnataka, India",
        "latitude": latitude,
        "longitude": longitude,
        "city": "Bengaluru",
    })
    found = client.get("/api/geo/search", params={"q": "Church Street", "city": "Bengaluru"}, headers=headers)
    assert found.status_code == 200
    assert found.json()["results"][0]["city"] == "Bengaluru"
    pinned = client.get("/api/geo/reverse", params={"lat": 12.975, "lng": 77.605}, headers=headers)
    assert pinned.status_code == 200
    assert pinned.json()["label"] == "Church Street, Bengaluru"
    assert client.get("/api/geo/search", params={"q": "Church Street"}).status_code == 401
