"""OpenStreetMap Nominatim lookup for delivery addresses."""
from __future__ import annotations

import threading
import time

import httpx

from ..dataset import CITIES

NOMINATIM = "https://nominatim.openstreetmap.org"
HEADERS = {"User-Agent": "TwiggyGenie/1.0 (delivery address lookup)", "Accept-Language": "en"}
CITY_ALIASES = {
    "bangalore": "Bengaluru",
    "bengaluru": "Bengaluru",
    "mumbai": "Mumbai",
    "bombay": "Mumbai",
    "delhi": "Delhi",
    "new delhi": "Delhi",
    "hyderabad": "Hyderabad",
    "chennai": "Chennai",
    "madras": "Chennai",
    "pune": "Pune",
}

_lock = threading.Lock()
_last_call = 0.0


def canonical_city(value: str | None) -> str | None:
    if not value:
        return None
    key = value.strip().lower()
    city = CITY_ALIASES.get(key)
    return city if city in CITIES else None


def _wait() -> None:
    global _last_call
    with _lock:
        gap = 1.05 - (time.monotonic() - _last_call)
        if gap > 0:
            time.sleep(gap)
        _last_call = time.monotonic()


def _get(path: str, params: dict) -> dict | list:
    _wait()
    with httpx.Client(timeout=12.0, headers=HEADERS) as client:
        response = client.get(NOMINATIM + path, params=params)
        response.raise_for_status()
        return response.json()


def _city_from_address(address: dict) -> str | None:
    for key in ("city", "town", "village", "municipality", "county", "state_district", "state"):
        city = canonical_city(address.get(key))
        if city:
            return city
    return None


def format_address(item: dict) -> str:
    address = item.get("address") or {}
    name = (item.get("name") or address.get("amenity") or address.get("building") or address.get("railway") or "").strip()
    street = " ".join(part for part in (address.get("house_number"), address.get("road")) if part)
    area = address.get("neighbourhood") or address.get("suburb") or address.get("residential") or address.get("quarter")
    city = _city_from_address(address) or address.get("city") or address.get("town")
    parts = []
    for part in (name, street, area, city):
        if part and part not in parts:
            parts.append(part)
    return ", ".join(parts) or (item.get("display_name") or "").strip()


def place_from_item(item: dict) -> dict:
    address = item.get("address") or {}
    return {
        "label": format_address(item) or item.get("display_name") or "",
        "display_name": item.get("display_name") or "",
        "latitude": float(item["lat"]),
        "longitude": float(item["lon"]),
        "city": _city_from_address(address),
    }


def search(query: str, city: str | None = None, limit: int = 6) -> list[dict]:
    needle = query.strip()
    if len(needle) < 3:
        return []
    params = {
        "q": f"{needle}, {city}" if city and city.lower() not in needle.lower() else needle,
        "format": "jsonv2",
        "addressdetails": 1,
        "countrycodes": "in",
        "limit": max(1, min(limit, 8)),
    }
    rows = _get("/search", params)
    if not isinstance(rows, list):
        return []
    return [place_from_item(row) for row in rows if row.get("lat") and row.get("lon")]


def reverse(latitude: float, longitude: float) -> dict:
    item = _get("/reverse", {
        "lat": latitude,
        "lon": longitude,
        "format": "jsonv2",
        "addressdetails": 1,
        "zoom": 18,
    })
    if not isinstance(item, dict) or item.get("error"):
        return {
            "label": f"{latitude:.5f}, {longitude:.5f}",
            "display_name": "",
            "latitude": latitude,
            "longitude": longitude,
            "city": None,
        }
    place = place_from_item({**item, "lat": item.get("lat", latitude), "lon": item.get("lon", longitude)})
    place["latitude"] = latitude
    place["longitude"] = longitude
    return place
