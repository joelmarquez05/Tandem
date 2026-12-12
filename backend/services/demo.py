"""Reinici ràpid al punt d'inici de la demostració.

Prepara i desa una instantània (`snapshot:demo`) amb NEURO-RUTA 02 a les dades
inicials (31/01/2027) i la proposta base dels 10 participants ja calculada i
pendent de validació, de manera que cada reinici posterior és instantani.
"""

from __future__ import annotations

from typing import Any

from config import ACTIVE_STUDY, DEFAULT_STUDY, STUDIES
from database import db
from services import planning, state
from services.importer import DYNAMIC_COLLECTIONS

DEMO_STRATEGIES = ["equilibrada", "menys_dies", "primera_data"]

_PLA_KEYS = ("snapshot:pla_validat", "snapshot:pla_validat:sim_now", "snapshot:pla_validat:alerts")
_DEMO_KEYS = (
    "snapshot:demo",
    "snapshot:demo:sim_now",
    "snapshot:demo:alerts",
    "snapshot:demo:seq",
    "snapshot:demo:revision",
    "snapshot:demo:proposal_id",
)


def _restore_initial_current(*, clear_demo: bool = False) -> None:
    snap = db.kv_get("snapshot:inicial")
    if not snap:
        raise ValueError("No hi ha cap instantània inicial disponible")
    db.restore_collections(snap)
    db.kv_set("alert_state", db.kv_get("snapshot:inicial:alerts", {}))
    db.kv_set("seq", {})
    db.kv_set("revision", 0)
    state.set_sim_now(db.kv_get("snapshot:inicial:sim_now", "2027-02-01T00:00"))
    for k in _PLA_KEYS:
        db.kv_delete(k)
    db.kv_delete("demo_building_id")
    if clear_demo:
        for k in _DEMO_KEYS:
            db.kv_delete(k)


def _restore_demo_current() -> str | None:
    snap = db.kv_get("snapshot:demo")
    if not snap:
        return None
    db.restore_collections(snap)
    db.kv_set("alert_state", db.kv_get("snapshot:demo:alerts", {}))
    db.kv_set("seq", db.kv_get("snapshot:demo:seq", {}))
    db.kv_set("revision", db.kv_get("snapshot:demo:revision", 0))
    state.set_sim_now(db.kv_get("snapshot:demo:sim_now", "2027-02-01T00:00"))
    for k in _PLA_KEYS:
        db.kv_delete(k)
    db.kv_delete("demo_building_id")
    return db.kv_get("snapshot:demo:proposal_id")


def _on_demo_proposal_done(proposal: dict[str, Any]) -> None:
    db.kv_delete("demo_building_id")
    if proposal.get("estat") != "pendent_validacio":
        return
    db.kv_set("snapshot:demo", db.collections_snapshot(DYNAMIC_COLLECTIONS))
    db.kv_set("snapshot:demo:sim_now", proposal.get("base_clock", state.sim_now()))
    db.kv_set("snapshot:demo:alerts", {})
    db.kv_set("snapshot:demo:seq", db.kv_get("seq", {}))
    db.kv_set("snapshot:demo:revision", proposal.get("base_revision", 0))
    db.kv_set("snapshot:demo:proposal_id", proposal["id"])


def demo_status() -> dict[str, Any]:
    token = ACTIVE_STUDY.set(DEFAULT_STUDY)
    try:
        has_snap = db.kv_get("snapshot:demo") is not None
        building_id = db.kv_get("demo_building_id")
        if building_id:
            prop = db.get("proposals", building_id)
            if prop and prop["estat"] == "calculant":
                return {
                    "estat": "preparant",
                    "preparada": has_snap,
                    "proposta_id": building_id,
                    "progres": prop.get("progres"),
                    "estudi": DEFAULT_STUDY,
                }
        if has_snap:
            return {
                "estat": "llest",
                "preparada": True,
                "proposta_id": db.kv_get("snapshot:demo:proposal_id"),
                "progres": None,
                "estudi": DEFAULT_STUDY,
            }
        return {
            "estat": "pendent",
            "preparada": False,
            "proposta_id": None,
            "progres": None,
            "estudi": DEFAULT_STUDY,
        }
    finally:
        ACTIVE_STUDY.reset(token)


def reset_demo(actor: str, *, mode: str = "demo", recalcular: bool = False) -> dict[str, Any]:
    if mode not in ("demo", "inicial"):
        raise ValueError("Mode de reinici no reconegut")

    # Deixa nets tots els altres assaigs del catàleg (p. ex. MEMÒRIA 01 i HORITZÓ 03).
    for sid in STUDIES:
        if sid == DEFAULT_STUDY:
            continue
        tok = ACTIVE_STUDY.set(sid)
        try:
            with db.transaction():
                if db.kv_get("snapshot:inicial"):
                    _restore_initial_current(clear_demo=False)
        finally:
            ACTIVE_STUDY.reset(tok)

    tok = ACTIVE_STUDY.set(DEFAULT_STUDY)
    try:
        if mode == "inicial":
            with db.transaction():
                _restore_initial_current(clear_demo=False)
            return {
                "estat": "llest",
                "mode": "inicial",
                "instantani": True,
                "proposta_id": None,
                "estudi": DEFAULT_STUDY,
            }

        with db.transaction():
            if not recalcular:
                building_id = db.kv_get("demo_building_id")
                if building_id:
                    prop = db.get("proposals", building_id)
                    if prop and prop["estat"] == "calculant":
                        return {
                            "estat": "preparant",
                            "mode": "demo",
                            "instantani": False,
                            "proposta_id": building_id,
                            "progres": prop.get("progres"),
                            "estudi": DEFAULT_STUDY,
                        }
                pid = _restore_demo_current()
                if pid is not None:
                    return {
                        "estat": "llest",
                        "mode": "demo",
                        "instantani": True,
                        "proposta_id": pid,
                        "estudi": DEFAULT_STUDY,
                    }

            _restore_initial_current(clear_demo=recalcular)

        prop = planning.plan_initial(
            None,
            DEMO_STRATEGIES,
            actor,
            on_complete=_on_demo_proposal_done,
        )
        with db.transaction():
            cur = db.get("proposals", prop["id"])
            if cur and cur["estat"] == "calculant":
                db.kv_set("demo_building_id", prop["id"])
        return {
            "estat": "preparant",
            "mode": "demo",
            "instantani": False,
            "proposta_id": prop["id"],
            "progres": prop.get("progres"),
            "estudi": DEFAULT_STUDY,
        }
    finally:
        ACTIVE_STUDY.reset(tok)
