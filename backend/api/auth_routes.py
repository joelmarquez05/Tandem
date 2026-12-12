"""Rutes d'inici i tancament de sessió."""

from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from services import auth

router = APIRouter(prefix="/api/auth")


class LoginBody(BaseModel):
    usuari: str = Field(max_length=64)
    contrasenya: str = Field(max_length=256)


@router.post("/login")
def login(body: LoginBody):
    try:
        return auth.login(body.usuari, body.contrasenya)
    except auth.LoginError as exc:
        raise HTTPException(exc.status, str(exc)) from None


@router.get("/jo")
def me():
    user = auth.CURRENT_USER.get()
    if not user:
        raise HTTPException(401, "La sessió no és vàlida o ha caducat. Torna a iniciar la sessió.")
    return auth.public(user)


@router.post("/sortir")
def logout(authorization: str | None = Header(None)):
    auth.logout(auth.bearer(authorization))
    return {"ok": True}


@router.get("/comptes-demo")
def demo_accounts():
    """Comptes de prova que la pantalla d'accés mostra durant la demostració."""
    data = auth.demo_accounts()
    if data is None:
        raise HTTPException(404, "No hi ha comptes de demostració")
    return data
