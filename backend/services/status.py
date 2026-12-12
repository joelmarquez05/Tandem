"""Estats derivats (model operatiu orientatiu del protocol, apartat 07).

Els estats es calculen a partir de les reserves i del rellotge de simulació, de manera
que sempre són coherents amb l'agenda i no cal mantenir-los a mà.
"""

from __future__ import annotations

from typing import Any

from planner import timeutil as tu
from planner.world import World

LIVE = {"confirmada", "proposada", "realitzada", "en_curs"}


def booking_state(b: dict[str, Any], now: int) -> str:
    """Una cita confirmada que ja ha acabat es considera realitzada en la simulació."""
    if b["estat"] == "confirmada" and tu.parse_datetime(b["fi"]) <= now:
        return "realitzada"
    if b["estat"] == "confirmada" and tu.parse_datetime(b["inici"]) <= now:
        return "en_curs"
    return b["estat"]


def result_state(world: World, b: dict[str, Any], participant: dict[str, Any]) -> dict[str, Any] | None:
    proto = world.for_participant(participant["id"])
    rep = proto.config.get("informes", {}).get(b["activity_id"])
    if not rep:
        return None
    extra = int(participant.get("retards_informe", {}).get(f"{b['visit_id']}:{b['activity_id']}", 0))
    hour = tu.hm_to_units(proto.config["parametres"].get("hora_informe", "08:00"))
    ready = (tu.unit_day(tu.parse_datetime(b["inici"])) + int(rep["dies"]) + extra) * tu.UNITS_PER_DAY + hour
    st = booking_state(b, world.now)
    if st != "realitzada":
        estat = "pendent_prova"
    elif world.now >= ready:
        estat = "disponible"
    else:
        estat = "pendent"
    return {"nom": rep["nom"], "disponible_at": tu.iso(ready), "estat": estat}


def participant_summary(world: World, pid: str) -> dict[str, Any]:
    p = world.participants[pid]
    proto = world.for_participant(pid)
    acts = proto.activities
    now = world.now
    mine = [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in LIVE]
    by_key = {f"{b['visit_id']}:{b['activity_id']}": b for b in mine}
    required = proto.required_tasks(p)
    anchor = None
    for c in proto.config.get("restriccions", []):
        if c["tipus"] == "dia_exacte_ancora":
            for v in c["visites"]:
                anchor = anchor or by_key.get(f"{v}:{c['activitat']}")
    d0 = anchor["inici"][:10] if anchor else None
    d0_idx = tu.day_index(tu.parse_date(d0)) if d0 else None

    visits = []
    current = None
    for v in proto.visits:
        tasks = [(vv, a) for vv, a in required if vv == v["id"]]
        if not tasks:
            continue
        procs = []
        for _, a in tasks:
            b = by_key.get(f"{v['id']}:{a}")
            st = booking_state(b, now) if b else "pendent"
            procs.append(
                {
                    "activity_id": a,
                    "nom": acts[a]["nom"],
                    "servei": acts[a]["servei"],
                    "durada_min": acts[a]["durada_min"],
                    "estat": {"confirmada": "programat", "proposada": "proposat", "realitzada": "realitzat", "en_curs": "en_curs"}.get(st, st),
                    "booking": b,
                    "resultat": result_state(world, b, p) if b else None,
                    "condicional": proto.protocol["soa"].get(a, {}).get(v["id"]) == "O",
                }
            )
        states = [x["estat"] for x in procs]
        if all(s == "realitzat" for s in states):
            vst = "completada"
        elif any(s in ("realitzat", "en_curs") for s in states):
            vst = "en_curs"
        elif all(s in ("programat",) for s in states):
            vst = "programada"
        elif any(s in ("programat", "proposat") for s in states):
            vst = "parcialment_programada" if any(s == "pendent" for s in states) else "proposada"
        else:
            vst = "pendent"
        if vst != "completada" and current is None:
            current = v["id"]
        window = None
        if d0_idx is not None:
            window = {"inici": tu.day_date(d0_idx + v["dia_min"]).isoformat(), "fi": tu.day_date(d0_idx + v["dia_max"]).isoformat()}
        else:
            lo = tu.day_index(tu.parse_date(p["d0_min"])) + v["dia_min"]
            hi = tu.day_index(tu.parse_date(p["d0_max"])) + v["dia_max"]
            window = {"inici": tu.day_date(lo).isoformat(), "fi": tu.day_date(hi).isoformat(), "estimada": True}
        dates = sorted({x["booking"]["inici"][:10] for x in procs if x["booking"]})
        visits.append(
            {
                "visit_id": v["id"],
                "nom": v["nom"],
                "estat": vst,
                "finestra": window,
                "dies": dates,
                "procediments": procs,
                "programats": sum(1 for s in states if s != "pendent"),
                "total": len(states),
            }
        )

    # Fase del participant
    def visit_state(vid):
        return next((v["estat"] for v in visits if v["visit_id"] == vid), None)

    first = visits[0]["visit_id"] if visits else None
    last = visits[-1]["visit_id"] if visits else None
    if p.get("retirat"):
        fase = "retirat"
    elif last and visit_state(last) == "completada":
        fase = "finalitzat"
    elif first and visit_state(first) != "completada":
        # Selecció en curs: si ja s'han fet les proves però falta la validació, pendent d'elegibilitat
        sel = visits[0]
        done = {x["activity_id"] for x in sel["procediments"] if x["estat"] == "realitzat"}
        fase = "pendent_elegibilitat" if done and len(done) >= len(sel["procediments"]) - 2 else "seleccio"
    else:
        fase = "actiu"
    pending = sum(1 for v in visits for x in v["procediments"] if x["estat"] == "pendent")
    next_b = min((b for b in mine if tu.parse_datetime(b["inici"]) >= now and b["estat"] in ("confirmada", "proposada")), key=lambda b: b["inici"], default=None)
    return {
        "id": pid,
        "study_id": p["study_id"],
        "fase": fase,
        "visita_actual": current,
        "d0": d0,
        "d0_preferit": p["d0_preferit"],
        "d0_rang": {"inici": p["d0_min"], "fi": p["d0_max"]},
        "accepta_tau": p["accepta_tau"],
        "elegible_tau": p["elegible_tau"],
        "acompanyant_nps": p["acompanyant_nps"],
        "max_min_actius_dia": p["max_min_actius_dia"],
        "preferencia": p["preferencia"],
        "disponibilitat": p["disponibilitat"],
        "retards_informe": p.get("retards_informe", {}),
        "visites": visits,
        "pendents_programar": pending,
        "activitats_total": len(required),
        "dies_presencials": len({b["inici"][:10] for b in mine}),
        "propera_cita": next_b,
    }
