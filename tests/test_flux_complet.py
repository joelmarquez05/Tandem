"""Prova d'extrem a extrem: planificació inicial, validació i escenaris E01–E06 del repte.

Requereix les dades del repte a PROJECT_CONTEXT/02_Dades (o TRIALFLOW_DATA_DIR).
Execució:  cd backend && uv run pytest ../tests -q
"""

from __future__ import annotations

import time

import pytest
from database import db
from fastapi.testclient import TestClient
from conftest import login
from main import app

# El client ja porta la sessió de coordinació; aquí només hi van capçaleres addicionals.
COORD: dict[str, str] = {}


def wait(client: TestClient, pid: str, timeout: float = 240) -> dict:
    t0 = time.time()
    while time.time() - t0 < timeout:
        p = client.get(f"/api/propostes/{pid}").json()
        if p["estat"] != "calculant":
            return p
        time.sleep(0.5)
    raise TimeoutError(pid)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        c.headers.update(login(c, "coordinacio"))
        yield c


@pytest.fixture(scope="module")
def planned(client):
    strategies = ["equilibrada", "menys_dies", "primera_data"]
    r = client.post("/api/planificacio", json={"estrategies": strategies}, headers=COORD)
    assert r.status_code == 200, r.text
    repeated = client.post("/api/planificacio", json={"estrategies": strategies[::-1]}, headers=COORD)
    assert repeated.status_code == 200 and repeated.json()["id"] == r.json()["id"]
    p = wait(client, r.json()["id"])
    assert p["estat"] == "pendent_validacio", p.get("error")
    original = db.get("proposals", p["id"])
    assert original is not None
    db.put("proposals", "PR0999", {**original, "id": "PR0999"})
    listed = client.get("/api/propostes").json()
    assert [proposal["id"] for proposal in listed if proposal["estat"] == "pendent_validacio"] == [p["id"]]
    assert client.get("/api/estat").json()["comptes"]["propostes_pendents"] == 1
    return p


def test_base_plan_is_valid(client, planned):
    for alt in planned["alternatives"]:
        assert alt["estat"] == "ok", alt["participants"]
        assert [v for v in alt["violacions"] if v["gravetat"] == "conflicte"] == []
        m = alt["metriques"]
        assert m["participants_planificats"] == 10
        assert m["obligatories_dins_finestra"] == m["obligatories_total"]
    # Les cites inicials AP001 i AP002 es mantenen
    triada = next(a for a in planned["alternatives"] if a["id"] == "equilibrada")
    kept = [c for c in triada["canvis"] if c["booking_id"] in ("AP001", "AP002")]
    assert all(c["tipus"] == "mantinguda" for c in kept)
    aprovar = f"/api/propostes/{planned['id']}/aprovar"
    assert client.post(aprovar, json={"motiu": "Pla base"}, headers=COORD).status_code == 422
    r = client.post(aprovar, json={"alternativa": triada["id"], "motiu": "Pla base"}, headers=COORD)
    assert r.status_code == 200, r.text
    alerts = client.get("/api/alertes", headers=COORD).json()
    assert not [a for a in alerts if a["tipus"] == "conflicte"]


def _scenario(client, sid: str) -> dict:
    client.post("/api/simulacio/restablir", json={"instantania": "pla_validat"}, headers=COORD)
    inc = client.post(f"/api/incidencies/escenari/{sid}", headers=COORD).json()
    r = client.post(f"/api/incidencies/{inc['id']}/simular", json={}, headers=COORD)
    assert r.status_code == 200, r.text
    return inc, wait(client, r.json()["id"])


def test_e01_rm_breakdown(client, planned):
    inc, p = _scenario(client, "E01")
    assert "AP002" in inc["impacte"]["cites_afectades"]
    alt = next(a for a in p["alternatives"] if a["id"] == "minims_canvis")
    assert alt["estat"] == "ok"
    moved = {c["booking_id"] for c in alt["canvis"] if c["tipus"] == "moguda"}
    assert "AP002" in moved
    r = client.post(f"/api/propostes/{p['id']}/aprovar", json={"alternativa": "minims_canvis", "motiu": "Avaria"}, headers=COORD)
    assert r.status_code == 200, r.text
    assert client.get(f"/api/incidencies/{inc['id']}").json()["estat"] == "resolta"


def test_e02_consent_cancelled(client, planned):
    inc, p = _scenario(client, "E02")
    alt = next(a for a in p["alternatives"] if a["estat"] == "ok")
    a01 = next(c for c in alt["canvis"] if c["activity_id"] == "A01")
    assert a01["despres"] and a01["despres"]["inici"] != "2027-02-01T09:00"


def test_e04_result_delay(client, planned):
    inc, p = _scenario(client, "E04")
    alt = next(a for a in p["alternatives"] if a["id"] == "minims_canvis")
    assert alt["estat"] == "ok"
    assert not [v for v in alt["violacions"] if v["gravetat"] == "conflicte"]


def test_e05_availability_reports_cause(client, planned):
    inc, p = _scenario(client, "E05")
    alt = p["alternatives"][0]
    res = next(x for x in alt["participants"] if x["participant_id"] == "P003")
    if res["estat"] != "ok":
        assert res["causes"], "Cal explicar la causa de la inviabilitat"


def test_e06_pet_saturation_detected(client, planned):
    inc, p = _scenario(client, "E06")
    assert inc["impacte"]["capacitat"], "S'ha de detectar la saturació del grup PET"
    assert p["estat"] == "inviable"
    causes = [c for alt in p["alternatives"] for r in alt["participants"] for c in r["causes"]]
    assert any("PET" in (c.get("titol", "") + c.get("detall", "")) for c in causes)


def test_visit_template_recovers_active_ae(client, planned):
    v = client.get("/api/visites/P001/B?rol=neurologia").json()
    ids = [a["record_id"] for a in v["previ"]["ae_actius"]]
    assert "AE01" in ids and "AE02" not in ids
    assert any(a["record_id"] == "AE02" for a in v["previ"]["ae_historial"])


def test_participant_request_flow(client, planned):
    client.post("/api/simulacio/restablir", json={"instantania": "pla_validat"}, headers=COORD)
    p001 = login(client, "p001")
    portal = client.get("/api/portal/P001", headers=p001).json()
    future = [j for j in portal["jornades"] if not j["passada"]]
    b = future[2]["activitats"][0]
    r = client.post("/api/sollicituds", json={"booking_id": b["id"], "tipus": "canvi", "motiu": "Tinc metge de capçalera"}, headers=p001)
    assert r.status_code == 200
    inc = client.post(f"/api/sollicituds/{r.json()['id']}/gestionar", json={}, headers=COORD).json()
    assert inc["impacte"]["participants"] == ["P001"]
