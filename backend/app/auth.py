import hashlib
import hmac
import secrets
from datetime import timedelta

import jwt

from . import config
from .db import utcnow


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()
    return f"{salt.hex()}:{digest}"


def verify_password(password: str, stored: str) -> bool:
    salt, digest = stored.split(":")
    check = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()
    return hmac.compare_digest(check, digest)


def make_token(user_id: str, days: int = 7) -> str:
    return jwt.encode({"sub": user_id, "exp": utcnow() + timedelta(days=days)}, config.JWT_SECRET, algorithm="HS256")


def read_token(token: str) -> str | None:
    try:
        return jwt.decode(token, config.JWT_SECRET, algorithms=["HS256"])["sub"]
    except jwt.PyJWTError:
        return None
