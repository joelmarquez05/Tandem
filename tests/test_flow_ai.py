"""Proves locals de Flow AI amb els fitxers sintètics de Sant Pau. Cap crida de pagament."""

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from backend.ai import agent
from backend.ai.app import app, study
from backend.ai.study import Invalid
from backend.ai.tools import REGISTRY, Plan, Toolkit

client = TestClient(app, base_url="http://127.0.0.1:8010")
base = "/api/ai"


@pytest.fixture
def kit():
    return Toolkit(study())


@pytest.mark.parametrize("name", REGISTRY)
def test_tool_examples(name):
    _, _, spec, _, example = REGISTRY[name]
    assert spec["strict"]
    assert spec["parameters"]["additionalProperties"] is False
    r = client.post(
        base + "/tools/" + name,
        json={"args": example, "plans": [{"status": "UNKNOWN"}]},
    )
    assert r.status_code == 200, r.text
    assert "result" in r.json()


def test_api_is_local_and_no_secret():
    response = client.get(base + "/info")
    assert response.status_code == 200
    assert response.json()["model"] == "gpt-6-luna"
    assert response.json()["reasoning"] == "high"
    assert not agent.KEY or agent.KEY not in response.text
    assert client.get("/.env").status_code == 404
    assert client.get("/").status_code == 200
    assert (
        client.post(
            base + "/chat",
            headers={"Origin": "https://other.invalid"},
            json={"message": "test"},
        ).status_code
        == 403
    )


def test_scenarios_do_not_mutate(kit):
    before = json.dumps(kit.agenda(""))
    s = {k: kit.simula_escenari(k)["simulacio"] for k in kit.db.events}
    assert all(x["requires_review"] and not x["applied"] for x in s.values())
    assert s["E01"]["cites_afectades"] == ["AP002"]
    slots = s["E01"]["alternatives"]["AP002"]["opcions_per_dia"]
    assert slots and all(
        x["data"] != "2027-02-02"
        or x["reserva_fins"] <= "09:00"
        or x["inici"] >= "13:00"
        for x in slots
    )
    assert s["E02"]["patch"]["reference"] == "AP001"
    assert s["E03"]["minuts_lliures_per_recurs"][0]["despres"] == 0
    assert s["E04"]["amb_retard"] == "2027-02-06T08:00"
    assert s["E05"]["minuts_franges_indicades"] == 480
    assert s["E05"]["minuts_actuals_setmana"] == 1440
    assert len(s["E06"]["sense_PET_obligatori"]) == 10
    assert before == json.dumps(kit.agenda(""))
    assert kit.simula_escenari("E01")["simulacio"] == s["E01"]


def test_resource_margin_and_boundaries(kit):
    check = ("P001", "A05", "S", "2027-02-02")
    assert kit.comprova_franja(*check, "13:00")["franges"][0]["reserva_fins"] == "14:00"
    rejected = kit.comprova_franja(*check, "13:15")
    assert not rejected["franges"] and "R07" in str(rejected["motius"])
    block = ("recurs", "RM01", "2027-02-02", "2027-02-02")
    assert kit.bloqueig(*block, "09:55", "10:00")["cites_afectades"] == ["AP002"]
    assert kit.bloqueig(*block, "10:00", "10:05")["cites_afectades"] == []


def test_preference_and_window(kit):
    assert (
        kit.disponibilitat("P003", [2, 5], "08:00", "12:00", False)["patch"][
            "operation"
        ]
        == "prefer"
    )
    assert kit.finestres("P001", "")["finestres"][1]["inici"] == "2027-02-13"
    assert kit.extreu_finestra("B", -2, 2, "B ±2")["coincideix"]


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("participants", {"participant": "P999"}),
        ("agenda", {"cita": "", "apply": True}),
        ("finestres", {"participant": "P001", "d0": "2027-04-30"}),
        ("calendari", {"recurs": "RM01", "data": "2027-02-31"}),
        (
            "disponibilitat",
            {
                "participant": "P003",
                "dies": [8],
                "inici": "08:00",
                "fi": "12:00",
                "obligatori": True,
            },
        ),
        (
            "comprova_franja",
            {
                "participant": "P001",
                "activitat": "A05",
                "visita": "S",
                "data": "2027-02-02",
                "hora": "26:30",
            },
        ),
        ("executa", {}),
    ],
)
def test_invalid_arguments(kit, name, args):
    with pytest.raises(Invalid):
        kit.run(name, args)


def test_plan_comparison():
    a = Plan(status="FEASIBLE", metrics={"days": 2})
    b = Plan(status="OPTIMAL", metrics={"days": 3})
    assert Toolkit(study(), [a, b]).compara_plans()["delta_B_menys_A"] == {"days": 1}
    unknown = Plan(status="UNKNOWN")
    assert "delta_B_menys_A" not in Toolkit(study(), [a, unknown]).compara_plans()


def test_chat_round_trip(monkeypatch):
    call = SimpleNamespace(
        type="function_call",
        name="simula_escenari",
        arguments='{"escenari":"E01"}',
        call_id="c1",
    )
    create = AsyncMock(
        side_effect=[
            SimpleNamespace(usage=None, status="completed", output=[call]),
            SimpleNamespace(
                usage=None,
                status="completed",
                output=[],
                output_text="La cita afectada és AP002.",
            ),
        ]
    )
    mock = AsyncMock()
    mock.__aenter__.return_value.responses.create = create
    monkeypatch.setattr(agent, "AsyncOpenAI", lambda **kwargs: mock)
    monkeypatch.setattr(agent, "KEY", "test")
    r = client.post(base + "/chat", json={"message": "Simula E01"})
    trace, answer = map(json.loads, r.text.splitlines())
    assert trace["result"]["simulacio"]["cites_afectades"] == ["AP002"]
    assert answer["calls"] == 1 and "AP002" in answer["text"]
    params = create.await_args.kwargs
    assert params["reasoning"] == {"effort": "high"} and not params["store"]
    assert params["input"][-1]["call_id"] == "c1"


def test_no_key(monkeypatch):
    monkeypatch.setattr(agent, "KEY", "")
    r = client.post(base + "/chat", json={"message": "Simula E01"})
    assert r.json()["type"] == "error"
    assert (
        client.post(base + "/tools/resum_estudi", json={"args": {}}).status_code == 200
    )
