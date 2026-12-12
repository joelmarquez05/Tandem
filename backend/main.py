"""Punt d'entrada de l'API de TrialFlow.

Arrencada local:  cd backend && uv run uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from ai.integration import router as ai_router
from api.routes import router
from config import ACTIVE_STUDY, CORS_ORIGINS, DEFAULT_STUDY, STUDIES
from database import db
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse


@asynccontextmanager
async def lifespan(_: FastAPI):
    from services.importer import import_study

    for key in STUDIES:
        token = ACTIVE_STUDY.set(key)
        try:
            if not db.all("studies"):
                with db.transaction():
                    import_study()
        finally:
            ACTIVE_STUDY.reset(token)
    yield


app = FastAPI(title="Tàndem API", version="0.2.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    return JSONResponse(
        {"detail": "Revisa els camps obligatoris i el format de les dades."}, 422
    )


@app.middleware("http")
async def select_study(request: Request, call_next):
    key = request.headers.get("X-Estudi", DEFAULT_STUDY)
    if key not in STUDIES:
        return JSONResponse({"detail": "Estudi desconegut."}, 404)
    path = request.url.path
    role = request.headers.get("X-Rol", "coordinacio")
    if role == "participant" and path.startswith("/api/"):
        allowed = path.startswith("/api/portal/") or (
            request.method == "POST"
            and (
                path == "/api/sollicituds"
                or (path.startswith("/api/cites/") and path.endswith("/confirmar"))
            )
        )
        if not allowed or not request.headers.get("X-Participant"):
            return JSONResponse({"detail": "Aquest rol només té accés al portal."}, 403)
    if path.startswith("/api/ai/") and role != "coordinacio":
        return JSONResponse({"detail": "Accés restringit a coordinació."}, 403)
    if (path.startswith("/api/ai/") or path.endswith("/esborrany")) and (
        (
            request.headers.get("origin")
            and request.headers["origin"] not in CORS_ORIGINS
        )
        or (
            request.method == "POST"
            and request.headers.get("content-type", "").split(";")[0]
            != "application/json"
        )
    ):
        return JSONResponse({"detail": "Origen o format de la petició no admès."}, 403)
    token = ACTIVE_STUDY.set(key)
    try:
        return await call_next(request)
    finally:
        ACTIVE_STUDY.reset(token)


@app.get("/api/cataleg")
def catalog():
    return [
        {"id": s["id"], "nom": s["nom"], "origen": s["origen"]}
        for s in STUDIES.values()
    ]


app.add_middleware(
    CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"]
)
app.include_router(router)
app.include_router(ai_router)


@app.get("/salut")
def health():
    return {"estat": "ok"}
