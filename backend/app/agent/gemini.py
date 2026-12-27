"""Official Google Gen AI client. Keys stay on the server."""
import asyncio
import logging

from google import genai
from google.genai import types
from google.genai.errors import APIError, ClientError, ServerError

from .. import config
from .declarations import DECLARATIONS
from .prompt import SYSTEM

log = logging.getLogger("twiggy.gemini")
_override = None
RETRYABLE = {429, 500, 502, 503, 504}


class GeminiError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def set_override(client) -> None:
    global _override
    _override = client


def configured() -> bool:
    return bool(_override or (config.GEMINI_API_KEY and config.GEMINI_MODEL))


def get_client():
    if _override is not None:
        return _override
    if not configured():
        return None
    return GeminiClient(config.GEMINI_API_KEY, config.GEMINI_MODEL, config.GEMINI_TIMEOUT_MS)


def tool_config() -> types.GenerateContentConfig:
    declarations = [
        types.FunctionDeclaration(
            name=item["name"],
            description=item["description"],
            parameters_json_schema=item["parameters_json_schema"],
        )
        for item in DECLARATIONS
    ]
    return types.GenerateContentConfig(
        system_instruction=SYSTEM,
        tools=[types.Tool(function_declarations=declarations)],
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        temperature=0.2,
    )


class GeminiClient:
    def __init__(self, key: str, model: str, timeout_ms: int):
        self.model = model
        self.timeout = max(timeout_ms, 1000) / 1000
        self.client = genai.Client(
            api_key=key,
            http_options=types.HttpOptions(timeout=timeout_ms),
        )
        self.config = tool_config()

    async def complete_text(self, prompt: str, max_output_tokens: int = 40) -> str:
        response = await asyncio.wait_for(
            self.client.aio.models.generate_content(
                model=self.model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.8,
                    max_output_tokens=max_output_tokens,
                    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                ),
            ),
            timeout=min(self.timeout, 8),
        )
        return (response.text or "").strip()

    async def verify_model(self) -> dict:
        info = await self.client.aio.models.get(model=self.model)
        return {"name": getattr(info, "name", self.model), "model": self.model}

    async def complete(self, contents: list) -> dict:
        last_error = None
        for attempt in range(3):
            try:
                response = await asyncio.wait_for(
                    self.client.aio.models.generate_content(model=self.model, contents=contents, config=self.config),
                    timeout=self.timeout,
                )
                return _parse(response)
            except Exception as exc:
                last_error = exc
                if not _retryable(exc) or attempt == 2:
                    raise _wrap(exc) from None
                log.warning("gemini retry attempt=%s code=%s", attempt + 1, type(exc).__name__)
                await asyncio.sleep(4.0 * (2 ** attempt) if getattr(exc, "code", None) == 429 else 0.5 * (2 ** attempt))
        raise _wrap(last_error)

    async def stream(self, contents: list):
        last_error = None
        for attempt in range(3):
            try:
                parts, text, calls, content, last_chunk = [], "", [], None, None
                stream = await self.client.aio.models.generate_content_stream(
                    model=self.model, contents=contents, config=self.config,
                )
                async for chunk in stream:
                    last_chunk = chunk
                    candidate = (chunk.candidates or [None])[0]
                    if candidate and candidate.content:
                        content = candidate.content
                        if candidate.content.parts:
                            parts = list(candidate.content.parts)
                    if chunk.function_calls:
                        calls = list(chunk.function_calls)
                    delta = chunk.text or ""
                    if delta and not calls:
                        text += delta
                        yield {"type": "text_delta", "text": delta}
                yield {
                    "type": "final", "text": text, "tool_calls": [_call(call) for call in calls],
                    "content": content or _content_from_parts(parts, text, calls),
                    "usage": _usage(last_chunk),
                }
                return
            except Exception as exc:
                last_error = exc
                if not _retryable(exc) or attempt == 2:
                    raise _wrap(exc) from None
                log.warning("gemini stream retry attempt=%s code=%s", attempt + 1, type(exc).__name__)
                await asyncio.sleep(4.0 * (2 ** attempt) if getattr(exc, "code", None) == 429 else 0.5 * (2 ** attempt))
        raise _wrap(last_error)


def function_response_content(results: list[dict]):
    parts = [
        types.Part.from_function_response(name=item["name"], response=item["response"])
        for item in results
    ]
    return types.Content(role="tool", parts=parts)


def user_content(text: str):
    return types.Content(role="user", parts=[types.Part.from_text(text=text)])


def _usage(payload) -> dict | None:
    meta = getattr(payload, "usage_metadata", None)
    if meta is None:
        return None
    prompt = getattr(meta, "prompt_token_count", None)
    output = getattr(meta, "candidates_token_count", None) or getattr(meta, "response_token_count", None)
    total = getattr(meta, "total_token_count", None)
    if prompt is None and output is None and total is None:
        return None
    return {"input_tokens": prompt, "output_tokens": output, "total_tokens": total}


def _parse(response) -> dict:
    candidate = (response.candidates or [None])[0]
    content = candidate.content if candidate else None
    calls = [_call(call) for call in (response.function_calls or [])]
    return {"text": response.text or "", "tool_calls": calls, "content": content, "usage": _usage(response)}


def _call(call) -> dict:
    args = dict(getattr(call, "args", None) or {})
    return {"id": getattr(call, "id", None) or getattr(call, "name", ""), "name": call.name, "args": args}


def _content_from_parts(parts, text, calls):
    if parts:
        return types.Content(role="model", parts=parts)
    built = []
    if text:
        built.append(types.Part.from_text(text=text))
    for call in calls:
        built.append(types.Part.from_function_call(name=call.name, args=dict(call.args or {})))
    return types.Content(role="model", parts=built or [types.Part.from_text(text="")])


def _retryable(exc: Exception) -> bool:
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return True
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code in RETRYABLE:
        return True
    if isinstance(exc, ServerError):
        return True
    if isinstance(exc, ClientError) and getattr(exc, "code", None) == 429:
        return True
    if isinstance(exc, APIError) and getattr(exc, "code", None) in RETRYABLE:
        return True
    return False


def _wrap(exc: Exception) -> GeminiError:
    if isinstance(exc, GeminiError):
        return exc
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return GeminiError("GEMINI_TIMEOUT", "Gemini took too long to respond.")
    code = getattr(exc, "code", None)
    if code == 429:
        return GeminiError("GEMINI_RATE_LIMIT", "Gemini is rate limited. Please try again shortly.")
    log.warning("gemini error type=%s", type(exc).__name__)
    return GeminiError("GEMINI_ERROR", "Genie could not reach Gemini. Please try again.")
