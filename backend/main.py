"""Punt d'entrada de l'API de TrialFlow.

Arrencada local:  cd backend && uv run uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import router
from config import CORS_ORIGINS
from database import db


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.connect()
    if not db.all("studies"):
        from services.importer import import_study

        import_study()
    yield


app = FastAPI(title="TrialFlow API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
app.include_router(router)


@app.get("/salut")
def health():
    return {"estat": "ok"}
