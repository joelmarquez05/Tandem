"""Inici de sessió: la identitat de cada petició surt de la sessió i no de capçaleres."""

import pytest
from conftest import DEMO_PASSWORD, login
from fastapi.testclient import TestClient
from main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_sense_sessio_no_hi_ha_acces(client):
    for route in ("/api/estat", "/api/participants", "/api/cataleg"):
        r = client.get(route)
        assert r.status_code == 401
        assert "sessió" in r.json()["detail"]
    # Una capçalera de rol inventada no dona accés
    assert client.get("/api/estat", headers={"X-Rol": "coordinacio"}).status_code == 401
    assert client.get("/api/estat", headers={"Authorization": "Bearer inventat"}).status_code == 401


def test_contrasenya_incorrecta(client):
    r = client.post("/api/auth/login", json={"usuari": "infermeria", "contrasenya": "no"})
    assert r.status_code == 401
    assert r.json()["detail"] == "L'usuari o la contrasenya no són correctes."
    r = client.post("/api/auth/login", json={"usuari": "ningu", "contrasenya": DEMO_PASSWORD})
    assert r.status_code == 401


def test_sessio_i_identitat(client):
    r = client.post("/api/auth/login", json={"usuari": " Coordinacio ", "contrasenya": DEMO_PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["usuari"]["rol"] == "coordinacio" and "hash" not in body["usuari"]
    h = {"Authorization": f"Bearer {body['token']}"}
    assert client.get("/api/auth/jo", headers=h).json()["usuari"] == "coordinacio"
    assert client.get("/api/estat", headers=h).status_code == 200


def test_el_rol_no_es_pot_falsejar(client):
    p001 = login(client, "p001")
    forged = {**p001, "X-Rol": "coordinacio", "X-Participant": "P003"}
    assert client.get("/api/estat", headers=forged).status_code == 403
    assert client.get("/api/portal/P003", headers=forged).status_code == 403
    assert client.get("/api/portal/P001", headers=forged).status_code == 200
    # Una secció no pot validar propostes encara que digui que és coordinació
    img = {**login(client, "imatge"), "X-Rol": "coordinacio"}
    r = client.post("/api/planificacio", json={"estrategies": ["equilibrada"]}, headers=img)
    assert r.status_code == 403


def test_tancar_la_sessio(client):
    h = login(client, "neurologia")
    assert client.get("/api/estat", headers=h).status_code == 200
    assert client.post("/api/auth/sortir", headers=h).status_code == 200
    assert client.get("/api/estat", headers=h).status_code == 401


def test_bloqueig_per_intents(client):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"usuari": "neuropsicologia", "contrasenya": "x"}).status_code == 401
    r = client.post("/api/auth/login", json={"usuari": "neuropsicologia", "contrasenya": DEMO_PASSWORD})
    assert r.status_code == 429


def test_comptes_de_demostracio(client):
    data = client.get("/api/auth/comptes-demo").json()
    usuaris = [c["usuari"] for c in data["comptes"]]
    assert "coordinacio" in usuaris and "p001" in usuaris and "p002" not in usuaris
    assert all("hash" not in c for c in data["comptes"])


def test_assistent_del_participant(client):
    """L'assistent d'un participant només llegeix la seva pròpia agenda."""
    from ai.participant import ParticipantToolkit
    from services import auth

    portal = client.get("/api/portal/P001", headers=login(client, "p001")).json()
    token = auth.CURRENT_USER.set(auth.users()["p001"])
    try:
        kit = ParticipantToolkit()
        visites = kit.run("les_meves_visites", {})["jornades"]
        assert [j["data"] for j in visites] == [j["data"] for j in portal["jornades"]]
        assert "P001" in kit.instructions and "P002" not in kit.instructions
        assert kit.run("contacte", {}) == portal["contacte"]
        assert set(kit.registry) == {"les_meves_visites", "les_meves_sollicituds", "contacte"}
    finally:
        auth.CURRENT_USER.reset(token)
    token = auth.CURRENT_USER.set(auth.users()["coordinacio"])
    try:
        with pytest.raises(PermissionError):
            ParticipantToolkit()
    finally:
        auth.CURRENT_USER.reset(token)
