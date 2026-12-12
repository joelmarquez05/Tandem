"""Explica per què no hi ha cap agenda vàlida (R11).

Tres nivells, del més concret al més general:
1. Activitats sense cap franja possible dins la finestra (recurs, disponibilitat o tots dos).
2. Visites que demanen més minuts actius dels que caben en els dies possibles.
3. Nucli d'inviabilitat del solver: quina combinació de regles no es pot complir alhora.
"""

from __future__ import annotations

from typing import Any

from ortools.sat.python import cp_model

from planner import timeutil as tu
from planner.world import Interval

FAMILY_TEXT = {
    "R02:finestra": ("R02", "Finestres de visita relatives al D0"),
    "R08:descans_trasllat": ("R08", "Descansos i trasllats entre activitats"),
    "R08:maxim_diari": ("R08", "Màxim de minuts actius per dia del participant"),
    "R12:ordre_visites": ("R12", "Ordre seqüencial de les visites"),
    "R07:capacitat_recursos": ("R07", "Capacitat dels recursos lliures (cada recurs atén una activitat alhora, amb 10 min de preparació)"),
}


def _family_text(f: str) -> tuple[str, str]:
    if f in FAMILY_TEXT:
        return FAMILY_TEXT[f]
    rule, _, detail = f.partition(":")
    pretty = (
        detail.replace("_primera", " ha de ser la primera activitat")
        .replace("_ultima", " ha de ser l'última activitat")
        .replace("informe_", "esperar l'informe de ")
        .replace("_D0", " el dia D0")
        .replace("dies_diferents", "activitats en dies diferents")
        .replace("<", " abans de ")
    )
    return rule, pretty


def _fmt_day(d: int) -> str:
    return tu.day_date(d).strftime("%d/%m/%Y")


def diagnose(inp, free: dict[str, dict[int, list[Interval]]]) -> list[dict[str, Any]]:
    world = inp.world
    acts = world.activities
    causes: list[dict[str, Any]] = []
    buf = world.buffer_units
    earliest_day = tu.unit_day(inp.earliest)

    # 1. Activitats sense cap franja possible
    for t in inp.tasks:
        if t.fixed or t.days:
            continue
        lo, hi = inp.visit_day_range(t.visit)
        lo = max(lo, earliest_day)
        a = acts[t.activity]
        visit_name = inp.visit_by_id[t.visit]["nom"]
        base = {
            "visita": t.visit,
            "activitat": t.activity,
            "periode": {"inici": tu.day_date(lo).isoformat(), "fi": tu.day_date(hi).isoformat()},
        }
        if lo > hi:
            causes.append({**base, "regles": ["R02"], "tipus": "finestra_tancada",
                           "titol": f"La finestra de {visit_name} ja s'ha tancat",
                           "detall": f"{a['nom']} s'havia de fer com a molt tard el {_fmt_day(hi)}."})
            continue
        avail_days = [d for d in range(lo, hi + 1) if world.participant_windows(inp.p, d)]
        if not avail_days:
            causes.append({**base, "regles": ["R09", "R02"], "tipus": "disponibilitat_participant",
                           "titol": f"El participant no té cap dia disponible per a {visit_name}",
                           "detall": f"Entre el {_fmt_day(lo)} i el {_fmt_day(hi)} no hi ha cap franja del participant."})
            continue
        blocked_groups = []
        for g in t.groups:
            has_slot = False
            for r in world.resources_in_group(g):
                for d in range(lo, hi + 1):
                    if any(e - s >= t.dur + buf for s, e in free.get(r, {}).get(d, [])):
                        has_slot = True
                        break
                if has_slot:
                    break
            if not has_slot:
                blocked_groups.append(g)
        if blocked_groups:
            names = ", ".join(blocked_groups)
            causes.append({**base, "regles": ["R07", "R02"], "tipus": "saturacio_recurs", "grups": blocked_groups,
                           "titol": f"No hi ha cap franja lliure de {names} per a {a['nom']}",
                           "detall": f"Cap recurs del grup {names} té {a['durada_min']} min lliures (més {world.config['parametres'].get('marge_recurs_min', 0)} min de preparació) entre el {_fmt_day(lo)} i el {_fmt_day(hi)}. Cal valorar franges extraordinàries."})
            continue
        causes.append({**base, "regles": ["R07", "R09"], "tipus": "sense_coincidencia",
                       "titol": f"{a['nom']}: els recursos i el participant no coincideixen",
                       "detall": f"Hi ha franges lliures dels recursos i dies disponibles del participant entre el {_fmt_day(lo)} i el {_fmt_day(hi)}, però mai alhora amb {a['durada_min']} min seguits."})
    if causes:
        return causes

    # 2. Capacitat diària de cada visita
    cap_min = inp.cap * tu.UNIT_MIN
    for v in inp.visits:
        ts = [t for t in inp.tasks if t.visit == v["id"] and not t.fixed]
        if not ts:
            continue
        need = sum(t.dur for t in ts) * tu.UNIT_MIN
        best = 0
        best_days: list[int] = []
        anchor = inp._anchor_task()
        d0_options = range(inp.d0_min, inp.d0_max + 1)
        if anchor and not anchor.fixed:
            # El D0 ha de coincidir amb un dia possible de l'activitat àncora
            d0_options = [d for d in d0_options if d in anchor.days]
        for d0 in d0_options:
            days = [d for d in range(max(d0 + v["dia_min"], earliest_day), d0 + v["dia_max"] + 1)]
            cap = 0
            used = []
            for d in days:
                win = sum(e - s for s, e in world.participant_windows(inp.p, d)) * tu.UNIT_MIN
                if win:
                    cap += min(cap_min, win)
                    used.append(d)
            if cap > best:
                best, best_days = cap, used
        if need > best:
            dies = ", ".join(_fmt_day(d) for d in best_days) or "cap"
            causes.append({"visita": v["id"], "regles": ["R08", "R09", "R02"], "tipus": "capacitat_visita",
                           "titol": f"{v['nom']} demana {need} min actius i només en caben {best}",
                           "detall": f"Dies possibles dins la finestra: {dies}. El màxim diari del participant és de {cap_min} min i la seva disponibilitat limita cada dia."})
    if causes:
        return causes

    # 3. Nucli d'inviabilitat del solver
    from planner.engine import ModelBuilder

    builder = ModelBuilder(inp, "equilibrada", assumptions=True)
    if not builder.build():
        return [{"regles": ["R11"], "tipus": "desconegut", "titol": "No s'ha pogut construir cap agenda", "detall": "Hi ha activitats sense cap franja compatible."}]
    builder.m.ClearObjective()
    builder.m.AddAssumptions(list(builder.families.values()))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10
    solver.parameters.num_workers = 1
    status = solver.Solve(builder.m)
    if status == cp_model.INFEASIBLE:
        core_idx = set(solver.SufficientAssumptionsForInfeasibility())
        core = [name for name, var in builder.families.items() if var.Index() in core_idx]
        rules = sorted({_family_text(f)[0] for f in core})
        items = []
        for f in core:
            text = _family_text(f)[1]
            if f.endswith(":dies_diferents"):
                pairs = [c["activitats"] for c in world.config.get("restriccions", []) if c["tipus"] == "dies_diferents"]
                names = [" i ".join(acts[a]["nom"] for a in pair if a in acts) for pair in pairs]
                text = f"{'; '.join(names)} han de ser en dies diferents"
            items.append(text)
        if not items:
            return [{"regles": ["R07", "R09", "R02"], "tipus": "combinacio_regles",
                     "titol": "No hi ha prou franges compatibles",
                     "detall": "Les franges lliures dels recursos, la disponibilitat del participant i les finestres del protocol no deixen cap combinació vàlida. Cal valorar més disponibilitat."}]
        return [{"regles": rules, "tipus": "combinacio_regles",
                 "titol": "Aquestes regles no es poden complir alhora",
                 "detall": "; ".join(items) + ". Cal valorar més disponibilitat o una redistribució, sense relaxar el protocol.",
                 "nucli": core}]
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return [{"regles": [], "tipus": "temps_esgotat", "titol": "El càlcul ha esgotat el temps",
                 "detall": "Existeix una agenda vàlida però el solver no l'ha trobada a temps. Torna-ho a provar."}]
    return [{"regles": ["R11"], "tipus": "desconegut", "titol": "No s'ha trobat cap agenda vàlida",
             "detall": "El solver no ha pogut demostrar ni trobar una solució en el temps disponible."}]
