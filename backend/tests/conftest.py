import os
import socket
import tempfile
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn

_ENV = Path(__file__).resolve().parents[2] / ".env"
if _ENV.exists():
    for _line in _ENV.read_text(encoding="utf-8").splitlines():
        _line = _line.strip()
        if not _line or _line.startswith("#") or "=" not in _line:
            continue
        _key, _value = _line.split("=", 1)
        os.environ.setdefault(_key.strip(), _value.strip())

os.environ["SIMULATOR"] = "0"
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mkdtemp().replace("\\", "/") + "/test.db"
os.environ["TWIGGY_LIVE_GEMINI_KEY"] = os.environ.get("GEMINI_API_KEY") or os.environ.get("LLM_API_KEY") or ""
os.environ["TWIGGY_LIVE_GEMINI_MODEL"] = os.environ.get("GEMINI_MODEL") or os.environ.get("LLM_MODEL") or "gemini-3.8-flash"
os.environ["GEMINI_API_KEY"] = ""
os.environ["LLM_API_KEY"] = ""

from app.db import SessionLocal, engine, ensure_schema
from app.importer import import_dataset
from app.main import app


@pytest.fixture(scope="session")
def url():
    ensure_schema()
    with SessionLocal() as db:
        import_dataset(db)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    os.environ["MCP_INTERNAL_URL"] = f"http://127.0.0.1:{port}/mcp"
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 25
    while not server.started:
        assert thread.is_alive() and time.time() < deadline, "server failed to start"
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(5)


@pytest.fixture
def client(url):
    with httpx.Client(base_url=url, timeout=30) as session:
        yield session


@pytest.fixture
def make_user(client):
    def factory(diet="veg", allergens=(), city="Pune", budget=None):
        response = client.post("/api/eval/token", json={
            "diet": diet, "allergens": list(allergens), "city": city, "budget": budget,
        })
        assert response.status_code == 200, response.text
        return {"Authorization": "Bearer " + response.json()["token"]}
    return factory
