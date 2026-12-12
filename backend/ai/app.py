"""Laboratori local. Inicia'l amb python -m backend.ai.app."""

import asyncio
from functools import lru_cache

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import agent
from .study import ROOT, Invalid, Study
from .tools import Model, Plan, Toolkit, catalog

app = FastAPI(title="Flow AI", version="0.1")
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "[::1]"]
)
limit = asyncio.Semaphore(2)


@lru_cache(maxsize=1)
def study():
    try:
        return Study()
    except (OSError, ValueError, KeyError):
        raise Invalid(
            "No s'han pogut llegir els CSV. Revisa PROJECT_CONTEXT/02_Dades i reinicia."
        ) from None


@app.middleware("http")
async def local_only(req: Request, call_next):
    if req.method == "POST":
        origin = req.headers.get("origin")
        if (origin and origin != str(req.base_url).rstrip("/")) or req.headers.get(
            "content-type", ""
        ).split(";")[0] != "application/json":
            return JSONResponse({"error": "Petició no autoritzada."}, 403)
        if int(req.headers.get("content-length", 0)) > 100000:
            return JSONResponse({"error": "La petició supera els 100 kB."}, 413)
    response = await call_next(req)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    if req.url.path not in {"/docs", "/redoc"}:
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        )
    return response


@app.exception_handler(Invalid)
async def invalid(req, exc):
    return JSONResponse({"error": str(exc)}, 422)


@app.exception_handler(RequestValidationError)
async def invalid_request(req, exc):
    field = ".".join(str(s) for s in exc.errors()[0]["loc"])
    return JSONResponse(
        {"error": "Comprova el format de la petició o del pla adjunt. Camp: " + field},
        422,
    )


class ToolRequest(Model):
    args: dict
    plans: list[Plan] = Field(default_factory=list, max_length=2)


@app.get("/api/ai/info")
def info():
    data = study()
    return {
        "model": agent.MODEL,
        "reasoning": agent.EFFORT,
        "configured": bool(agent.KEY),
        "summary": data.summary(),
        "tools": catalog(),
        "scenarios": list(data.events.values()),
    }


@app.post("/api/ai/tools/{name}")
def invoke(name: str, req: ToolRequest):
    return {"result": Toolkit(study(), req.plans).run(name, req.args)}


@app.post("/api/ai/chat")
async def chat(req: agent.Chat):
    return response(req, study())


def response(req, db):
    if not req.message.strip():
        raise Invalid("Escriu una consulta.")
    if limit.locked():
        return JSONResponse(
            {"error": "Hi ha dues consultes en curs. Torna-ho a provar."}, 429
        )

    async def stream():
        try:
            async with limit, asyncio.timeout(150):
                async for event in agent.run(req, db):
                    yield agent.serialize(event) + "\n"
        except Invalid as exc:
            yield agent.serialize({"type": "error", "text": str(exc)}) + "\n"
        except TimeoutError:
            yield (
                agent.serialize(
                    {
                        "type": "error",
                        "text": "Temps esgotat. Prova una consulta més curta.",
                    }
                )
                + "\n"
            )
        except (ValueError, KeyError, TypeError, RuntimeError, OSError):
            yield (
                agent.serialize(
                    {
                        "type": "error",
                        "text": "Error intern. Comprova les dades i torna-ho a provar.",
                    }
                )
                + "\n"
            )

    return StreamingResponse(stream(), media_type="application/x-ndjson")


app.mount("/", StaticFiles(directory=ROOT / "frontend" / "ai-lab", html=True))

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8010)
