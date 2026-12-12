"""Validador independent del solver: comprova totes les regles dures sobre un conjunt de reserves.

Serveix per verificar les propostes del motor i per detectar conflictes quan canvien
calendaris o disponibilitats (cites que deixen de ser vàlides).
"""

from __future__ import annotations

import itertools
from collections import defaultdict
from typing import Any

from planner import timeutil as tu
from planner.world import ACTIVE_BOOKING_STATES, World, subtract


def _v(regla: str, missatge: str, participant: str | None = None, ids: list[str] | None = None, gravetat: str = "conflicte") -> dict[str, Any]:
    return {"regla": regla, "missatge": missatge, "participant_id": participant, "booking_ids": ids or [], "gravetat": gravetat}


def _fmt(units: int) -> str:
    return tu.to_datetime(units).strftime("%d/%m %H:%M")


def validate(world: World, *, participants: list[str] | None = None, check_completeness: bool = True) -> list[dict[str, Any]]:
    acts = world.activities
    cfg = world.config
    buf = world.buffer_units
    active = [b for b in world.bookings if b["estat"] in ACTIVE_BOOKING_STATES]
    pids = participants or sorted({b["participant_id"] for b in active})
    out: list[dict[str, Any]] = []

    # --- R07: recursos (capacitat 1, dins de franja lliure, amb marge) ---------------
    calendar = world.free_map(exclude_participants=set(world.participants))  # només calendari + blocatges
    by_res: dict[str, list[tuple[int, int, dict]]] = defaultdict(list)
    for b in active:
        s, e = tu.parse_datetime(b["inici"]), tu.parse_datetime(b["fi"])
        for r in b["recursos"]:
            by_res[r].append((s, e, b))
    for r, items in by_res.items():
        items.sort(key=lambda x: x[0])
        for (s1, e1, b1), (s2, e2, b2) in itertools.pairwise(items):
            if s2 < e1 + buf:
                out.append(_v("R07", f"{r}: {b1['activity_id']} ({b1['participant_id']}) i {b2['activity_id']} ({b2['participant_id']}) se solapen o no respecten el marge de {buf * tu.UNIT_MIN} min.", b2["participant_id"], [b1["id"], b2["id"]]))
        for s, e, b in items:
            if b["participant_id"] not in pids or b["estat"] == "realitzada":
                continue
            fr = calendar.get(r, {}).get(tu.unit_day(s), [])
            if not any(fs <= s and e + buf <= fe for fs, fe in fr):
                out.append(_v("R07", f"{b['activity_id']} el {_fmt(s)} fa servir {r} fora d'una franja lliure (o bloquejada).", b["participant_id"], [b["id"]]))

    # --- Regles per participant -------------------------------------------------------
    reports = cfg.get("informes", {})
    hour_report = tu.hm_to_units(cfg["parametres"].get("hora_informe", "08:00"))
    for pid in pids:
        p = world.participants.get(pid)
        if not p:
            continue
        world_p = world.for_participant(pid)
        acts = world_p.activities
        cfg = world_p.config
        reports = cfg.get("informes", {})
        hour_report = tu.hm_to_units(cfg["parametres"].get("hora_informe", "08:00"))
        mine = [b for b in active if b["participant_id"] == pid]
        key = {f"{b['visit_id']}:{b['activity_id']}": b for b in mine}
        S = lambda b: tu.parse_datetime(b["inici"])  # noqa: E731
        E = lambda b: tu.parse_datetime(b["fi"])  # noqa: E731
        D = lambda b: tu.unit_day(S(b))  # noqa: E731

        def gap(a: dict, b: dict) -> int:
            aa, bb = acts[a["activity_id"]], acts[b["activity_id"]]
            rest = tu.min_to_units(cfg.get("descans_posterior_min", {}).get(a["activity_id"], 0))
            return max(rest, world_p.transfer_units(aa["edifici"], bb["edifici"]))

        # Completesa (obligatòries programades)
        if check_completeness:
            for v, a in world_p.required_tasks(p):
                if f"{v}:{a}" not in key:
                    out.append(_v("R11", f"{acts[a]['nom']} de la visita {v} no està programada.", pid, gravetat="pendent"))

        # R02: D0 i finestres
        anchor = None
        for c in cfg.get("restriccions", []):
            if c["tipus"] == "dia_exacte_ancora":
                for v in c["visites"]:
                    anchor = anchor or key.get(f"{v}:{c['activitat']}")
        if anchor:
            d0 = D(anchor)
            lo, hi = tu.day_index(tu.parse_date(p["d0_min"])), tu.day_index(tu.parse_date(p["d0_max"]))
            if not lo <= d0 <= hi:
                out.append(_v("R02", f"El D0 ({tu.day_date(d0):%d/%m}) és fora del rang del participant.", pid, [anchor["id"]]))
            vis = {v["id"]: v for v in world_p.visits}
            for b in mine:
                v = vis[b["visit_id"]]
                if not d0 + v["dia_min"] <= D(b) <= d0 + v["dia_max"]:
                    out.append(_v("R02", f"{acts[b['activity_id']]['nom']} ({b['visit_id']}) el {_fmt(S(b))} és fora de la finestra D0{v['dia_min']:+d}..D0{v['dia_max']:+d}.", pid, [b["id"]]))

        # R09: disponibilitat del participant
        for b in mine:
            if b["estat"] == "realitzada":
                continue
            wins = world.participant_windows(p, D(b))
            if not any(ws <= S(b) and E(b) <= we for ws, we in wins):
                out.append(_v("R09", f"{acts[b['activity_id']]['nom']} el {_fmt(S(b))} és fora de la disponibilitat del participant.", pid, [b["id"]]))

        # R07/R08: sense solapaments, descansos i trasllats
        ordered = sorted(mine, key=S)
        for a, b in itertools.pairwise(ordered):
            if D(a) == D(b) and S(b) < E(a) + gap(a, b):
                out.append(_v("R08", f"Entre {a['activity_id']} i {b['activity_id']} el {tu.day_date(D(a)):%d/%m} no hi ha el descans o trasllat mínim.", pid, [a["id"], b["id"]]))
        # R08: màxim diari
        per_day: dict[int, int] = defaultdict(int)
        for b in mine:
            per_day[D(b)] += E(b) - S(b)
        for d, units in per_day.items():
            if units * tu.UNIT_MIN > int(p["max_min_actius_dia"]):
                out.append(_v("R08", f"El {tu.day_date(d):%d/%m} té {units * tu.UNIT_MIN} min actius (màxim {p['max_min_actius_dia']}).", pid))

        # Regles del protocol
        visit_ids = [v["id"] for v in world_p.visits]
        for c in cfg.get("restriccions", []):
            vs = visit_ids if c.get("visites", "*") == "*" else c.get("visites", [])
            t, regla = c["tipus"], c["regla"]
            if t == "visites_sequencials":
                present = [v for v in visit_ids if any(b["visit_id"] == v for b in mine)]
                for v1, v2 in itertools.pairwise(present):
                    last = max((b for b in mine if b["visit_id"] == v1), key=E)
                    first = min((b for b in mine if b["visit_id"] == v2), key=S)
                    if S(first) < E(last):
                        out.append(_v(regla, f"La visita {v2} comença abans que tanqui la {v1}.", pid, [last["id"], first["id"]]))
                continue
            for v in vs:
                if t == "precedencia":
                    a, b = key.get(f"{v}:{c['abans']}"), key.get(f"{v}:{c['despres']}")
                    if a and b and S(b) < E(a):
                        out.append(_v(regla, f"{v}: {c['abans']} ha d'anar abans de {c['despres']}.", pid, [a["id"], b["id"]]))
                elif t in ("primera_de_visita", "ultima_de_visita"):
                    x = key.get(f"{v}:{c['activitat']}")
                    if not x:
                        continue
                    for b in mine:
                        if b["visit_id"] != v or b is x:
                            continue
                        if t == "primera_de_visita" and S(b) < E(x):
                            out.append(_v(regla, f"{v}: {b['activity_id']} és abans de {c['activitat']}, que ha de ser la primera.", pid, [x["id"], b["id"]]))
                        if t == "ultima_de_visita" and S(x) < E(b):
                            out.append(_v(regla, f"{v}: {b['activity_id']} és després de {c['activitat']}, que ha de ser l'última.", pid, [x["id"], b["id"]]))
                elif t == "despres_informe":
                    x = key.get(f"{v}:{c['activitat']}")
                    if not x:
                        continue
                    for req in c["requereix"]:
                        r = key.get(f"{v}:{req}")
                        if not r or req not in reports:
                            continue
                        days = int(reports[req]["dies"]) + int(p.get("retards_informe", {}).get(f"{v}:{req}", 0))
                        ready = (D(r) + days) * tu.UNITS_PER_DAY + hour_report
                        if S(x) < ready:
                            out.append(_v(regla, f"{v}: {c['activitat']} el {_fmt(S(x))} és abans de l'informe de {req} ({_fmt(ready)}).", pid, [x["id"], r["id"]]))
                elif t == "dia_exacte_ancora":
                    pass  # coberta per R02
                elif t == "dies_diferents":
                    xs = [key.get(f"{v}:{a}") for a in c["activitats"]]
                    xs = [x for x in xs if x]
                    for a, b in itertools.combinations(xs, 2):
                        if D(a) == D(b):
                            out.append(_v(regla, f"{v}: {a['activity_id']} i {b['activity_id']} han de ser en dies diferents.", pid, [a["id"], b["id"]]))
    # Elimina duplicats exactes
    seen, unique = set(), []
    for v in out:
        k = (v["regla"], v["missatge"])
        if k not in seen:
            seen.add(k)
            unique.append(v)
    return unique


def blocked_bookings(world: World) -> list[dict[str, Any]]:
    """Reserves vigents que cauen en un blocatge de recurs (per detectar afectació)."""
    hits = []
    buf = world.buffer_units
    for b in world.bookings:
        if b["estat"] not in ("confirmada", "proposada"):
            continue
        s, e = tu.parse_datetime(b["inici"]), tu.parse_datetime(b["fi"]) + buf
        for blk in world.blocks:
            if blk["resource_id"] in b["recursos"]:
                bs, be = tu.parse_datetime(blk["inici"]), tu.parse_datetime(blk["fi"])
                if s < be and bs < e:
                    hits.append(b)
                    break
    return hits


__all__ = ["validate", "blocked_bookings", "subtract"]
