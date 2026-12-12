"""Inici de sessió i sessions de l'API.

- Els comptes són a `backend/usuaris.json`, amb la contrasenya resumida amb scrypt i sal pròpia.
- Cada sessió és un testimoni aleatori; el servidor només en guarda el resum SHA-256, de manera
  que una còpia de la base de dades no permet fer-se passar per ningú.
- La identitat de cada petició surt de la sessió, mai de capçaleres que envia el navegador.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
from contextvars import ContextVar
from pathlib import Path
from typing import Any

from config import BACKEND_DIR, DATABASE_PATH

USERS_PATH = Path(os.environ.get("TRIALFLOW_USERS_FILE", BACKEND_DIR / "usuaris.json"))
SESSIONS_PATH = DATABASE_PATH.with_name(f"{DATABASE_PATH.stem}-sessions{DATABASE_PATH.suffix}")
SESSION_HOURS = float(os.environ.get("TRIALFLOW_SESSION_HOURS", "12"))
# Els comptes de demostració es mostren a la pantalla d'accés. Desactiva-ho fora de la hackató.
DEMO_ACCOUNTS = os.environ.get("TRIALFLOW_DEMO_ACCOUNTS", "1") != "0"
DEMO_PASSWORD = os.environ.get("TRIALFLOW_DEMO_PASSWORD", "tandem2027")

MAX_FAILURES = 5
LOCK_SECONDS = 10 * 60
PUBLIC_FIELDS = ("usuari", "nom", "rol", "descripcio", "seccio", "professional_rol", "participant_id", "estudi")

CURRENT_USER: ContextVar[dict[str, Any] | None] = ContextVar("current_user", default=None)

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None
_failures: dict[str, list[float]] = {}
_users_cache: tuple[float, dict[str, dict[str, Any]]] | None = None


# --- Contrasenyes ---------------------------------------------------------------------
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${salt.hex()}${digest.hex()}"


def _check(password: str, stored: str) -> bool:
    try:
        kind, n, r, p, salt, digest = stored.split("$")
        if kind != "scrypt":
            return False
        got = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=len(digest) // 2)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got.hex(), digest)


# Resum fictici per igualar el temps de resposta quan l'usuari no existeix
_DUMMY = hash_password(secrets.token_hex(8))


# --- Comptes --------------------------------------------------------------------------
def users() -> dict[str, dict[str, Any]]:
    """Comptes indexats per usuari. Es rellegeixen si el fitxer canvia."""
    global _users_cache
    mtime = USERS_PATH.stat().st_mtime if USERS_PATH.exists() else 0.0
    if _users_cache is None or _users_cache[0] != mtime:
        data = json.loads(USERS_PATH.read_text(encoding="utf-8")) if mtime else {"usuaris": []}
        _users_cache = (mtime, {u["usuari"].lower(): u for u in data["usuaris"]})
    return _users_cache[1]


def public(user: dict[str, Any]) -> dict[str, Any]:
    return {k: user[k] for k in PUBLIC_FIELDS if user.get(k) is not None}


def demo_accounts() -> dict[str, Any] | None:
    if not DEMO_ACCOUNTS:
        return None
    return {
        "contrasenya": DEMO_PASSWORD,
        "comptes": [public(u) for u in users().values() if u.get("demo")],
    }


# --- Sessions -------------------------------------------------------------------------
def _db() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        SESSIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(SESSIONS_PATH, check_same_thread=False, isolation_level=None)
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute(
            "CREATE TABLE IF NOT EXISTS sessions ("
            " id TEXT PRIMARY KEY, usuari TEXT NOT NULL, creada REAL NOT NULL, expira REAL NOT NULL)"
        )
    return _conn


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class LoginError(Exception):
    def __init__(self, message: str, status: int = 401):
        super().__init__(message)
        self.status = status


def login(username: str, password: str) -> dict[str, Any]:
    key = (username or "").strip().lower()
    now = time.time()
    with _lock:
        recent = [t for t in _failures.get(key, []) if now - t < LOCK_SECONDS]
        _failures[key] = recent
        if len(recent) >= MAX_FAILURES:
            wait = int((LOCK_SECONDS - (now - recent[0])) // 60) + 1
            raise LoginError(f"Massa intents fallits. Torna-ho a provar d'aquí a {wait} min.", 429)
    user = users().get(key)
    ok = _check(password or "", user["hash"] if user else _DUMMY) and bool(user) and user.get("actiu", True)
    if not ok:
        with _lock:
            _failures.setdefault(key, []).append(now)
        raise LoginError("L'usuari o la contrasenya no són correctes.")
    with _lock:
        _failures.pop(key, None)
        token = secrets.token_urlsafe(32)
        expires = now + SESSION_HOURS * 3600
        db = _db()
        db.execute("DELETE FROM sessions WHERE expira < ?", (now,))
        db.execute("INSERT INTO sessions VALUES (?, ?, ?, ?)", (_digest(token), user["usuari"].lower(), now, expires))
    return {"token": token, "expira": int(expires * 1000), "usuari": public(user)}


def user_for_token(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    with _lock:
        row = _db().execute("SELECT usuari, expira FROM sessions WHERE id = ?", (_digest(token),)).fetchone()
    if not row or row[1] < time.time():
        return None
    user = users().get(row[0])
    if not user or not user.get("actiu", True):
        return None
    return user


def logout(token: str | None) -> None:
    if token:
        with _lock:
            _db().execute("DELETE FROM sessions WHERE id = ?", (_digest(token),))


def bearer(header: str | None) -> str | None:
    if header and header[:7].lower() == "bearer ":
        return header[7:].strip() or None
    return None
