"""Restableix les dades inicials per fer la planificació de la demo en directe."""

from __future__ import annotations

from typing import Any

from config import ACTIVE_STUDY, DEFAULT_STUDY, STUDIES
from database import db
from services import state, studies


_RESET_KEYS = (
    "snapshot:pla_validat",
    "snapshot:pla_validat:sim_now",
    "snapshot:pla_validat:alerts",
    "snapshot:demo",
    "snapshot:demo:sim_now",
    "snapshot:demo:alerts",
    "snapshot:demo:seq",
    "snapshot:demo:revision",
    "snapshot:demo:proposal_id",
    "demo_building_id",
)


def _restore_initial_current(snapshot: dict[str, Any]) -> None:
    db.restore_collections({**snapshot, "proposals": []})
    db.kv_set("alert_state", db.kv_get("snapshot:inicial:alerts", {}))
    db.kv_set("seq", {})
    db.kv_set("revision", 0)
    state.set_sim_now(db.kv_get("snapshot:inicial:sim_now", "2027-02-01T00:00"))
    for key in _RESET_KEYS:
        db.kv_delete(key)


def demo_status() -> dict[str, Any]:
    token = ACTIVE_STUDY.set(DEFAULT_STUDY)
    try:
        disponible = bool(db.kv_get("snapshot:inicial"))
        return {
            "estat": "llest" if disponible else "pendent",
            "preparada": disponible,
            "proposta_id": None,
            "progres": None,
            "estudi": DEFAULT_STUDY,
        }
    finally:
        ACTIVE_STUDY.reset(token)


def reset_demo(*, mode: str = "demo") -> dict[str, Any]:
    if mode not in ("demo", "inicial"):
        raise ValueError("Mode de reinici no reconegut")
    if not demo_status()["preparada"]:
        raise ValueError("No hi ha cap instantània inicial disponible")

    studies.remove_created_studies()
    for sid in studies.DEMO_STUDY_IDS:
        if sid not in STUDIES:
            continue
        token = ACTIVE_STUDY.set(sid)
        try:
            with db.transaction():
                snapshot = db.kv_get("snapshot:inicial")
                if snapshot:
                    _restore_initial_current(snapshot)
        finally:
            ACTIVE_STUDY.reset(token)

    return {
        "estat": "llest",
        "mode": mode,
        "instantani": True,
        "proposta_id": None,
        "estudi": DEFAULT_STUDY,
    }
