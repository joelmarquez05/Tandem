"""Configuració del servidor, llegida de variables d'entorn amb valors per defecte locals."""

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
REPO_DIR = BACKEND_DIR.parent

# Dades sintètiques del repte. No formen part del repositori.
DATA_DIR = Path(os.environ.get("TRIALFLOW_DATA_DIR", REPO_DIR / "PROJECT_CONTEXT" / "02_Dades"))

# Configuració estructurada de les regles de cada protocol.
PROTOCOLS_DIR = Path(os.environ.get("TRIALFLOW_PROTOCOLS_DIR", BACKEND_DIR / "protocols"))


def _sqlite_path(url: str) -> Path:
    if not url.startswith("sqlite:///"):
        raise ValueError("Només s'admet DATABASE_URL de tipus sqlite:/// en aquest prototip")
    path = Path(url.removeprefix("sqlite:///"))
    return path if path.is_absolute() else REPO_DIR / path


DATABASE_PATH = _sqlite_path(os.environ.get("DATABASE_URL") or "sqlite:///backend/data/trialflow.db")

TIMEZONE = "Europe/Madrid"

# Temps màxim de càlcul del solver per participant i estratègia (segons).
SOLVER_TIME_LIMIT_S = float(os.environ.get("TRIALFLOW_SOLVER_TIME_LIMIT", "4"))

CORS_ORIGINS = [o.strip() for o in os.environ.get("TRIALFLOW_CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
