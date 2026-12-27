import json
from dataclasses import dataclass, field

import httpx

from .. import config


@dataclass
class ToolCall:
    id: str
    name: str
    args: dict


@dataclass
class Reply:
    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)
    usage: dict = field(default_factory=dict)


class OpenAICompat:
    def __init__(self, key: str, model: str, base: str):
        self.key = key
        self.model = model
        self.base = base.rstrip("/")

    def _messages(self, system: str, messages: list) -> list:
        out = [{"role": "system", "content": system}]
        for message in messages:
            if isinstance(message["content"], str):
                out.append(message)
                continue
            if message["role"] == "assistant":
                calls = [{
                    "id": block["id"], "type": "function",
                    "function": {"name": block["name"], "arguments": json.dumps(block["input"])},
                } for block in message["content"] if block["type"] == "tool_use"]
                text = "".join(block["text"] for block in message["content"] if block["type"] == "text") or None
                out.append({"role": "assistant", "content": text, **({"tool_calls": calls} if calls else {})})
            else:
                out.extend({"role": "tool", "tool_call_id": block["tool_use_id"], "content": block["content"]} for block in message["content"])
        return out

    async def complete(self, system: str, messages: list, tools: list) -> Reply:
        body = {
            "model": self.model,
            "messages": self._messages(system, messages),
            "tools": [{"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.input_schema}} for t in tools],
        }
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                f"{self.base}/chat/completions", json=body, headers={"Authorization": f"Bearer {self.key}"},
            )
        response.raise_for_status()
        data = response.json()
        message = data["choices"][0]["message"]
        usage = data.get("usage") or {}
        return Reply(
            message.get("content") or "",
            [ToolCall(call["id"], call["function"]["name"], json.loads(call["function"]["arguments"] or "{}")) for call in message.get("tool_calls") or []],
            {"input_tokens": usage.get("prompt_tokens", 0), "output_tokens": usage.get("completion_tokens", 0)},
        )


def get_model():
    if not config.LLM_API_KEY or not config.LLM_MODEL:
        return None
    base = config.LLM_BASE_URL
    if config.LLM_PROVIDER == "gemini" and not base:
        base = "https://generativelanguage.googleapis.com/v1beta/openai"
    if config.LLM_PROVIDER == "openai" and not base:
        base = "https://api.openai.com/v1"
    return OpenAICompat(config.LLM_API_KEY, config.LLM_MODEL, base or "https://api.openai.com/v1")
