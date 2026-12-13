"""Rutes de l'API. Tots els missatges d'error es retornen en català."""

from __future__ import annotations

import re
from datetime import date, time, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from config import ACTIVE_STUDY
from database import db
from planner import timeutil as tu
from planner.engine import STRATEGIES
from services import alerts, auth, demo, incidents, planning, state, visits
from services.capacity import capacity_report, monthly_workload, utilization
from services.importer import DYNAMIC_COLLECTIONS
from services.status import booking_state, participant_summary

router = APIRouter(prefix="/api")


# --- Identitat --------------------------------------------------------------------
class Actor(BaseModel):
    rol: str
    nom: str
    seccio: str | None = None
    participant_id: str | None = None


def actor() -> Actor:
    """Qui fa la petició, segons la sessió que ha validat el middleware."""
    user = auth.CURRENT_USER.get()
    if not user:
        raise HTTPException(401, "La sessió no és vàlida o ha caducat. Torna a iniciar la sessió.")
    return Actor(rol=user["rol"], nom=user["nom"], seccio=user.get("seccio"), participant_id=user.get("participant_id"))


def require(a: Actor, *roles: str) -> None:
    if a.rol not in roles:
        raise HTTPException(403, "No tens permís per fer aquesta acció amb el rol actual")


def _err(exc: Exception) -> HTTPException:
    if isinstance(exc, PermissionError):
        return HTTPException(403, str(exc))
    return HTTPException(400, str(exc))


def _date(value: str | None) -> date:
    try:
        d = date.fromisoformat(value or "")
        if d.isoformat() == value and 1 < d.year < 9999:
            return d
    except ValueError:
        pass
    raise HTTPException(400, "Data no vàlida. Utilitza el format AAAA-MM-DD.")


def _range(start: str | None, end: str | None) -> tuple[date, date]:
    first, last = _date(start), _date(end)
    if not 0 <= (last - first).days <= 366:
        raise HTTPException(400, "Revisa les dates. L’interval no pot superar un any.")
    return first, last


def _clock(value: str) -> None:
    try:
        if tu.iso(tu.parse_datetime(value)) == value:
            _date(value[:10])
            return
    except ValueError:
        pass
    raise HTTPException(400, "Indica una data i una hora local en intervals de cinc minuts.")


def _hours(start, end):
    try:
        if all(isinstance(h, str) and time.fromisoformat(h).isoformat(timespec="minutes") == h for h in (start, end)):
            if tu.hm_to_units(start) < tu.hm_to_units(end):
                return
    except ValueError:
        pass
    raise HTTPException(422, "Revisa les hores. La franja ha de ser positiva i en intervals de cinc minuts.")


# --- Enriquiment ----------------------------------------------------------------------
def _enrich(bookings: list[dict[str, Any]], world=None) -> list[dict[str, Any]]:
    world = world or state.load_world()
    res = world.resources
    out = []
    for b in bookings:
        proto = world.for_participant(b["participant_id"]) if b["participant_id"] in world.participants else world
        a = proto.activities.get(b["activity_id"], {})
        v = next((x for x in proto.visits if x["id"] == b["visit_id"]), {})
        out.append(
            {
                **b,
                "estat_actual": booking_state(b, world.now),
                "activitat_nom": a.get("nom", b["activity_id"]),
                "servei": a.get("servei"),
                "edifici": a.get("edifici"),
                "visita_nom": v.get("nom", b["visit_id"]),
                "recursos_nom": [res[r]["nom"] if r in res else r for r in b["recursos"]],
            }
        )
    return out


def pending_decisions(visible_proposals: list[dict[str, Any]]) -> int:
    """El que espera una decisió humana, comptat com a la pantalla de planificació:
    cada incidència oberta (amb la seva proposta), les propostes soltes i les sol·licituds."""
    incidents = sum(1 for i in db.all("incidents") if i["estat"] in ("oberta", "pendent_validacio", "escalada"))
    proposals = sum(1 for p in visible_proposals if not p.get("incident_id") and p["estat"] in ("pendent_validacio", "calculant"))
    requests = sum(1 for r in db.all("requests") if r["estat"] == "pendent")
    return incidents + proposals + requests


# --- Estat general i simulació -----------------------------------------------------------
@router.get("/estat")
def get_state():
    world = state.load_world()
    studies = db.all("studies")
    live = [b for b in world.bookings if b["estat"] in ("confirmada", "proposada", "realitzada")]
    proposals = planning.visible_proposals()
    return {
        "sim_now": state.sim_now(),
        "zona_horaria": "Europe/Madrid",
        "estudis": studies,
        "protocol": {k: world.protocol[k] for k in ("id", "study_id", "nom", "versio", "descripcio")},
        "comptes": {
            "participants": len(world.participants),
            "recursos": len(world.resources),
            "cites": len(live),
            "incidencies_obertes": sum(1 for i in db.all("incidents") if i["estat"] in ("oberta", "pendent_validacio", "escalada")),
            "propostes_pendents": sum(1 for p in proposals if p["estat"] == "pendent_validacio"),
            "sollicituds_pendents": sum(1 for r in db.all("requests") if r["estat"] == "pendent"),
            "decisions_pendents": pending_decisions(proposals),
        },
        "instantanies": {"inicial": db.kv_get("snapshot:inicial") is not None, "pla_validat": db.kv_get("snapshot:pla_validat") is not None},
        "estrategies": [{"id": k, "nom": v["nom"], "descripcio": v["descripcio"]} for k, v in STRATEGIES.items()],
    }


class ClockBody(BaseModel):
    at: str


@router.post("/simulacio/rellotge")
def set_clock(body: ClockBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        prev = state.sim_now()
        _clock(body.at)
        if body.at != prev:
            planning.invalidate_pending()
        state.set_sim_now(body.at)
        state.audit(a.nom, a.rol, "rellotge", "simulació", f"Data de simulació: {body.at.replace('T', ' ')}.", abans=prev, despres=body.at)
        return {"sim_now": body.at}


class ResetBody(BaseModel):
    instantania: str = "inicial"


@router.post("/simulacio/restablir")
def reset(body: ResetBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        if body.instantania not in ("inicial", "pla_validat"):
            raise HTTPException(404, "Instantània desconeguda")
        snap = db.kv_get(f"snapshot:{body.instantania}")
        if not snap:
            raise HTTPException(404, "No hi ha cap instantània amb aquest nom")
        db.restore_collections(snap)
        db.kv_set("alert_state", db.kv_get(f"snapshot:{body.instantania}:alerts", {}))
        db.kv_set("revision", db.kv_get("revision", 0) + 1)
        planning.invalidate_pending()
        state.set_sim_now(db.kv_get(f"snapshot:{body.instantania}:sim_now", state.sim_now()))
        state.audit(a.nom, a.rol, "restabliment", "simulació", f"Estat restablert a la instantània «{body.instantania}».")
        return {"ok": True}


class DemoResetBody(BaseModel):
    mode: Literal["demo", "inicial"] = "demo"


@router.get("/simulacio/demo")
def get_demo_status(a: Actor = Depends(actor)):
    require(a, "coordinacio")
    return demo.demo_status()


@router.post("/simulacio/demo")
def reset_demo_state(body: DemoResetBody, a: Actor = Depends(actor)):
    require(a, "coordinacio")
    try:
        return demo.reset_demo(mode=body.mode)
    except ValueError as exc:
        raise _err(exc)


# --- Protocols ---------------------------------------------------------------------------
@router.get("/estudis")
def get_studies():
    out = []
    for s in db.all("studies"):
        proto = db.get("protocols", s["protocol_actiu"])
        n = sum(1 for p in db.all("participants") if p["study_id"] == s["id"])
        out.append({**s, "participants": n, "visites": len(proto["visites"]), "activitats": len(proto["activitats"])})
    return out


@router.get("/protocols/{protocol_id}")
def get_protocol(protocol_id: str):
    p = db.get("protocols", protocol_id)
    if not p:
        raise HTTPException(404, "Protocol inexistent")
    return {**p, "plantilles": visits.templates(p["study_id"])}


# --- Participants ------------------------------------------------------------------------
class ParticipantDemoBody(BaseModel):
    d0_preferit: str
    dies: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5], min_length=1, max_length=5)
    franja: Literal["flexible", "mati", "tarda"] = "flexible"
    acompanyant_nps: bool = False


_FRANGES_PARTICIPANT = {
    "flexible": ("08:00", "18:00", "Horari flexible"),
    "mati": ("08:00", "13:00", "Matí"),
    "tarda": ("13:00", "18:00", "Tarda"),
}


@router.post("/participants", status_code=201)
def create_demo_participant(body: ParticipantDemoBody, a: Actor = Depends(actor)):
    require(a, "coordinacio")
    d0 = _date(body.d0_preferit)
    days = sorted(set(body.dies))
    if len(days) != len(body.dies) or any(day < 1 or day > 5 for day in days):
        raise HTTPException(422, "Tria dies laborables sense repetir-los.")
    start, end, preference = _FRANGES_PARTICIPANT[body.franja]

    with db.transaction():
        today = date.fromisoformat(state.sim_now()[:10])
        if d0 < today:
            raise HTTPException(422, "La data basal preferida ha de ser igual o posterior a la data de simulació.")
        # Els codis P001–P010 pertanyen a la cohort de referència, també en assaigs amb una cohort reduïda.
        used = [int(match[1]) for p in db.all("participants") if (match := re.fullmatch(r"P([0-9]+)", p["id"]))]
        pid = f"P{max(10, max(used, default=0)) + 1:03d}"
        participant = {
            "id": pid,
            "study_id": ACTIVE_STUDY.get(),
            "d0_preferit": d0.isoformat(),
            "d0_min": max(today, d0 - timedelta(days=2)).isoformat(),
            "d0_max": (d0 + timedelta(days=3)).isoformat(),
            "accepta_tau": False,
            "elegible_tau": False,
            "max_min_actius_dia": 240,
            "estat_dataset": "SCREENING_PENDING",
            "acompanyant_nps": body.acompanyant_nps,
            "preferencia": preference,
            "disponibilitat": [{"dia_setmana": day, "inici": start, "fi": end} for day in days],
            "retards_informe": {},
            "historial_tau": [],
        }
        db.put("participants", pid, participant)
        db.kv_set("revision", db.kv_get("revision", 0) + 1)
        planning.invalidate_pending()
        state.audit(a.nom, a.rol, "alta_participant", f"participant {pid}", f"Participant de demo {pid} afegit a l'assaig.", refs={"participant_id": pid})
        return {"id": pid}


@router.get("/participants")
def list_participants():
    world = state.load_world()
    out = []
    for pid in sorted(world.participants):
        s = participant_summary(world, pid)
        s["visites"] = [{k: v[k] for k in ("visit_id", "nom", "estat", "finestra", "dies", "programats", "total")} for v in s["visites"]]
        out.append(s)
    return out


@router.get("/participants/{pid}")
def get_participant(pid: str):
    world = state.load_world()
    if pid not in world.participants:
        raise HTTPException(404, "Participant inexistent")
    s = participant_summary(world, pid)
    mine = [b for b in world.bookings if b["participant_id"] == pid]
    s["cites"] = _enrich(sorted(mine, key=lambda b: b["inici"]), world)
    s["sollicituds"] = [r for r in db.all("requests") if r["participant_id"] == pid]
    s["registres_clinics"] = [r for r in db.all("clinical_records") if r["participant_id"] == pid]
    s["historial"] = [h for h in db.all("audit") if pid in (h.get("entitat") or "") or h.get("refs", {}).get("participant_id") == pid][-30:]
    s["franges_no_disponibles"] = world.participants[pid].get("franges_no_disponibles", [])
    s["historial_disponibilitat"] = world.participants[pid].get("historial_disponibilitat", [])
    return s


# --- Recursos i agenda ---------------------------------------------------------------------
@router.get("/recursos")
def list_resources():
    world = state.load_world()
    util = {u["grup"]: u for u in utilization(world)}
    now_date = tu.to_datetime(world.now).date()
    blocks = db.all("resource_blocks")
    out = []
    for r in sorted(world.resources.values(), key=lambda r: (r["seccio"], r["grup"], r["id"])):
        conf = tu.parse_date(r["disponibilitat_confirmada_fins"])
        out.append(
            {
                **r,
                "ocupacio_grup": util.get(r["grup"]),
                "disponibilitat_estat": "caducada" if conf < now_date else ("per_caducar" if conf < now_date + timedelta(days=30) else "al_dia"),
                "bloquejos": [b for b in blocks if b["resource_id"] == r["id"]],
            }
        )
    return out


@router.get("/recursos/{rid}/calendari")
def resource_calendar(rid: str, desde: str = Query(...), fins: str = Query(...)):
    _range(desde, fins)
    cal = db.get("calendar", rid)
    if not cal:
        raise HTTPException(404, "Recurs inexistent")
    franges = [f for f in cal["franges"] if desde <= f["data"] <= fins]
    world = state.load_world()
    bookings = [b for b in world.bookings if rid in b["recursos"] and desde <= b["inici"][:10] <= fins and b["estat"] != "cancel·lada"]
    blocks = [b for b in db.all("resource_blocks") if b["resource_id"] == rid and b["inici"][:10] <= fins and b["fi"][:10] >= desde]
    return {"recurs": world.resources[rid], "franges": franges, "cites": _enrich(bookings, world), "bloquejos": blocks}


@router.get("/calendari")
def calendar_day(desde: str, fins: str | None = None):
    """Franges de tots els recursos en un interval de dates (per pintar la disponibilitat a l'agenda)."""
    fins = fins or desde
    _range(desde, fins)
    out = {}
    for cal in db.all("calendar"):
        out[cal["id"]] = [f for f in cal["franges"] if desde <= f["data"] <= fins]
    return out


class ConfirmAvailability(BaseModel):
    fins: str


@router.post("/recursos/{rid}/confirmar-disponibilitat")
def confirm_availability(rid: str, body: ConfirmAvailability, a: Actor = Depends(actor)):
    require(a, "seccio", "coordinacio")
    r = db.get("resources", rid)
    if not r:
        raise HTTPException(404, "Recurs inexistent")
    if a.rol == "seccio" and r["seccio"] != a.seccio:
        raise HTTPException(403, f"Només pots confirmar recursos de {a.seccio}")
    _date(body.fins)
    before = r["disponibilitat_confirmada_fins"]
    r["disponibilitat_confirmada_fins"] = body.fins
    r["disponibilitat_confirmada_at"] = state.sim_now()
    db.put("resources", rid, r)
    state.audit(a.nom, a.rol, "confirmacio_disponibilitat", f"recurs {rid}", f"Disponibilitat de {r['nom']} confirmada fins al {body.fins}.", abans=before, despres=body.fins)
    return r


class ReminderBody(BaseModel):
    seccio: str


@router.post("/recursos/recordatori")
def send_reminder(body: ReminderBody, a: Actor = Depends(actor)):
    require(a, "coordinacio")
    items = [r for r in db.all("resources") if r["seccio"] == body.seccio]
    n = state.notify(body.seccio, "seccio", "Recordatori: confirmeu la disponibilitat", f"Coordinació demana confirmar la disponibilitat del mes vinent de {', '.join(r['id'] for r in items)}.", refs={"seccio": body.seccio})
    state.audit(a.nom, a.rol, "recordatori", f"secció {body.seccio}", "Recordatori de disponibilitat enviat.")
    return n


@router.get("/agenda")
def agenda(
    desde: str,
    fins: str,
    recurs: str | None = None,
    participant: str | None = None,
    seccio: str | None = None,
    incloure_cancel: bool = False,
):
    world = state.load_world()
    res = world.resources
    out = []
    for b in world.bookings:
        if not (desde <= b["inici"][:10] <= fins):
            continue
        if b["estat"] == "cancel·lada" and not incloure_cancel:
            continue
        if recurs and recurs not in b["recursos"]:
            continue
        if participant and b["participant_id"] != participant:
            continue
        if seccio and not any(res.get(r, {}).get("seccio") == seccio for r in b["recursos"]):
            continue
        out.append(b)
    blocks = [b for b in db.all("resource_blocks") if b["inici"][:10] <= fins and b["fi"][:10] >= desde]
    days = []
    d, end = _range(desde, fins)
    while d <= end:
        days.append(d.isoformat())
        d += timedelta(days=1)
    closures = [c for c in db.all("closures") if desde <= c["data"] <= fins]
    return {"cites": _enrich(sorted(out, key=lambda b: b["inici"]), world), "bloquejos": blocks, "tancaments": closures, "dies": days}


@router.get("/capacitat")
def capacity():
    world = state.load_world()
    return {"grups": capacity_report(world), "ocupacio": utilization(world), "mensual": monthly_workload(world)}


# --- Alertes, historial i notificacions ---------------------------------------------------
@router.get("/alertes")
def get_alerts(a: Actor = Depends(actor)):
    items = alerts.compute_alerts()
    if a.rol == "seccio":
        items = [x for x in items if x.get("seccio") in (None, a.seccio) and x["tipus"] != "pendent_validacio"]
    return items


class AlertPatch(BaseModel):
    revisada: bool | None = None
    prioritat: str | None = None
    nota: str | None = None


@router.patch("/alertes/{alert_id}")
def patch_alert(alert_id: str, body: AlertPatch, a: Actor = Depends(actor)):
    require(a, "coordinacio")
    return alerts.update_alert(alert_id, revisada=body.revisada, prioritat=body.prioritat, nota=body.nota, actor=a.nom)


@router.get("/historial")
def history(limit: int = 200, entitat: str | None = None):
    items = db.all("audit")
    if entitat:
        items = [h for h in items if entitat.lower() in (h.get("entitat") or "").lower()]
    return list(reversed(items))[:limit]


@router.get("/notificacions")
def notifications(a: Actor = Depends(actor)):
    items = list(reversed(db.all("notifications")))
    if a.rol == "participant":
        items = [n for n in items if n["destinatari"] == a.participant_id]
    elif a.rol in ("seccio", "professional"):
        items = [n for n in items if n["destinatari"] == a.seccio]
    elif a.rol == "coordinacio":
        items = [n for n in items if n["tipus_destinatari"] in ("rol", "seccio") or n["destinatari"] == "Coordinació"]
    return items[:100]


@router.post("/notificacions/{nid}/llegida")
def mark_read(nid: str, a: Actor = Depends(actor)):
    n = db.get("notifications", nid)
    if not n:
        raise HTTPException(404, "Notificació inexistent")
    if a.rol == "participant" and n["destinatari"] != a.participant_id:
        raise HTTPException(403, "Només pots marcar els teus avisos")
    n["llegida"] = True
    db.put("notifications", nid, n)
    return n


# --- Planificació i propostes --------------------------------------------------------------
class PlanBody(BaseModel):
    participants: list[str] | None = None
    estrategies: list[str] = Field(default_factory=lambda: ["equilibrada", "menys_dies", "primera_data"])


@router.post("/planificacio")
def plan(body: PlanBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        bad = [s for s in body.estrategies if s not in STRATEGIES]
        if bad or not body.estrategies or len(set(body.estrategies)) != len(body.estrategies):
            raise HTTPException(400, "Estratègia desconeguda")
        if body.participants is not None and (not body.participants or len(set(body.participants))!=len(body.participants) or any(not db.get("participants",k) for k in body.participants)):
            raise HTTPException(422, "Selecció de participants incorrecta.")
        try:
            return planning.plan_initial(body.participants, body.estrategies, a.nom)
        except ValueError as exc:
            raise _err(exc)


@router.get("/propostes")
def list_proposals():
    out = []
    for p in reversed(planning.visible_proposals()):
        out.append({k: v for k, v in p.items() if k not in ("alternatives", "traceback")} | {"alternatives": [{k: v for k, v in alt.items() if k in ("id", "nom", "estat", "metriques")} for alt in p.get("alternatives", [])]})
    return out


@router.get("/propostes/{pid}")
def get_proposal(pid: str):
    p = db.get("proposals", pid)
    if not p:
        raise HTTPException(404, "Proposta inexistent")
    world = state.load_world()
    for alt in p.get("alternatives", []):
        alt["reserves"] = _enrich(alt["reserves"], world)
    p.pop("traceback", None)
    return p


class DecisionBody(BaseModel):
    alternativa: str | None = None
    motiu: str = ""


@router.post("/propostes/{pid}/aprovar")
def approve(pid: str, body: DecisionBody, a: Actor = Depends(actor)):
    require(a, "coordinacio")
    with db.transaction():
        return _approve(pid,body,a)


def _approve(pid: str, body: DecisionBody, a: Actor):
    p = db.get("proposals", pid)
    if not p:
        raise HTTPException(404, "Proposta inexistent")
    if p["estat"] != "pendent_validacio":
        raise HTTPException(409, "La proposta ja no està pendent de validació")
    if not body.alternativa:
        raise HTTPException(422, "Tria una alternativa per validar la proposta.")
    try:
        result = planning.apply_alternative(p, body.alternativa, a.nom, body.motiu)
    except ValueError as exc:
        raise _err(exc)
    incidents.on_proposal_closed(db.get("proposals", pid), a.nom, approved=True)
    if p["tipus"] == "planificacio":
        db.kv_set("snapshot:pla_validat", db.collections_snapshot(DYNAMIC_COLLECTIONS))
        db.kv_set("snapshot:pla_validat:sim_now", state.sim_now())
        db.kv_set("snapshot:pla_validat:alerts", db.kv_get("alert_state", {}))
    return result


@router.post("/propostes/{pid}/rebutjar")
def reject(pid: str, body: DecisionBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        p = db.get("proposals", pid)
        if not p:
            raise HTTPException(404, "Proposta inexistent")
        if p["estat"] != "pendent_validacio":
            raise HTTPException(409, "La proposta ja no està pendent de validació")
        planning.reject_proposal(p, a.nom, body.motiu)
        incidents.on_proposal_closed(p, a.nom, approved=False)
        return {"ok": True}


# --- Incidències -------------------------------------------------------------------------
@router.get("/escenaris")
def scenarios():
    used = {}
    for i in db.all("incidents"):
        if i.get("escenari"):
            used[i["escenari"]] = i["id"]
    return [{**c, "tipus_nom": incidents.TYPE_LABEL.get(c["tipus"], c["tipus"]), "incident_id": used.get(c["id"])} for c in db.all("incident_catalog")]


@router.get("/incidencies")
def list_incidents():
    return list(reversed(db.all("incidents")))


@router.get("/incidencies/{iid}")
def get_incident(iid: str):
    inc = db.get("incidents", iid)
    if not inc:
        raise HTTPException(404, "Incidència inexistent")
    inc["impacte"]["detall_cites"] = _enrich(inc["impacte"].get("detall_cites", []))
    if inc.get("proposal_id"):
        p = db.get("proposals", inc["proposal_id"])
        inc["proposta"] = {k: p[k] for k in ("id", "estat", "progres", "recomanada")} if p else None
    return inc


@router.post("/incidencies/escenari/{sid}")
def incident_from_scenario(sid: str, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        try:
            return incidents.create_from_scenario(sid, a.nom)
        except ValueError as exc:
            raise _err(exc)


class IncidentBody(BaseModel):
    tipus: str
    motiu: str = ""
    resource_id: str | None = None
    data_inici: str | None = None
    data_fi: str | None = None
    inici: str | None = None
    fi: str | None = None
    booking_id: str | None = None
    participant_id: str | None = None
    visit_id: str | None = None
    activity_id: str | None = None
    dies: int | None = None
    disponibilitat: list[dict[str, Any]] | None = None
    trigger_at: str | None = None


@router.post("/incidencies")
def create_incident(body: IncidentBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio", "seccio")
        if a.rol == "seccio" and body.tipus not in ("RESOURCE_ABSENCE", "BLOCK_RESOURCE"):
            raise HTTPException(403, "Una secció només pot registrar canvis de disponibilitat dels seus recursos")
        if body.trigger_at is not None:
            _clock(body.trigger_at)
        if body.tipus in ("BLOCK_RESOURCE", "RESOURCE_ABSENCE"):
            if not body.resource_id:
                raise HTTPException(422, "Cal especificar el recurs.")
            _range(body.data_inici, body.data_fi or body.data_inici)
            _hours(body.inici or "00:00", body.fi or "23:55")
        elif body.tipus == "CANCEL_APPOINTMENT":
            booking = db.get("bookings", body.booking_id) if body.booking_id else None
            if not booking or booking["estat"] != "confirmada" or booking["inici"] < max(state.sim_now(), body.trigger_at or ""):
                raise HTTPException(422, "Selecciona una cita confirmada i futura.")
        elif body.tipus in ("RESULT_DELAY", "LIMIT_AVAILABILITY"):
            person = db.get("participants", body.participant_id) if body.participant_id else None
            if not person:
                raise HTTPException(422, "Selecciona un participant de l’assaig.")
            if body.tipus == "LIMIT_AVAILABILITY":
                if not body.disponibilitat:
                    raise HTTPException(422, "Cal especificar almenys una franja.")
                for slot in body.disponibilitat:
                    day = slot.get("dia_setmana")
                    if type(day) is not int or day not in range(1, 8):
                        raise HTTPException(422, "Dia de la setmana incorrecte.")
                    _hours(slot.get("inici"), slot.get("fi"))
            else:
                tasks = state.load_world().for_participant(body.participant_id).required_tasks(person)
                if (body.visit_id, body.activity_id) not in tasks or not 1 <= (body.dies or 0) <= 365:
                    raise HTTPException(422, "Revisa la visita, l’activitat i els dies de retard.")
        try:
            return incidents.create_custom(body.model_dump(exclude_none=True), a.nom, a.rol, a.seccio)
        except (ValueError, KeyError, PermissionError) as exc:
            raise _err(exc)


class SimulateBody(BaseModel):
    estrategies: list[str] = Field(default_factory=lambda: ["minims_canvis", "equilibrada", "primera_data"])


@router.post("/incidencies/{iid}/simular")
def simulate(iid: str, body: SimulateBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        if not body.estrategies or not set(body.estrategies)<=set(STRATEGIES) or len(set(body.estrategies))!=len(body.estrategies):
            raise HTTPException(422, "Estratègies incorrectes.")
        try:
            return incidents.simulate(iid, body.estrategies, a.nom)
        except ValueError as exc:
            raise _err(exc)


def _open_incident(iid: str):
    inc = db.get("incidents", iid)
    if not inc:
        raise HTTPException(404, "Incidència inexistent")
    if inc["estat"] in ("resolta", "descartada"):
        raise HTTPException(409, "La incidència ja està tancada")


class NoteBody(BaseModel):
    nota: str = ""


@router.post("/incidencies/{iid}/escalar")
def escalate(iid: str, body: NoteBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        _open_incident(iid)
        return incidents.escalate(iid, a.nom, body.nota)


@router.post("/incidencies/{iid}/descartar")
def discard(iid: str, body: NoteBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        _open_incident(iid)
        return incidents.discard(iid, a.nom, body.nota)


# --- Sol·licituds i portal del participant ------------------------------------------------
class RequestBody(BaseModel):
    booking_id: str | None = None
    tipus: str = "canvi"
    motiu: str = ""
    preferencia: str = ""


@router.get("/sollicituds")
def list_requests():
    world = state.load_world()
    out = []
    for r in reversed(db.all("requests")):
        b = db.get("bookings", r["booking_id"]) if r.get("booking_id") else None
        out.append({**r, "cita": _enrich([b], world)[0] if b else None})
    return out


@router.post("/sollicituds")
def create_request(body: RequestBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "participant", "coordinacio")
        pid = a.participant_id
        if body.booking_id:
            b = db.get("bookings", body.booking_id)
            if not b:
                raise HTTPException(404, "Cita inexistent")
            if a.rol == "participant" and b["participant_id"] != pid:
                raise HTTPException(403, "Només pots demanar canvis de les teves cites")
            if b["estat"] != "confirmada" or b["inici"] < state.sim_now():
                raise HTTPException(409, "La cita ja no es pot modificar.")
            pid = b["participant_id"]
        if not pid or not db.get("participants", pid):
            raise HTTPException(400, "Cal indicar el participant")
        return incidents.create_request(pid, body.booking_id, body.tipus, body.motiu, body.preferencia)


class ManageRequest(BaseModel):
    abast: str = "dia"


@router.post("/sollicituds/{rid}/gestionar")
def manage_request(rid: str, body: ManageRequest, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "coordinacio")
        try:
            return incidents.request_to_incident(rid, a.nom, body.abast)
        except ValueError as exc:
            raise _err(exc)


@router.post("/cites/{bid}/confirmar")
def confirm_booking(bid: str, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "participant", "coordinacio")
        b = db.get("bookings", bid)
        if not b:
            raise HTTPException(404, "Cita inexistent")
        if a.rol == "participant" and b["participant_id"] != a.participant_id:
            raise HTTPException(403, "Només pots confirmar les teves cites")
        if b["estat"] != "confirmada" or b["inici"] < state.sim_now():
            raise HTTPException(409,"La cita ja no es pot confirmar.")
        if b.get("confirmada_participant"):
            return b
        b["confirmada_participant"] = True
        b["confirmada_participant_at"] = state.sim_now()
        db.put("bookings", bid, b)
        state.audit(a.nom, a.rol, "confirmacio_assistencia", f"cita {bid}", f"{b['participant_id']} confirma l'assistència.", refs={"participant_id": b["participant_id"], "booking_id": bid})
        return b


@router.get("/portal/{pid}")
def portal(pid: str, a: Actor = Depends(actor)):
    if a.rol == "participant" and a.participant_id != pid:
        raise HTTPException(403, "Només pots veure la teva informació")
    world = state.load_world()
    if pid not in world.participants:
        raise HTTPException(404, "Participant inexistent")
    s = participant_summary(world, pid)
    mine = _enrich([b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ("confirmada", "realitzada")], world)
    days: dict[str, list[dict[str, Any]]] = {}
    for b in sorted(mine, key=lambda b: b["inici"]):
        days.setdefault(b["inici"][:10], []).append(b)
    jornades = []
    for d, items in days.items():
        buildings = sorted({b["edifici"] for b in items if b.get("edifici")})
        jornades.append(
            {
                "data": d,
                "arribada": items[0]["inici"][11:],
                "sortida": items[-1]["fi"][11:],
                "edificis": buildings,
                "visita": items[0]["visita_nom"],
                "visit_id": items[0]["visit_id"],
                "activitats": items,
                "passada": items[-1]["fi"] <= state.sim_now(),
                "confirmada": all(b.get("confirmada_participant") for b in items),
                "acompanyant": s["acompanyant_nps"] and any(b["activity_id"] == "A04" for b in items),
            }
        )
    notes = [n for n in reversed(db.all("notifications")) if n["destinatari"] == pid]
    return {
        "participant": {k: s[k] for k in ("id", "fase", "d0", "acompanyant_nps", "visita_actual")},
        "jornades": jornades,
        "notificacions": notes[:20],
        "sollicituds": [r for r in db.all("requests") if r["participant_id"] == pid],
        "contacte": {"telefon": "93 000 00 00 (fictici)", "horari": "De dilluns a divendres, de 9 a 14 h", "correu": "coordinacio.assajos@exemple.cat"},
    }


# --- Visita (via 03) ---------------------------------------------------------------------
@router.get("/visites/{pid}/{visit_id}")
def visit(pid: str, visit_id: str, rol: str | None = None):
    try:
        return visits.visit_template(pid, visit_id, rol)
    except ValueError as exc:
        raise _err(exc)


class VisitBody(BaseModel):
    valors: dict[str, Any] = Field(default_factory=dict)
    curs_clinic: str | None = None
    rol: str | None = None
    activitats_completades: list[str] = Field(default_factory=list)


@router.post("/visites/{pid}/{visit_id}/esborrany")
def visit_draft(pid: str, visit_id: str, body: VisitBody, a: Actor = Depends(actor)):
    require(a, "professional", "coordinacio")
    try:
        return visits.draft_clinical_course(pid, visit_id, body.valors, body.rol)
    except ValueError as exc:
        raise _err(exc)


@router.post("/visites/{pid}/{visit_id}/desar")
def visit_save(pid: str, visit_id: str, body: VisitBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "professional", "coordinacio")
        try:
            visits.visit_template(pid, visit_id, body.rol)
            return visits.save_record(pid, visit_id, body.model_dump(), a.nom, a.rol)
        except ValueError as exc:
            raise _err(exc)


@router.post("/visites/{pid}/{visit_id}/validar")
def visit_validate(pid: str, visit_id: str, body: VisitBody, a: Actor = Depends(actor)):
    with db.transaction():
        require(a, "professional", "coordinacio")
        try:
            result = visits.validate_record(pid, visit_id, body.model_dump(), a.nom, a.rol)
            if result["procediments_actualitzats"]:
                planning.invalidate_pending()
                db.kv_set("revision", db.kv_get("revision", 0) + 1)
            return result
        except ValueError as exc:
            raise _err(exc)
