import asyncio

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
import httpx2

from tests.test_api import safe

TOOLS = {
    "search_restaurants", "get_menu", "add_to_cart", "view_cart",
    "preview_order", "place_order", "track_order", "cancel_order",
}


def run(base, token, fn):
    async def go():
        async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {token}"}, timeout=30) as http:
            async with streamable_http_client(base + "/mcp", http_client=http) as (read, write):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    return await fn(session)
    return asyncio.run(go())


def token_of(headers):
    return headers["Authorization"].split()[1]


def test_mcp_requires_bearer(url):
    assert httpx.post(url + "/mcp", json={}).status_code == 401
    assert httpx.post(url + "/mcp", json={}, headers={"Authorization": "Bearer invalid-token"}).status_code == 401


def test_eight_tools_have_schemas(url, make_user):
    async def fn(session):
        return (await session.list_tools()).tools
    tools = run(url, token_of(make_user()), fn)
    assert {tool.name for tool in tools} == TOOLS
    assert all(tool.input_schema and tool.output_schema for tool in tools)


def test_mcp_order_flow(url, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 500)
    dish = safe()

    async def fn(session):
        menu = await session.call_tool("get_menu", {"restaurant_id": "R001"})
        assert not menu.is_error and menu.structured_content["restaurant"]["id"] == "R001"
        added = await session.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 1})
        assert not added.is_error
        preview = await session.call_tool("preview_order", {})
        assert not preview.is_error
        confirmation = preview.structured_content["confirmation_id"]
        placed = await session.call_tool("place_order", {"confirmation_id": confirmation})
        assert not placed.is_error and placed.structured_content["status"] == "PLACED"
        replay = await session.call_tool("place_order", {"confirmation_id": confirmation})
        assert replay.is_error and "CONFIRMATION_USED" in replay.content[0].text
        tracked = await session.call_tool("track_order", {"order_id": placed.structured_content["order_id"]})
        assert tracked.structured_content["status"] == "PLACED"
        cancelled = await session.call_tool("cancel_order", {"order_id": placed.structured_content["order_id"]})
        assert cancelled.structured_content["status"] == "CANCELLED"
        missing = await session.call_tool("place_order", {"confirmation_id": "not-a-real-id"})
        assert missing.is_error
    run(url, token_of(headers), fn)


def test_mcp_search_respects_profile(url, make_user):
    headers = make_user("veg", ["peanut"], "Pune", 400)

    async def fn(session):
        found = await session.call_tool("search_restaurants", {"query": "dosa", "budget": 400})
        assert not found.is_error
        restaurants = found.structured_content["restaurants"]
        assert restaurants
        for restaurant in restaurants:
            assert restaurant["id"] and restaurant["name"] and restaurant["cuisine"]
            assert restaurant["is_open"] is True
            for dish in restaurant["dishes"]:
                assert dish["id"] and dish["name"]
                assert dish["veg_type"] == "veg"
                assert "peanut" not in dish["allergens"]
                assert dish["price"] <= 400
                assert "eta_minutes" in dish
        peanut = await session.call_tool("search_restaurants", {"query": "Peanut Chikki"})
        names = [dish["name"] for restaurant in peanut.structured_content["restaurants"] for dish in restaurant["dishes"]]
        assert not any("peanut" in name.lower() for name in names)
    run(url, token_of(headers), fn)


def test_mcp_cart_enforces_diet_allergen_budget_and_quantity(url, make_user):
    from tests.test_api import find, safe
    headers = make_user("veg", ["peanut"], "Pune", 300)
    chicken = find(veg=lambda d: d["veg_type"] == "nonveg")
    peanut = find(veg=lambda d: d["veg_type"] == "veg", nut=lambda d: "peanut" in d["allergens"])
    dish = safe()

    async def fn(session):
        diet = await session.call_tool("add_to_cart", {"dish_id": chicken["id"], "quantity": 1})
        assert diet.is_error and "DIET" in diet.content[0].text
        blocked = await session.call_tool("add_to_cart", {"dish_id": peanut["id"], "quantity": 1})
        assert blocked.is_error and "ALLERGEN" in blocked.content[0].text
        bad_qty = await session.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 0})
        assert bad_qty.is_error and "QUANTITY" in bad_qty.content[0].text
        added = await session.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 1})
        assert not added.is_error and added.structured_content["cart"]["items"]
        over = await session.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 5})
        assert not over.is_error and over.structured_content["cart"]["validation"] == "OVER_BUDGET"
        preview = await session.call_tool("preview_order", {})
        assert preview.is_error and "OVER_BUDGET" in preview.content[0].text
    run(url, token_of(headers), fn)


def test_mcp_preview_does_not_place_and_users_are_isolated(url, make_user, client):
    from tests.test_api import safe
    first = make_user("veg", [], "Pune", 500)
    second = make_user("veg", [], "Pune", 500)
    dish = safe()

    async def owner(session):
        added = await session.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 1})
        assert not added.is_error
        preview = await session.call_tool("preview_order", {})
        assert not preview.is_error
        assert preview.structured_content["confirmation_id"]
        assert preview.structured_content["delivery_address"]
        return preview.structured_content["confirmation_id"]

    confirmation = run(url, token_of(first), owner)
    assert client.get("/api/orders", headers=first).json() == []

    async def stranger(session):
        cart = await session.call_tool("view_cart", {})
        assert cart.structured_content["items"] == []
        stolen = await session.call_tool("place_order", {"confirmation_id": confirmation})
        assert stolen.is_error and "CONFIRMATION_NOT_FOUND" in stolen.content[0].text
        preview = await session.call_tool("preview_order", {})
        assert preview.is_error
    run(url, token_of(second), stranger)
    assert client.get("/api/orders", headers=second).json() == []
