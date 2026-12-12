"""Proves sense dades de treball ni cap clau de pagament."""

import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "backend")]
_sandbox = tempfile.TemporaryDirectory(prefix="tandem-", ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = "sqlite:///" + (Path(_sandbox.name) / "test.db").as_posix()
os.environ["OPENAI_API_KEY"] = ""


DEMO_PASSWORD = "tandem2027"


def login(client, usuari: str, contrasenya: str = DEMO_PASSWORD) -> dict[str, str]:
    """Inicia la sessió amb un compte de demostració i en retorna la capçalera."""
    r = client.post("/api/auth/login", json={"usuari": usuari, "contrasenya": contrasenya})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def pytest_sessionfinish(session, exitstatus):
    if "database.db" in sys.modules:
        from database import db

        for connection in db._connections.values():
            connection.close()
        db._connections.clear()
    _sandbox.cleanup()
