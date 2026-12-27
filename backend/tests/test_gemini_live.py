import asyncio
import os

import pytest

from app.agent.gemini import GeminiClient

LIVE_KEY = os.environ.get("TWIGGY_LIVE_GEMINI_KEY", "")
MODEL = os.environ.get("TWIGGY_LIVE_GEMINI_MODEL") or os.environ.get("GEMINI_MODEL") or "gemini-3.8-flash"


pytestmark = pytest.mark.skipif(not LIVE_KEY, reason="GEMINI_API_KEY is not set for live Gemini tests")


def test_live_gemini_connectivity_and_function_calling():
    async def run():
        client = GeminiClient(LIVE_KEY, MODEL, 45000)
        info = await client.verify_model()
        assert info["model"] == MODEL
        reply = await client.complete([
            {"role": "user", "parts": [{"text": "Find spicy vegetarian food under 300 rupees. Call search_menu_items."}]},
        ])
        assert reply["tool_calls"], "Live Gemini did not return a function call"
        assert reply["tool_calls"][0]["name"] in {"search_menu_items", "search_restaurants", "get_user_preferences"}
    asyncio.run(run())
