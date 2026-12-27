import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "dataset"


def load_env() -> None:
    path = ROOT / ".env"
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


load_env()

def _origin(value: str) -> str:
    value = value.strip().rstrip("/")
    if value and "://" not in value:
        value = "https://" + value
    return value


DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(ROOT / 'twiggy.db').as_posix()}")
JWT_SECRET = os.getenv("JWT_SECRET", "dev-only-secret-change-me-0123456789abcdef")
CORS_ORIGINS = [_origin(o) for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
PUBLIC_URL = (os.getenv("PUBLIC_URL") or os.getenv("RENDER_EXTERNAL_URL") or "http://localhost:8000").rstrip("/")
MCP_INTERNAL_URL = os.getenv("MCP_INTERNAL_URL") or f"http://127.0.0.1:{os.getenv('PORT', '8000')}/mcp"
SIMULATOR = os.getenv("SIMULATOR", "1") == "1"
SIM_STEP_SECONDS = int(os.getenv("SIM_STEP_SECONDS", "20"))
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "") or os.getenv("LLM_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "") or os.getenv("LLM_MODEL", "") or "gemini-3.8-flash"
GEMINI_TIMEOUT_MS = int(os.getenv("GEMINI_TIMEOUT_MS", "45000"))
LLM_PROVIDER = "gemini"
LLM_API_KEY = GEMINI_API_KEY
LLM_MODEL = GEMINI_MODEL
LLM_BASE_URL = ""
