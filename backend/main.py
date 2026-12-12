"""Punt d'entrada de l'API de TrialFlow.

Arrencada local:  cd backend && uv run uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from ai.integration import router as ai_router
from api.auth_routes import router as auth_router
from api.routes import router
from config import ACTIVE_STUDY, CORS_ORIGINS, DEFAULT_STUDY, STUDIES
from database import db
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from services import auth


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


# Rutes que no demanen sessió
PUBLIC_PATHS = {"/api/auth/login", "/api/auth/comptes-demo"}


@app.middleware("http")
async def select_study(request: Request, call_next):
    path = request.url.path
    user = None
    if path.startswith("/api/") and path not in PUBLIC_PATHS:
        # La identitat surt de la sessió; les capçaleres del navegador no hi poden influir.
        user = auth.user_for_token(auth.bearer(request.headers.get("authorization")))
        if not user:
            return JSONResponse({"detail": "La sessió no és vàlida o ha caducat. Torna a iniciar la sessió."}, 401)
    role = user["rol"] if user else None
    key = request.headers.get("X-Estudi", DEFAULT_STUDY)
    if role == "participant":
        # Cada participant només veu el seu estudi
        key = user.get("estudi") or DEFAULT_STUDY
    if key not in STUDIES:
        return JSONResponse({"detail": "Estudi desconegut."}, 404)
    if role == "participant" and not path.startswith("/api/auth/"):
        allowed = path.startswith("/api/portal/") or path in ("/api/notificacions", "/api/ai/info") or (
            request.method == "POST"
            and (
                path in ("/api/sollicituds", "/api/ai/chat")
                or (path.startswith("/api/cites/") and path.endswith("/confirmar"))
                or (path.startswith("/api/notificacions/") and path.endswith("/llegida"))
            )
        )
        if not allowed:
            return JSONResponse({"detail": "Aquest rol només té accés al portal."}, 403)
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
    user_token = auth.CURRENT_USER.set(user)
    try:
        return await call_next(request)
    finally:
        auth.CURRENT_USER.reset(user_token)
        ACTIVE_STUDY.reset(token)


@app.get("/api/cataleg")
def catalog():
    """Assaigs disponibles, amb el resum que mostra la pantalla per triar-ne un."""
    from api.routes import get_state
    from services.state import load_world

    out = []
    for s in STUDIES.values():
        token = ACTIVE_STUDY.set(s["id"])
        try:
            st = get_state()
            ids = sorted(load_world().participants)
        finally:
            ACTIVE_STUDY.reset(token)
        c = st["comptes"]
        out.append({
            "id": s["id"],
            "nom": s["nom"],
            "origen": s["origen"],
            "to": s.get("to"),
            "versio": st["protocol"]["versio"],
            "participants": ids,
            "pendents": c["decisions_pendents"],
        })
    return out


app.add_middleware(
    CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"]
)
app.include_router(auth_router)
app.include_router(router)
app.include_router(ai_router)


@app.get("/salut")
def health():
    return {"estat": "ok"}
