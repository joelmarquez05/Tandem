from fastapi.testclient import TestClient

from ai import integration
from conftest import login
from main import app


def test_reminder_requires_confirmation_and_records_the_selected_channel():
    with TestClient(app) as client:
        coord = login(client, "coordinacio")
        participant = login(client, "p001")
        path = "/api/ai/demo/recordatori"

        assert client.get(path, headers=participant).status_code == 403
        before = client.get("/api/notificacions", headers=participant).json()
        preview = client.get(path, headers=coord)
        assert preview.status_code == 200, preview.text
        draft = preview.json()
        assert "dilluns 1 de febrer de 2027" in draft["missatge"]
        assert "09:00" in draft["missatge"]
        assert "targeta sanitària" in draft["missatge"]
        assert client.get("/api/notificacions", headers=participant).json() == before

        sms = {**draft, "canal": "sms"}
        assert client.post(path, headers=participant, json=sms).status_code == 403
        stale = client.post(path, headers=coord, json={**sms, "booking_id": "CITA-ANTIGA"})
        assert stale.status_code == 409

        for channel, label in [("sms", "SMS simulat"), ("la-meva-salut", "La Meva Salut (simulat)")]:
            body = {**draft, "canal": channel}
            delivery = client.post(path, headers=coord, json=body)
            assert delivery.status_code == 200, delivery.text
            note = delivery.json()
            assert note["canal"] == label
            assert note["destinatari"] == "P001"
            assert note["cos"] == draft["missatge"]
            assert client.post(path, headers=coord, json=body).json()["id"] == note["id"]

        after = client.get("/api/notificacions", headers=participant).json()
        assert len(after) == len(before) + 2


def test_demo_follow_up_passes_history_and_simulation_instructions(monkeypatch):
    def fake_response(request, toolkit):
        return {
            "history": [turn.model_dump() for turn in request.history],
            "instructions": toolkit.instructions,
        }

    monkeypatch.setattr(integration, "response", fake_response)
    history = [{"role": "assistant", "content": "Cita AP002 de P001 afectada per l’escenari E01."}]
    with TestClient(app) as client:
        response = client.post(
            "/api/ai/chat",
            headers=login(client, "coordinacio"),
            json={"message": "I quina altra opció tindria?", "history": history, "demo": True},
        )
        assert response.status_code == 200, response.text
        assert response.json()["history"] == history
        assert "opció orientativa" in response.json()["instructions"]
        assert "Aquesta conversa és una demostració" not in response.json()["instructions"]
