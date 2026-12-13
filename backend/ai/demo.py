"""Recordatori de demostració de TrIA per a la propera cita de P001."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.routes import Actor, actor, require
from config import ACTIVE_STUDY
from database import db
from services import state

router = APIRouter(prefix="/demo")
STUDY_ID = "NEURO-RUTA-02"
PARTICIPANT_ID = "P001"
DAYS = ("dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte", "diumenge")
MONTHS = (
    "de gener", "de febrer", "de març", "d’abril", "de maig", "de juny",
    "de juliol", "d’agost", "de setembre", "d’octubre", "de novembre", "de desembre",
)
CHANNELS = {"sms": "SMS simulat", "la-meva-salut": "La Meva Salut (simulat)"}


class ReminderDelivery(BaseModel):
    booking_id: str = Field(min_length=1, max_length=80)
    missatge: str = Field(min_length=1, max_length=2000)
    canal: Literal["sms", "la-meva-salut"]


def _check_access(a: Actor) -> None:
    require(a, "coordinacio")
    if ACTIVE_STUDY.get() != STUDY_ID:
        raise HTTPException(404, "Aquesta acció de TrIA només està disponible a NEURO-RUTA 02.")


def _draft() -> dict[str, str]:
    now = state.sim_now()
    world = state.load_world()
    booking = min(
        (
            b for b in world.bookings
            if b["participant_id"] == PARTICIPANT_ID
            and b["estat"] == "confirmada"
            and b["inici"] >= now
        ),
        key=lambda b: (b["inici"], b["id"]),
        default=None,
    )
    if booking is None:
        raise HTTPException(404, "P001 no té cap cita confirmada a partir d’ara.")

    activity = world.for_participant(PARTICIPANT_ID).activities[booking["activity_id"]]
    starts = datetime.fromisoformat(booking["inici"])
    ends = datetime.fromisoformat(booking["fi"])
    day = f"{DAYS[starts.weekday()]} {starts.day} {MONTHS[starts.month - 1]} de {starts.year}"
    message = (
        "Hola! Us recordem la propera cita de l’estudi NEURO-RUTA 02.\n\n"
        f"Dia: {day}.\n"
        f"Hora: de {starts:%H:%M} a {ends:%H:%M}.\n"
        f"Lloc: edifici {activity['edifici']}, {activity['servei']}.\n"
        f"Activitat: {activity['nom']}.\n\n"
        "Porteu la targeta sanitària i la llista de medicaments habituals. "
        "Si feu servir ulleres o audiòfon, porteu-los també.\n\n"
        "Si no podeu venir, aviseu l’equip de l’estudi per acordar una altra data. Gràcies!"
    )
    return {"booking_id": booking["id"], "missatge": message}


@router.get("/recordatori")
def prepare_reminder(a: Actor = Depends(actor)):
    _check_access(a)
    return _draft()


@router.post("/recordatori")
def deliver_reminder(body: ReminderDelivery, a: Actor = Depends(actor)):
    _check_access(a)
    with db.transaction():
        draft = _draft()
        if draft["booking_id"] != body.booking_id or draft["missatge"] != body.missatge:
            raise HTTPException(
                409, "La propera cita ha canviat. Genera un recordatori nou abans d’enviar-lo."
            )

        channel = CHANNELS[body.canal]
        refs = {"booking_id": body.booking_id, "origen": "tria_demo"}
        existing = next(
            (
                n for n in db.all("notifications")
                if n.get("refs") == refs and n["canal"] == channel and n["cos"] == body.missatge
            ),
            None,
        )
        if existing:
            return existing

        notification = state.notify(
            PARTICIPANT_ID, "participant", "Recordatori de cita", draft["missatge"],
            canal=channel, refs=refs,
        )
        state.audit(
            a.nom, a.rol, "recordatori_cita", f"cita {body.booking_id}",
            f"S’ha simulat l’enviament del recordatori de {PARTICIPANT_ID} per {channel}.",
            refs={**refs, "participant_id": PARTICIPANT_ID, "notification_id": notification["id"]},
        )
        return notification
