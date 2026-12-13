"""Proves del reinici al punt d'inici de la demostració."""

from __future__ import annotations

import json

import pytest
from config import DATABASE_PATH
from conftest import login
from database import db
from fastapi.testclient import TestClient
from main import app
from services import planning, studies


PATH = "/api/simulacio/demo"


def test_demo_reset_permissions():
    with TestClient(app) as c:
        for user in ("p001", "neuropsicologia", "neurologia"):
            headers = login(c, user)
            assert c.get(PATH, headers=headers).status_code == 403
            assert c.post(PATH, json={}, headers=headers).status_code == 403


@pytest.mark.parametrize("body", [{}, {"mode": "inicial"}, {"mode": "demo", "recalcular": True}])
def test_demo_reset_removes_created_study(demo_catalog, body):
    sid = "ASSAIG-PROVA"
    study_db = DATABASE_PATH.with_name(f"{DATABASE_PATH.stem}-{sid}{DATABASE_PATH.suffix}")
    with TestClient(app) as c:
        coord = login(c, "coordinacio")
        new_study = c.post("/api/cataleg", json={"id": sid, "nom": "Assaig de prova", "cohort": ["P001"]}, headers=coord)
        assert new_study.status_code == 201, new_study.text
        assert study_db.is_file()
        active = {**coord, "X-Estudi": sid}

        reset = c.post(PATH, json=body, headers=active)
        assert reset.status_code == 200, reset.text
        assert reset.json()["instantani"] is True
        assert reset.json()["proposta_id"] is None
        assert c.get(PATH, headers=active).status_code == 200
        assert c.get("/api/estat", headers=active).status_code == 404
        assert not study_db.exists()
        assert [s["id"] for s in c.get("/api/cataleg", headers=coord).json()] == list(studies.DEMO_STUDY_IDS)
        assert [s["id"] for s in json.loads(demo_catalog.read_text(encoding="utf-8"))] == list(studies.DEMO_STUDY_IDS)


def test_demo_reset_leaves_all_agendas_to_plan_live(monkeypatch):
    def unexpected_planning(*args, **kwargs):
        pytest.fail("El reinici no ha d'iniciar el planificador")

    monkeypatch.setattr(planning, "plan_initial", unexpected_planning)
    with TestClient(app) as c:
        coord = login(c, "coordinacio")
        mem = {**coord, "X-Estudi": "MEMORIA-01"}
        assert c.post("/api/simulacio/rellotge", json={"at": "2027-02-05T10:00"}, headers=mem).status_code == 200

        proposal = {"id": "PR0001", "tipus": "planificacio", "estat": "pendent_validacio"}
        db.put("proposals", proposal["id"], proposal)
        db.kv_set("snapshot:demo", {"proposals": [proposal]})
        db.kv_set("snapshot:demo:proposal_id", proposal["id"])
        db.kv_set("snapshot:pla_validat", {"proposals": [proposal]})
        db.kv_set("demo_building_id", proposal["id"])
        assert c.post("/api/simulacio/rellotge", json={"at": "2027-02-05T10:00"}, headers=coord).status_code == 200

        response = c.post(PATH, json={}, headers=mem)
        assert response.status_code == 200, response.text
        assert response.json() == {
            "estat": "llest", "mode": "demo", "instantani": True,
            "proposta_id": None, "estudi": "NEURO-RUTA-02",
        }
        assert c.get(PATH, headers=coord).json()["proposta_id"] is None
        assert c.get("/api/propostes", headers=coord).json() == []
        assert db.kv_get("snapshot:demo") is None
        assert db.kv_get("demo_building_id") is None

        status = c.get("/api/estat", headers=coord).json()
        assert status["sim_now"] == "2027-02-01T00:00"
        assert status["instantanies"]["pla_validat"] is False
        assert status["comptes"]["propostes_pendents"] == 0
        assert status["comptes"]["cites"] == 2
        assert c.get("/api/estat", headers=mem).json()["sim_now"] == status["sim_now"]
        participants = c.get("/api/participants", headers=coord).json()
        assert len(participants) == 10
        assert all(p["pendents_programar"] > 0 for p in participants)
