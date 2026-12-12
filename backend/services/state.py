"""Accés a l'estat persistit: construeix el `World` del motor i registra canvis."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from database import db
from config import ACTIVE_STUDY
from planner import timeutil as tu
from planner.world import World, build_base_free

_base_free_cache: dict[str, Any] = {}


def active_protocol() -> dict[str, Any]:
    studies = db.all("studies")
    if not studies:
        raise RuntimeError("No hi ha cap estudi importat. Executa scripts/import_data.py.")
    return db.get("protocols", studies[0]["protocol_actiu"])


def sim_now() -> str:
    return db.kv_get("sim_now", "2027-02-01T00:00")


def set_sim_now(value: str) -> None:
    db.kv_set("sim_now", value)


def base_free():
    key = ACTIVE_STUDY.get()
    if key not in _base_free_cache:
        _base_free_cache[key] = build_base_free(db.all("calendar"))
    return _base_free_cache[key]


def invalidate_cache() -> None:
    _base_free_cache.clear()


def protocols_by_study() -> dict[str, dict[str, Any]]:
    return {s["id"]: db.get("protocols", s["protocol_actiu"]) for s in db.all("studies")}


def load_world() -> World:
    protocols = protocols_by_study()
    return World(
        protocol=active_protocol(),
        protocols=protocols,
        participants={p["id"]: p for p in db.all("participants")},
        resources={r["id"]: r for r in db.all("resources")},
        base_free=base_free(),
        closures={tu.day_index(tu.parse_date(c["data"])) for c in db.all("closures")},
        blocks=db.all("resource_blocks"),
        bookings=db.all("bookings"),
        now=tu.parse_datetime(sim_now()),
    )


def next_id(prefix: str, width: int = 4) -> str:
    with db._lock:
        seq = db.kv_get("seq", {})
        n = int(seq.get(prefix, 0)) + 1
        seq[prefix] = n
        db.kv_set("seq", seq)
    return f"{prefix}{n:0{width}d}"


def audit(actor: str, rol: str, accio: str, entitat: str, descripcio: str, *, abans: Any = None, despres: Any = None, motiu: str = "", validacio: str = "no_requerida", refs: dict[str, Any] | None = None) -> dict[str, Any]:
    entry = {
        "id": next_id("H", 6),
        "at": sim_now(),
        "registrat_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        "actor": actor,
        "rol": rol,
        "accio": accio,
        "entitat": entitat,
        "descripcio": descripcio,
        "abans": abans,
        "despres": despres,
        "motiu": motiu,
        "validacio": validacio,
        "refs": refs or {},
    }
    db.put("audit", entry["id"], entry)
    return entry


def notify(destinatari: str, tipus_destinatari: str, titol: str, cos: str, *, canal: str = "intern", refs: dict[str, Any] | None = None) -> dict[str, Any]:
    n = {
        "id": next_id("N", 5),
        "at": sim_now(),
        "destinatari": destinatari,
        "tipus_destinatari": tipus_destinatari,
        "titol": titol,
        "cos": cos,
        "canal": canal,
        "llegida": False,
        "refs": refs or {},
    }
    db.put("notifications", n["id"], n)
    return n
