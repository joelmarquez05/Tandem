"""Alta i planificació d'un participant fictici dins de l'assaig actiu."""

import time

from conftest import login
from fastapi.testclient import TestClient
from main import app


def test_add_demo_participant_to_active_study():
    with TestClient(app) as client:
        coord = login(client, "coordinacio")
        mem = {**coord, "X-Estudi": "MEMORIA-01"}
        doctor = {**login(client, "neurologia"), "X-Estudi": "MEMORIA-01"}
        path = "/api/participants"
        fields = {
            "d0_preferit": "2027-02-22",
            "dies": [5, 2],
            "franja": "mati",
            "acompanyant_nps": True,
        }
        assert client.post(path, headers=doctor, json=fields).status_code == 403
        assert client.post(path, headers=mem, json={**fields, "dies": [2, 7]}).status_code == 422

        try:
            created = client.post(path, headers=mem, json=fields)
            assert created.status_code == 201, created.text
            pid = created.json()["id"]
            assert pid == "P011"
            assert client.get(f"{path}/{pid}", headers=coord).status_code == 404

            participant = client.get(f"{path}/{pid}", headers=mem).json()
            assert participant["study_id"] == "MEMORIA-01"
            assert participant["fase"] == "seleccio"
            assert participant["cites"] == []
            assert participant["pendents_programar"] > 0
            assert participant["acompanyant_nps"] is True
            assert participant["disponibilitat"] == [
                {"dia_setmana": day, "inici": "08:00", "fi": "13:00"} for day in (2, 5)
            ]
            assert any(item["accio"] == "alta_participant" for item in participant["historial"])

            tria = client.post("/api/ai/tools/participants", headers=mem, json={"args": {"participant": pid}})
            assert tria.status_code == 200, tria.text
            assert tria.json()["result"]["fitxa"]["participant_id"] == pid

            flexible = client.post(path, headers=mem, json={"d0_preferit": "2027-02-22"})
            assert flexible.status_code == 201, flexible.text
            flexible_id = flexible.json()["id"]
            assert flexible_id == "P012"
            plan = client.post("/api/planificacio", headers=mem, json={"participants": [flexible_id], "estrategies": ["primera_data"]})
            assert plan.status_code == 200, plan.text
            url = f"/api/propostes/{plan.json()['id']}"
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                proposal = client.get(url, headers=mem).json()
                if proposal["estat"] != "calculant":
                    break
                time.sleep(0.2)
            assert proposal["estat"] == "pendent_validacio", proposal
            assert proposal["alternatives"][0]["metriques"]["participants_planificats"] == 1
        finally:
            reset = client.post("/api/simulacio/restablir", headers=mem, json={"instantania": "inicial"})
            assert reset.status_code == 200, reset.text
