"""Alertes i avisos interns (model del protocol, apartat 07).

Les alertes es calculen a partir de l'estat actual, de manera que desapareixen soles quan
es resol la causa. Coordinació en pot canviar la prioritat i marcar-les com a revisades.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from database import db
from planner import timeutil as tu
from planner.validator import validate
from planner.world import World
from services import state
from services.capacity import capacity_report
from services.status import participant_summary

PRIORITY = {"critica": 0, "conflicte": 1, "pendent_validacio": 2, "operativa": 3, "preventiva": 4, "informativa": 5}


def _a(aid: str, tipus: str, titol: str, detall: str, *, href: str | None = None, accio: str | None = None, refs: dict[str, Any] | None = None, seccio: str | None = None) -> dict[str, Any]:
    return {"id": aid, "tipus": tipus, "titol": titol, "detall": detall, "href": href, "accio": accio, "refs": refs or {}, "seccio": seccio}


def compute_alerts(world: World | None = None) -> list[dict[str, Any]]:
    world = world or state.load_world()
    out: list[dict[str, Any]] = []
    now_date = tu.to_datetime(world.now).date()

    # Crítiques: incidències escalades i propostes inviables
    for inc in db.all("incidents"):
        if inc["estat"] == "escalada":
            out.append(_a(f"inc-esc-{inc['id']}", "critica", f"Sense agenda vàlida: {inc['titol']}", "La incidència s'ha escalat. Cal valorar capacitat addicional o redistribució sense relaxar el protocol.", href=f"/incidencies/{inc['id']}", accio="Revisar", refs={"incident_id": inc["id"]}))
        elif inc["estat"] == "oberta":
            n = len(inc.get("impacte", {}).get("cites_afectades", []))
            out.append(_a(f"inc-open-{inc['id']}", "informativa" if not n else "operativa", f"Incidència oberta: {inc['titol']}", f"{n} cites afectades. Calcula alternatives per reprogramar." if n else "Encara no afecta cap cita vigent.", href=f"/incidencies/{inc['id']}", accio="Calcular alternatives", refs={"incident_id": inc["id"]}))
    proposals = db.all("proposals")
    has_pending_plan = any(p["estat"] == "pendent_validacio" and not p.get("incident_id") for p in proposals)
    for p in proposals:
        if p["estat"] == "pendent_validacio":
            out.append(_a(f"prop-{p['id']}", "pendent_validacio", f"Pendent de validar: {p['titol']}", "Revisa les alternatives i l'impacte en cites confirmades abans d'aplicar-les.", href=f"/propostes/{p['id']}", accio="Revisar alternatives", refs={"proposal_id": p["id"]}))
        elif p["estat"] == "inviable" and not (p.get("incident_id") and (db.get("incidents", p["incident_id"]) or {}).get("estat") in ("escalada", "descartada", "resolta")):
            out.append(_a(f"prop-inv-{p['id']}", "critica", f"No hi ha agenda vàlida: {p['titol']}", "El motor ha identificat la causa. Revisa-la i escala-la si cal.", href=f"/propostes/{p['id']}", accio="Veure la causa", refs={"proposal_id": p["id"]}))

    # Conflictes a l'agenda vigent
    violations = validate(world, check_completeness=False)
    by_rule: dict[str, list[dict[str, Any]]] = {}
    for v in violations:
        by_rule.setdefault(v["participant_id"] or "-", []).append(v)
    for pid, vs in by_rule.items():
        out.append(_a(f"conf-{pid}", "conflicte", f"{pid}: {len(vs)} conflictes a l'agenda", vs[0]["missatge"], href=f"/participants/{pid}" if pid != "-" else "/agenda", accio="Revisar", refs={"participant_id": pid, "regles": sorted({v['regla'] for v in vs})}))

    # Operatives: activitats pendents de programar (només si no hi ha ja una proposta base pendent de validar), resultats pendents, sol·licituds
    summaries = {pid: participant_summary(world, pid) for pid in world.participants}
    unplanned = [s for s in summaries.values() if s["pendents_programar"] > 0]
    if unplanned and not has_pending_plan:
        total = sum(s["pendents_programar"] for s in unplanned)
        out.append(_a("op-unplanned", "operativa", f"{len(unplanned)} participants amb activitats sense programar", f"{total} activitats obligatòries o activades encara no tenen cita.", href="/planificacio", accio="Planificar", refs={"participants": [s["id"] for s in unplanned]}))
    for s in summaries.values():
        for v in s["visites"]:
            for x in v["procediments"]:
                r = x.get("resultat")
                if r and r["estat"] == "pendent":
                    out.append(_a(f"res-{s['id']}-{v['visit_id']}-{x['activity_id']}", "operativa", f"{s['id']}: resultat pendent ({r['nom']})", f"Disponible a partir del {r['disponible_at'].replace('T', ' a les ')}. Condiciona la validació de la visita {v['visit_id']}.", href=f"/participants/{s['id']}", refs={"participant_id": s["id"]}))
    for r in db.all("requests"):
        if r["estat"] == "pendent":
            out.append(_a(f"req-{r['id']}", "operativa", f"{r['participant_id']} demana un canvi de cita", r["motiu"] or "Sol·licitud des del portal del participant", href="/sollicituds", accio="Gestionar", refs={"request_id": r["id"]}))

    # Preventives: disponibilitat no confirmada i capacitat
    horizon = now_date + timedelta(days=30)
    by_section: dict[str, list[dict[str, Any]]] = {}
    for res in world.resources.values():
        if tu.parse_date(res["disponibilitat_confirmada_fins"]) < horizon:
            by_section.setdefault(res["seccio"], []).append(res)
    for sec, items in by_section.items():
        names = ", ".join(r["id"] for r in items)
        out.append(_a(f"disp-{sec}", "preventiva", f"{sec}: disponibilitat sense confirmar", f"{names} no té la disponibilitat confirmada per als propers 30 dies.", href="/recursos", accio="Enviar recordatori", refs={"recursos": [r["id"] for r in items]}, seccio=sec))
    for c in capacity_report(world):
        if c["nivell"] == "saturat":
            n = len(c["sense_franja"])
            detall = f"Demanda de {c['demanda_min']} min davant de {c['oferta_min']} min lliures entre el {c['periode']['inici']} i el {c['periode']['fi']}."
            if n:
                detall += f" {n} activitats no tenen cap franja dins la seva finestra."
            out.append(_a(f"cap-{c['grup']}", "critica" if n else "preventiva", f"Saturació prevista del grup {c['grup']}", detall, href="/capacitat", accio="Veure capacitat", refs={"grup": c["grup"]}))
        elif c["nivell"] == "alerta":
            out.append(_a(f"cap-{c['grup']}", "preventiva", f"Capacitat ajustada del grup {c['grup']}", f"La demanda pendent ocupa el {round(c['ratio'] * 100)} % de les franges lliures del període.", href="/capacitat", refs={"grup": c["grup"]}))

    # Estat que coordinació ha assignat
    meta = db.kv_get("alert_state", {})
    for a in out:
        m = meta.get(a["id"], {})
        a["revisada"] = bool(m.get("revisada"))
        a["prioritat"] = m.get("prioritat") or ("alta" if a["tipus"] in ("critica", "conflicte") else "normal")
        a["nota"] = m.get("nota")
    out.sort(key=lambda a: (a["revisada"], {"alta": 0, "normal": 1, "baixa": 2}[a["prioritat"]], PRIORITY[a["tipus"]], a["id"]))
    return out


def update_alert(alert_id: str, *, revisada: bool | None = None, prioritat: str | None = None, nota: str | None = None, actor: str = "Coordinació") -> dict[str, Any]:
    meta = db.kv_get("alert_state", {})
    m = meta.get(alert_id, {})
    if revisada is not None:
        m["revisada"] = revisada
    if prioritat is not None:
        m["prioritat"] = prioritat
    if nota is not None:
        m["nota"] = nota
    m["actualitzada_per"] = actor
    m["at"] = state.sim_now()
    meta[alert_id] = m
    db.kv_set("alert_state", meta)
    return m
