"""Anàlisi de capacitat: compara la demanda de les activitats pendents amb l'oferta lliure dels recursos.

Permet anticipar saturació (E09) abans que es comprometi una finestra del protocol i
identificar el recurs i el període que limiten (E06).
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from planner import timeutil as tu
from planner.world import ACTIVE_BOOKING_STATES, World


def _task_window(world: World, p: dict[str, Any], visit: dict[str, Any], d0: int | None) -> tuple[int, int]:
    if d0 is not None:
        return d0 + visit["dia_min"], d0 + visit["dia_max"]
    lo = tu.day_index(tu.parse_date(p["d0_min"])) + visit["dia_min"]
    hi = tu.day_index(tu.parse_date(p["d0_max"])) + visit["dia_max"]
    return lo, hi


def capacity_report(world: World, groups: list[str] | None = None) -> list[dict[str, Any]]:
    now_day = tu.unit_day(world.now)
    free = world.free_map()
    buf_min = world.buffer_units * tu.UNIT_MIN
    groups = groups or sorted({r["grup"] for r in world.resources.values()})
    demand: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for pid, p in world.participants.items():
        proto = world.for_participant(pid)
        mine = [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ACTIVE_BOOKING_STATES]
        have = {(b["visit_id"], b["activity_id"]) for b in mine}
        d0 = None
        for c in proto.config.get("restriccions", []):
            if c["tipus"] == "dia_exacte_ancora":
                for v in c["visites"]:
                    a = next((b for b in mine if b["visit_id"] == v and b["activity_id"] == c["activitat"]), None)
                    if a:
                        d0 = tu.unit_day(tu.parse_datetime(a["inici"]))
        visits = {v["id"]: v for v in proto.visits}
        acts = proto.activities
        for vid, aid in proto.required_tasks(p):
            if (vid, aid) in have:
                continue
            lo, hi = _task_window(world, p, visits[vid], d0)
            lo = max(lo, now_day)
            if lo > hi:
                continue
            for g in acts[aid]["grups"]:
                if g in groups:
                    demand[g].append({"participant_id": pid, "visit_id": vid, "activity_id": aid, "min": acts[aid]["durada_min"] + buf_min, "lo": lo, "hi": hi})

    out = []
    for g in groups:
        items = demand.get(g, [])
        res_ids = world.resources_in_group(g)
        if not items:
            continue
        lo = min(i["lo"] for i in items)
        hi = max(i["hi"] for i in items)
        supply_by_day: dict[int, int] = defaultdict(int)
        for r in res_ids:
            for d, ivs in free.get(r, {}).items():
                if lo <= d <= hi:
                    supply_by_day[d] += sum(e - s for s, e in ivs) * tu.UNIT_MIN
        supply = sum(supply_by_day.values())
        need = sum(i["min"] for i in items)
        # Desglossament mensual: la demanda de cada activitat es reparteix entre els dies de la seva finestra
        monthly: dict[str, dict[str, float]] = defaultdict(lambda: {"demanda_min": 0.0, "oferta_min": 0.0})
        for d, mins in supply_by_day.items():
            monthly[tu.day_date(d).strftime("%Y-%m")]["oferta_min"] += mins
        for i in items:
            span = i["hi"] - i["lo"] + 1
            for d in range(i["lo"], i["hi"] + 1):
                monthly[tu.day_date(d).strftime("%Y-%m")]["demanda_min"] += i["min"] / span
        # Activitats que no tenen cap franja del grup dins la seva finestra
        stuck = []
        for i in items:
            if not any(supply_by_day.get(d, 0) >= i["min"] for d in range(i["lo"], i["hi"] + 1)):
                stuck.append(i)
        ratio = need / supply if supply else float("inf")
        if stuck or ratio > 1:
            nivell = "saturat"
        elif ratio > 0.7:
            nivell = "alerta"
        else:
            nivell = "ok"
        out.append(
            {
                "grup": g,
                "recursos": res_ids,
                "periode": {"inici": tu.day_date(lo).isoformat(), "fi": tu.day_date(hi).isoformat()},
                "demanda_min": need,
                "oferta_min": supply,
                "ratio": None if supply == 0 else round(ratio, 3),
                "nivell": nivell,
                "activitats_pendents": len(items),
                "sense_franja": [{k: (tu.day_date(v).isoformat() if k in ("lo", "hi") else v) for k, v in i.items()} for i in stuck],
                "mensual": [{"mes": m, "demanda_min": round(v["demanda_min"]), "oferta_min": round(v["oferta_min"])} for m, v in sorted(monthly.items())],
            }
        )
    return sorted(out, key=lambda x: ({"saturat": 0, "alerta": 1, "ok": 2}[x["nivell"]], x["grup"]))


def monthly_workload(world: World) -> dict[str, list[dict[str, Any]]]:
    """Càrrega mensual (minuts programats, pendents i oferta) per grup principal i en global."""
    now_day = tu.unit_day(world.now)
    buf_min = world.buffer_units * tu.UNIT_MIN
    all_groups = sorted({r["grup"] for r in world.resources.values()})
    res_to_group = {rid: r["grup"] for rid, r in world.resources.items()}

    # 1. Minuts ja programats per (grup, mes)
    booked: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    months_seen: set[str] = set()
    for b in world.bookings:
        if b["estat"] not in ACTIVE_BOOKING_STATES:
            continue
        start_u = tu.parse_datetime(b["inici"])
        end_u = tu.parse_datetime(b["fi"])
        dur_min = (end_u - start_u) * tu.UNIT_MIN
        mes = b["inici"][:7]
        months_seen.add(mes)
        seen_groups: set[str] = set()
        for rid in b["recursos"]:
            g = res_to_group.get(rid)
            if g and g not in seen_groups:
                booked[g][mes] += dur_min
                seen_groups.add(g)

    # 2. Minuts pendents repartits proporcionalment dins la finestra de cada visita
    pending: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for pid, p in world.participants.items():
        proto = world.for_participant(pid)
        mine = [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ACTIVE_BOOKING_STATES]
        have = {(b["visit_id"], b["activity_id"]) for b in mine}
        d0 = None
        for c in proto.config.get("restriccions", []):
            if c["tipus"] == "dia_exacte_ancora":
                for v in c["visites"]:
                    a = next((b for b in mine if b["visit_id"] == v and b["activity_id"] == c["activitat"]), None)
                    if a:
                        d0 = tu.unit_day(tu.parse_datetime(a["inici"]))
        visits = {v["id"]: v for v in proto.visits}
        acts = proto.activities
        for vid, aid in proto.required_tasks(p):
            if (vid, aid) in have:
                continue
            lo, hi = _task_window(world, p, visits[vid], d0)
            lo = max(lo, now_day)
            if lo > hi:
                continue
            span = hi - lo + 1
            dur_min = acts[aid]["durada_min"] + buf_min
            per_day = dur_min / span
            for d in range(lo, hi + 1):
                mes = tu.day_date(d).strftime("%Y-%m")
                months_seen.add(mes)
                for g in acts[aid]["grups"]:
                    pending[g][mes] += per_day

    if not months_seen:
        months_seen.add(world.now[:7])
    months = sorted(months_seen)

    # 3. Oferta total mensual per grup (descomptant tancaments)
    supply: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for g in all_groups:
        for rid in world.resources_in_group(g):
            for d, ivs in world.base_free.get(rid, {}).items():
                if d < now_day or d in world.closures:
                    continue
                mes = tu.day_date(d).strftime("%Y-%m")
                if mes in months_seen:
                    supply[g][mes] += sum(e - s for s, e in ivs) * tu.UNIT_MIN

    # Grups clínics principals per a l'agregat global (evita duplicar sala + professional)
    primary = [g for g in ("NEU", "ENF", "NPS", "RM", "PET") if g in all_groups] or all_groups

    def build_series(group_list: list[str]) -> list[dict[str, Any]]:
        rows = []
        for mes in months:
            prog = round(sum(booked[g][mes] for g in group_list))
            pend = round(sum(pending[g][mes] for g in group_list))
            ofer = round(sum(supply[g][mes] for g in group_list))
            ratio = round((prog + pend) / ofer, 3) if ofer else None
            rows.append({
                "mes": mes,
                "programat_min": prog,
                "pendent_min": pend,
                "oferta_min": ofer,
                "ratio": ratio,
            })
        return rows

    result: dict[str, list[dict[str, Any]]] = {"TOTS": build_series(primary)}
    for g in primary:
        result[g] = build_series([g])
    return result


def utilization(world: World, days: int = 56) -> list[dict[str, Any]]:
    """Ocupació per grup de recursos en les properes setmanes (reserves de l'estudi sobre temps disponible)."""
    start = tu.unit_day(world.now)
    end = start + days
    out = []
    for g in sorted({r["grup"] for r in world.resources.values()}):
        rids = world.resources_in_group(g)
        avail = sum(e - s for r in rids for d, ivs in world.base_free.get(r, {}).items() if start <= d < end and d not in world.closures for s, e in ivs) * tu.UNIT_MIN
        used = 0
        for b in world.bookings:
            if b["estat"] not in ACTIVE_BOOKING_STATES:
                continue
            d = tu.unit_day(tu.parse_datetime(b["inici"]))
            if start <= d < end:
                n = sum(1 for r in b["recursos"] if r in rids)
                used += n * (tu.parse_datetime(b["fi"]) - tu.parse_datetime(b["inici"])) * tu.UNIT_MIN
        out.append({"grup": g, "disponible_min": avail, "reservat_min": used, "ocupacio": round(used / avail, 3) if avail else None})
    return out
