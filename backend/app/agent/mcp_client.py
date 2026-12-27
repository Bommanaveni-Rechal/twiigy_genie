from contextlib import asynccontextmanager

import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client


class MCPClient:
    def __init__(self, url: str, token: str):
        self.url = url
        self.token = token

    @asynccontextmanager
    async def session(self):
        async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {self.token}"}, timeout=30) as http:
            async with streamable_http_client(self.url, http_client=http) as (read, write):
                async with ClientSession(read, write) as client:
                    await client.initialize()
                    yield client

    async def list_tools(self):
        async with self.session() as client:
            return (await client.list_tools()).tools

    async def call(self, name: str, args: dict) -> tuple[bool, str, dict | None]:
        async with self.session() as client:
            result = await client.call_tool(name, args)
            text = "".join(getattr(block, "text", "") for block in result.content)
            return bool(result.is_error), text, result.structured_content
