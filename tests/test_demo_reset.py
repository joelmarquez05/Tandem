"""Proves del reinici ràpid de demostració (`GET/POST /api/simulacio/demo`)."""

from __future__ import annotations

import time

from conftest import login
from fastapi.testclient import TestClient
from main import app
from services import demo, planning


def _wait_demo(client: TestClient, headers: dict[str, str], timeout: float = 60) -> dict:
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = client.get("/api/simulacio/demo", headers=headers).json()
        if st["estat"] != "preparant":
            return st
        time.sleep(0.3)
    raise TimeoutError("El càlcul del punt d'inici de la demo ha trigat massa")


def test_demo_reset_permissions():
    with TestClient(app) as c:
        for user in ("p001", "neuropsicologia", "neurologia"):
            h = login(c, user)
            assert c.get("/api/simulacio/demo", headers=h).status_code == 403
            assert c.post("/api/simulacio/demo", json={"mode": "demo"}, headers=h).status_code == 403


def test_demo_reset_lifecycle(monkeypatch):
    # Limita a un sol participant i estratègia perquè el test sigui ràpid però real.
    orig_plan = planning.plan_initial

    def fast_plan(participants, strategies, actor, *, on_complete=None):
        return orig_plan(["P001"], ["equilibrada"], actor, on_complete=on_complete)

    monkeypatch.setattr(planning, "plan_initial", fast_plan)

    with TestClient(app) as c:
        coord = login(c, "coordinacio")

        # 1. Primera vegada: prepara i desa `snapshot:demo`
        r = c.post("/api/simulacio/demo", json={"mode": "demo", "recalcular": True}, headers=coord)
        assert r.status_code == 200, r.text
        assert r.json()["estat"] == "preparant"
        st = _wait_demo(c, coord)
        assert st["estat"] == "llest" and st["preparada"] is True
        pid = st["proposta_id"]
        assert pid

        # 2. Aprova la proposta de demo (simula Bloc 1 de la presentació) i embruta un altre estudi
        ap = c.post(f"/api/propostes/{pid}/aprovar", json={"motiu": "Prova demo"}, headers=coord)
        assert ap.status_code == 200, ap.text
        assert c.get("/api/estat", headers=coord).json()["instantanies"]["pla_validat"] is True

        # Embruta el rellotge d'un assaig secundari
        mem = {**coord, "X-Estudi": "MEMORIA-01"}
        assert c.post("/api/simulacio/rellotge", json={"at": "2027-02-05T10:00"}, headers=mem).status_code == 200

        # 3. Segona vegada: reinici instantani des de qualsevol estudi (inclòs MEMÒRIA 01)
        r2 = c.post("/api/simulacio/demo", json={"mode": "demo"}, headers=mem)
        assert r2.status_code == 200, r2.text
        body2 = r2.json()
        assert body2["estat"] == "llest" and body2["instantani"] is True
        assert body2["proposta_id"] == pid

        # Comprova estat net de NEURO-RUTA 02 (proposta pendent de validar i pla_validat net)
        st_nr = c.get("/api/estat", headers=coord).json()
        assert st_nr["sim_now"] == "2027-01-31T00:00"
        assert st_nr["instantanies"]["pla_validat"] is False
        assert st_nr["comptes"]["propostes_pendents"] == 1
        assert st_nr["comptes"]["cites"] == 2

        # Comprova que MEMÒRIA 01 també ha tornat a la data inicial
        assert c.get("/api/estat", headers=mem).json()["sim_now"] == "2027-01-31T00:00"

        # I la proposta restaurada es pot tornar a validar sense error de revisió!
        ap2 = c.post(f"/api/propostes/{pid}/aprovar", json={"motiu": "Segona passada"}, headers=coord)
        assert ap2.status_code == 200, ap2.text

        # 4. Mode `inicial`: deixa tots els assaigs nets sense esborrar la memòria cau de `demo`
        r3 = c.post("/api/simulacio/demo", json={"mode": "inicial"}, headers=coord)
        assert r3.status_code == 200, r3.text
        assert c.get("/api/estat", headers=coord).json()["comptes"]["propostes_pendents"] == 0
        assert c.get("/api/simulacio/demo", headers=coord).json()["preparada"] is True
