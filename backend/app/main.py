import asyncio
import json
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from starlette.middleware.base import BaseHTTPMiddleware

from . import config
from .agent.gemini import get_client
from .agent.orchestrator import run_turn, trim_contents
from .agent.romanize import ReplyRomanizer, romanize_reply
from .api import bearer, current_user, get_db, profile_json, router
from .db import SessionLocal, engine, ensure_schema, utcnow
from .importer import import_dataset
from .mcp_server import mcp, mcp_app
from .models import Base, Conversation, Dish, Message, Restaurant, User
from .services import commerce


class SlashRewrite(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.scope.get("path") == "/mcp":
            request.scope["path"] = "/mcp/"
        return await call_next(request)


async def simulator_loop():
    while True:
        await asyncio.sleep(5)
        with SessionLocal() as db:
            commerce.advance_due(db, config.SIM_STEP_SECONDS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_schema()
    with SessionLocal() as db:
        import_dataset(db)
        _seed_demo(db)
    task = asyncio.create_task(simulator_loop()) if config.SIMULATOR else None
    async with mcp.session_manager.run():
        yield
    if task:
        task.cancel()


def _seed_demo(db):
    from .api import create_user
    from .models import User as UserModel
    if db.scalar(select(UserModel).where(UserModel.email == "veg@twiggy.dev")):
        return
    create_user(db, "Asha Rao", "veg@twiggy.dev", "TwiggyVeg#2026", "veg", "Bengaluru", ["peanut"], "12 MG Road", 400, user_id="u_veg_twiggy_demo01")
    create_user(db, "Kabir Shah", "jain@twiggy.dev", "TwiggyJain#2026", "jain", "Mumbai", [], "14 Linking Road", 500, user_id="u_jain_twiggy_demo1")


app = FastAPI(title="Twiggy Genie", lifespan=lifespan)
app.add_middleware(SlashRewrite)
app.add_middleware(
    CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"], allow_credentials=True,
)
app.include_router(router)


@app.get("/health")
def health():
    with SessionLocal() as db:
        restaurants = db.scalar(select(func.count()).select_from(Restaurant)) or 0
        dishes = db.scalar(select(func.count()).select_from(Dish)) or 0
    return {"status": "ok", "restaurants": restaurants, "dishes": dishes}


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = None
    confirm_order: bool = False
    approve_over_2000: bool = False
    language: str | None = None
    group_code: str | None = None


_CHAT_LOCKS: dict[str, float] = {}
_CHAT_HITS: dict[str, list[float]] = {}


def _rate_limited(user_id: str) -> bool:
    now = utcnow().timestamp()
    hits = [stamp for stamp in _CHAT_HITS.get(user_id, []) if now - stamp < 60]
    if len(hits) >= 20:
        _CHAT_HITS[user_id] = hits
        return True
    hits.append(now)
    _CHAT_HITS[user_id] = hits
    return False


@app.post("/api/chat")
async def chat(body: ChatIn, user: User = Depends(current_user), db=Depends(get_db)):
    if _rate_limited(user.id):
        raise HTTPException(429, {"error": "RATE_LIMITED"})
    if user.id in _CHAT_LOCKS:
        raise HTTPException(429, {"error": "CHAT_IN_PROGRESS"})
    conversation = db.get(Conversation, body.conversation_id) if body.conversation_id else None
    if body.conversation_id and (not conversation or conversation.user_id != user.id):
        raise HTTPException(404, {"error": "CONVERSATION_NOT_FOUND"})
    message = romanize_reply(body.message)
    if not conversation:
        conversation = Conversation(id=secrets.token_hex(8), user_id=user.id, title=message[:80], state={})
        db.add(conversation)
        db.commit()
    user_message = Message(conversation_id=conversation.id, role="user", content=message)
    db.add(user_message)
    db.commit()
    db.refresh(user_message)
    profile = profile_json(db, user)
    pending = conversation.pending_confirmation
    state = dict(conversation.state or {})
    contents = list(state.get("contents") or [])
    cart = commerce.view_cart(db, user)
    rewinds = dict(state.get("rewinds") or {})
    rewinds[str(user_message.id)] = {
        "cart": [{"dish_id": item["dish_id"], "quantity": item["quantity"]} for item in cart["items"]],
        "pending": pending,
        "contents": contents,
        "recommendations": state.get("recommendations") or [],
        "constraints": state.get("constraints"),
        "summary": state.get("summary"),
        "placed_after_message_id": state.get("placed_after_message_id"),
    }
    state["rewinds"] = rewinds
    conversation.state = state
    db.commit()
    gemini = get_client()
    user_id = user.id
    conversation_id = conversation.id
    user_message_id = user_message.id
    _CHAT_LOCKS[user_id] = utcnow().timestamp()

    async def stream():
        reply = []
        romanizer = ReplyRomanizer()
        new_pending = pending
        new_state = state
        new_contents = contents
        placed = False
        genie_message_id = None
        error_text = ""
        try:
            async for event in run_turn(
                message, user_id=user_id, profile=profile, pending=pending, contents=contents,
                state=state, gemini=gemini, confirm_button=body.confirm_order, approve_over_2000=body.approve_over_2000,
                language=body.language, group_code=body.group_code,
            ):
                if event["type"] == "text":
                    cleaned = romanizer.feed(event["text"])
                    if not cleaned:
                        continue
                    event = {**event, "text": cleaned}
                    reply.append(cleaned)
                if event["type"] == "pending":
                    new_pending = event.get("confirmation_id")
                if event["type"] == "state":
                    leftover = romanizer.flush()
                    if leftover:
                        reply.append(leftover)
                        yield f"event: text\ndata: {json.dumps({'type': 'text', 'text': leftover})}\n\n"
                    new_contents = trim_contents(event.get("contents") or [])
                    new_state = event.get("state") or new_state
                    new_pending = event.get("pending", new_pending)
                    continue
                if event["type"] == "order_placed":
                    placed = True
                    event = {**event, "track": True}
                if event["type"] == "error":
                    error_text = event.get("message") or "Genie hit a problem. Please try again."
                yield f"event: {event['type']}\ndata: {json.dumps(event, default=str)}\n\n"
            leftover = romanizer.flush()
            if leftover:
                reply.append(leftover)
                yield f"event: text\ndata: {json.dumps({'type': 'text', 'text': leftover})}\n\n"
            with SessionLocal() as write:
                row = write.get(Conversation, conversation_id)
                row.pending_confirmation = new_pending
                saved = {**new_state, "contents": _serialize_contents(new_contents), "rewinds": rewinds}
                if placed:
                    saved["placed_after_message_id"] = user_message_id
                row.state = saved
                row.updated_at = utcnow()
                saved_reply = " ".join(reply).strip() or error_text or "Genie could not reply. Please try again."
                genie_message = Message(conversation_id=row.id, role="genie", content=saved_reply[:8000])
                write.add(genie_message)
                write.commit()
                write.refresh(genie_message)
                genie_message_id = genie_message.id
            yield f"event: done\ndata: {json.dumps({'type': 'done', 'conversation_id': conversation_id, 'user_message_id': user_message_id, 'genie_message_id': genie_message_id})}\n\n"
        except Exception:
            error_text = "Genie hit a problem. Please try again."
            yield 'event: error\ndata: {"type": "error", "message": "Genie hit a problem. Please try again."}\n\n'
            try:
                with SessionLocal() as write:
                    row = write.get(Conversation, conversation_id)
                    if row:
                        write.add(Message(conversation_id=row.id, role="genie", content=error_text))
                        write.commit()
            except Exception:
                pass
        finally:
            _CHAT_LOCKS.pop(user_id, None)

    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


def _serialize_contents(contents: list) -> list:
    out = []
    for item in contents:
        if hasattr(item, "model_dump"):
            out.append(item.model_dump(exclude_none=True, mode="json"))
        elif isinstance(item, dict):
            out.append(item)
    return out


@app.get("/api/orders/{order_id}/stream")
async def order_stream(order_id: str, user: User = Depends(current_user)):
    async def stream():
        last = None
        for _ in range(40):
            with SessionLocal() as db:
                live = db.get(User, user.id)
                try:
                    order = commerce.order_json(commerce.get_order(db, live, order_id))
                except Exception:
                    yield 'event: error\ndata: {"type": "error"}\n\n'
                    return
            if order["status"] != last:
                last = order["status"]
                yield f"event: status\ndata: {json.dumps(order)}\n\n"
            if order["status"] in {"DELIVERED", "CANCELLED"}:
                return
            await asyncio.sleep(4)
    return StreamingResponse(stream(), media_type="text/event-stream")


app.mount("/mcp", mcp_app)
