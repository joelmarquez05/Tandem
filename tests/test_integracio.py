"""Integració entre els espais, el motor i Flow AI, sense crides externes."""

import time

import pytest
from fastapi.testclient import TestClient
from conftest import login
from main import app

DEMO = {"X-Estudi": "HORITZO-03"}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        c.headers.update(login(c, "coordinacio"))
        yield c


def test_catalogue_and_roles(client):
    catalogue = client.get("/api/cataleg").json()
    assert [s["id"] for s in catalogue] == ["NEURO-RUTA-02", "MEMORIA-01", "HORITZO-03"]
    for entry, count in zip(catalogue, (10, 6, 4), strict=True):
        headers = {"X-Estudi": entry["id"]}
        status = client.get("/api/estat", headers=headers).json()
        assert status["protocol"]["study_id"] == entry["id"]
        assert status["comptes"]["participants"] == count
        info = client.get("/api/ai/info", headers=headers).json()
        assert len(info["tools"]) == 24 and not info["configured"]
    assert (
        client.get("/api/estat", headers={"X-Estudi": "desconegut"}).status_code == 404
    )
    assert client.get("/api/participants/P002", headers=DEMO).status_code == 404
    assert [len(s["participants"]) for s in catalogue] == [10, 6, 4]
    assert [s["to"] for s in catalogue] == ["blau", "turquesa", "lila"]
    actor = {**DEMO, **login(client, "p001")}
    assert client.get("/api/portal/P001", headers=actor).status_code == 200
    for route in ("portal/P003", "participants", "estat", "cataleg"):
        assert client.get("/api/" + route, headers=actor).status_code == 403
    # Flow AI és per a tothom, però el participant només hi veu la seva informació
    mine = client.get("/api/ai/info", headers=actor).json()
    assert [t["name"] for t in mine["tools"]] == ["les_meves_visites", "les_meves_sollicituds", "contacte"]
    tool = client.post("/api/ai/tools/participants", headers=actor, json={"args": {"participant": "P003"}})
    assert tool.status_code == 403
    staff = client.get("/api/ai/info", headers={**DEMO, **login(client, "neurologia")})
    assert staff.status_code == 200 and len(staff.json()["tools"]) == 24


def test_no_side_effects_until_review(client):
    def incidents(headers):
        return client.get("/api/incidencies", headers=headers).json()

    baseline = incidents({})
    before = incidents(DEMO)
    args = {
        "participant": "P003",
        "dies": [2, 5],
        "inici": "08:00",
        "fi": "12:00",
        "obligatori": True,
    }
    result = client.post(
        "/api/ai/tools/disponibilitat", headers=DEMO, json={"args": args}
    ).json()["result"]
    draft = result["esborrany"]
    assert draft["participant_id"] == "P003"
    assert incidents(DEMO) == before
    assert client.post("/api/incidencies", headers=DEMO, json=draft).status_code == 200
    assert len(incidents(DEMO)) == len(before) + 1
    assert incidents({}) == baseline
    assert client.get("/api/estat", headers=DEMO).json()["comptes"]["cites"] == 2


def test_explain_and_reject_stale_plan(client):
    plan = client.post(
        "/api/planificacio",
        headers=DEMO,
        json={"participants": ["P001"], "estrategies": ["menys_dies"]},
    )
    pid = plan.json()["id"]
    url = "/api/propostes/" + pid
    for _ in range(160):
        proposal = client.get(url, headers=DEMO).json()
        if proposal["estat"] != "calculant":
            break
        time.sleep(0.25)
    assert proposal["estat"] == "pendent_validacio", proposal.get("error")
    args = {"proposta": pid, "participant": "P001"}
    report = client.post(
        "/api/ai/tools/proposta_motor", headers=DEMO, json={"args": args}
    ).json()["result"]
    assert report["recomanada"] == "menys_dies"
    assert (
        report["alternatives"][0]["metriques"]
        == proposal["alternatives"][0]["metriques"]
    )
    assert client.get(url, headers={"X-Estudi": "MEMORIA-01"}).status_code == 404
    from unittest.mock import patch

    from ai import integration

    with patch.object(
        integration, "response", lambda req, kit: {"instructions": kit.instructions}
    ):
        ctx = client.post(
            "/api/ai/chat",
            headers=DEMO,
            json={"message": "Explica-la", "page": "/propostes/" + pid},
        ).json()
        assert "La fitxa oberta és " + pid in ctx["instructions"]
    assert client.post(
        "/api/simulacio/rellotge", headers=DEMO, json={"at": "2027-01-31T01:00"}
    ).is_success
    assert client.post(url + "/aprovar", headers=DEMO, json={"alternativa": "menys_dies"}).status_code == 409
    assert client.get("/api/estat", headers=DEMO).json()["comptes"]["cites"] == 2


@pytest.mark.parametrize(
    "body",
    [
        {
            "tipus": "LIMIT_AVAILABILITY",
            "participant_id": "P001",
            "disponibilitat": [{"dia_setmana": 0, "inici": "11:00", "fi": "12:00"}],
        },
        {
            "tipus": "LIMIT_AVAILABILITY",
            "participant_id": "P001",
            "disponibilitat": [{"dia_setmana": 1, "inici": "11:00", "fi": "10:00"}],
        },
        {
            "tipus": "RESULT_DELAY",
            "participant_id": "P002",
            "visit_id": "S",
            "activity_id": "A04",
            "dies": 1,
        },
        {"tipus": "CANCEL_APPOINTMENT"},
    ],
)
def test_invalid_incidents(client, body):
    assert client.post("/api/incidencies", headers=DEMO, json=body).status_code in (
        400,
        422,
    )


def test_invalid_dates_and_closed_actions(client):
    assert client.get("/api/agenda?desde=malament&fins=2027-01-31").status_code == 400
    assert (
        client.post(
            "/api/incidencies/INC9999/descartar", headers=DEMO, json={}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/simulacio/rellotge", headers=DEMO, json={"at": "2027-01-31"}
        ).status_code
        == 400
    )


def test_live_scenario_and_clinical_fallback(client):
    result = client.post(
        "/api/ai/tools/simula_escenari",
        headers=DEMO,
        json={"args": {"escenari": "E01"}},
    ).json()["result"]
    assert "AP002" in result["impacte"]["cites_afectades"]
    assert "AP002" in result["alternatives_locals"]
    assert not result["applied"]
    draft = client.post(
        "/api/visites/P001/B/esborrany",
        headers=DEMO,
        json={"valors": {"comentaris": "Exemple sintètic"}},
    )
    assert draft.json()["origen"] == "plantilla"
    assert (
        client.post(
            "/api/visites/P001/B/esborrany",
            headers={**DEMO, "Origin": "https://exemple.invalid"},
            json={},
        ).status_code
        == 403
    )
