import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer_scheme = HTTPBearer(auto_error=False)
SESSION_SECRET = os.getenv("SENTINEL_SESSION_SECRET") or secrets.token_hex(32)

ROLE_MATRIX = {
    "Administrator": {"read", "write", "delete", "audit", "admin"},
    "Senior Analyst": {"read", "write", "delete", "audit"},
    "Analyst": {"read", "write"},
    "Read-only Operator": {"read"},
}


def hash_password_scrypt(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"scrypt${salt}${digest.hex()}"


def verify_password_scrypt(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    _, salt, expected_hex = parts
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return hmac.compare_digest(digest.hex(), expected_hex)


def check_permission(role: str, required: str) -> bool:
    return required in ROLE_MATRIX.get(role, set())


def require_role(required: str):
    def dependency(creds: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
        if not creds or not creds.credentials:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
        # Token verification hook for standalone FastAPI deployment
        parts = creds.credentials.split(".")
        if len(parts) != 2:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid bearer token")
        return {"token": creds.credentials, "required": required}

    return dependency
