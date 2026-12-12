"""Incidències: escenaris E01–E06 del repte i incidències creades des de l'aplicació.

Una incidència es tradueix a una llista d'efectes estructurats. Simular-la aplica els efectes
sobre una còpia de l'estat, detecta les cites afectades i calcula alternatives. Els efectes
només es fan persistents quan coordinació valida una alternativa (R10).
"""

from __future__ import annotations

import copy
import re
from datetime import date, timedelta
from typing import Any

from database import db
from planner import timeutil as tu
from planner.validator import validate
from planner.world import World
from services import planning, state

WEEKDAYS = {"dilluns": 1, "dimarts": 2, "dimecres": 3, "dijous": 4, "divendres": 5, "dissabte": 6, "diumenge": 7}

TYPE_LABEL = {
    "BLOCK_RESOURCE": "Recurs fora de servei",
    "CANCEL_APPOINTMENT": "Cancel·lació de cita",
    "RESULT_DELAY": "Retard d'un resultat",
    "LIMIT_AVAILABILITY": "Canvi de disponibilitat del participant",
    "BLOCK_GROUP": "Bloqueig d'un grup de recursos",
    "RESOURCE_ABSENCE": "Absència o canvi de disponibilitat d'un recurs",
    "PARTICIPANT_REQUEST": "Sol·licitud de canvi del participant",
}


# --- Traducció a efectes ---------------------------------------------------------------
def _range_dates(periode: str) -> list[str]:
    if "/" in periode:
        a, b = periode.split("/")
    else:
        a = b = periode
    d0, d1 = date.fromisoformat(a), date.fromisoformat(b)
    return [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)]


def _parse_availability(text: str) -> list[dict[str, Any]]:
    days = [n for name, n in WEEKDAYS.items() if re.search(rf"\b{name}\b", text.lower())]
    m = re.search(r"(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})", text)
    if not days or not m:
        return []
    return [{"dia_setmana": d, "inici": m.group(1), "fi": m.group(2)} for d in sorted(days)]


def scenario_effects(row: dict[str, Any], world: World) -> list[dict[str, Any]]:
    t = row["tipus"]
    motiu = row["accio"]
    eff: list[dict[str, Any]] = []
    if t == "BLOCK_RESOURCE":
        for d in _range_dates(row["periode"]):
            eff.append({"tipus": "bloqueig_recurs", "resource_id": row["objectiu"], "inici": f"{d}T{row['inici']}", "fi": f"{d}T{row['fi']}", "motiu": motiu})
        if row.get("referencia"):
            eff.append({"tipus": "cancel_cita", "booking_id": row["referencia"], "motiu": motiu})
    elif t == "BLOCK_GROUP":
        for rid, res in world.resources.items():
            if res["grup"] != row["objectiu"]:
                continue
            for d in _range_dates(row["periode"]):
                if tu.day_index(date.fromisoformat(d)) in world.base_free.get(rid, {}):
                    eff.append({"tipus": "bloqueig_recurs", "resource_id": rid, "inici": f"{d}T{row['inici']}", "fi": f"{d}T{row['fi']}", "motiu": motiu})
    elif t == "CANCEL_APPOINTMENT":
        ref = row["referencia"]
        eff.append({"tipus": "cancel_cita", "booking_id": ref, "motiu": motiu})
        if row.get("periode") and row.get("inici"):
            eff.append({"tipus": "franja_no_disponible", "participant_id": row["objectiu"], "inici": f"{row['periode']}T{row['inici']}", "fi": f"{row['periode']}T{row['fi']}", "motiu": "El participant no pot venir en aquesta franja"})
    elif t == "RESULT_DELAY":
        pid, act = row["objectiu"], row["referencia"]
        visit = "S" if "selecci" in motiu.lower() else next((b["visit_id"] for b in world.bookings if b["participant_id"] == pid and b["activity_id"] == act), "S")
        m = re.search(r"(\d+)\s*dies", motiu)
        eff.append({"tipus": "retard_informe", "participant_id": pid, "clau": f"{visit}:{act}", "dies": int(m.group(1)) if m else 1, "motiu": motiu})
    elif t == "LIMIT_AVAILABILITY":
        eff.append({"tipus": "disponibilitat_participant", "participant_id": row["objectiu"], "disponibilitat": _parse_availability(motiu), "motiu": motiu})
    return eff


def apply_effects_world(world: World, effects: list[dict[str, Any]]) -> None:
    for e in effects:
        t = e["tipus"]
        if t == "bloqueig_recurs":
            world.blocks.append({"id": "~", "resource_id": e["resource_id"], "inici": e["inici"], "fi": e["fi"], "motiu": e.get("motiu", "")})
        elif t == "cancel_cita":
            for b in world.bookings:
                if b["id"] == e["booking_id"]:
                    b["estat"] = "cancel·lada"
        elif t == "retard_informe":
            p = world.participants[e["participant_id"]]
            p.setdefault("retards_informe", {})
            p["retards_informe"][e["clau"]] = int(p["retards_informe"].get(e["clau"], 0)) + int(e["dies"])
        elif t == "disponibilitat_participant":
            world.participants[e["participant_id"]]["disponibilitat"] = copy.deepcopy(e["disponibilitat"])
        elif t == "franja_no_disponible":
            world.participants[e["participant_id"]].setdefault("franges_no_disponibles", []).append({"inici": e["inici"], "fi": e["fi"]})


def apply_effects(effects: list[dict[str, Any]], actor: str) -> None:
    """Fa persistents els efectes d'una incidència validada."""
    for e in effects:
        t = e["tipus"]
        if t == "bloqueig_recurs":
            bid = state.next_id("BL", 4)
            db.put("resource_blocks", bid, {"id": bid, "resource_id": e["resource_id"], "inici": e["inici"], "fi": e["fi"], "motiu": e.get("motiu", ""), "creat_per": actor, "creat_at": state.sim_now()})
        elif t == "cancel_cita":
            b = db.get("bookings", e["booking_id"])
            if b and b["estat"] != "cancel·lada":
                b["estat"] = "cancel·lada"
                b["motiu_cancel"] = e.get("motiu", "")
                b["cancel_at"] = state.sim_now()
                db.put("bookings", b["id"], b)
        elif t == "retard_informe":
            p = db.get("participants", e["participant_id"])
            before = dict(p.get("retards_informe", {}))
            p.setdefault("retards_informe", {})
            p["retards_informe"][e["clau"]] = int(p["retards_informe"].get(e["clau"], 0)) + int(e["dies"])
            db.put("participants", p["id"], p)
            state.audit(actor, "coordinacio", "retard_resultat", f"participant {p['id']}", f"Retard de {e['dies']} dies a l'informe {e['clau']}.", abans=before, despres=p["retards_informe"], motiu=e.get("motiu", ""), validacio="validada")
        elif t == "disponibilitat_participant":
            p = db.get("participants", e["participant_id"])
            before = p["disponibilitat"]
            p.setdefault("historial_disponibilitat", []).append({"at": state.sim_now(), "abans": before})
            p["disponibilitat"] = e["disponibilitat"]
            db.put("participants", p["id"], p)
            state.audit(actor, "coordinacio", "canvi_disponibilitat_participant", f"participant {p['id']}", "Nova disponibilitat del participant.", abans=before, despres=e["disponibilitat"], motiu=e.get("motiu", ""), validacio="validada")
        elif t == "franja_no_disponible":
            p = db.get("participants", e["participant_id"])
            p.setdefault("franges_no_disponibles", []).append({"inici": e["inici"], "fi": e["fi"], "motiu": e.get("motiu", "")})
            db.put("participants", p["id"], p)


def describe_effect(e: dict[str, Any], world: World | None = None) -> str:
    t = e["tipus"]
    if t == "bloqueig_recurs":
        s, f = e["inici"], e["fi"]
        return f"Bloquejar {e['resource_id']} el {s[8:10]}/{s[5:7]} de {s[11:]} a {f[11:]}"
    if t == "cancel_cita":
        return f"Anul·lar la cita {e['booking_id']} i alliberar els recursos"
    if t == "retard_informe":
        return f"Endarrerir {e['dies']} dies l'informe {e['clau']} de {e['participant_id']}"
    if t == "disponibilitat_participant":
        noms = {v: k for k, v in WEEKDAYS.items()}
        franges = ", ".join(f"{noms[d['dia_setmana']]} {d['inici']}-{d['fi']}" for d in e["disponibilitat"])
        return f"Nova disponibilitat de {e['participant_id']}: {franges or 'cap'}"
    if t == "franja_no_disponible":
        return f"{e['participant_id']} no pot venir el {e['inici'][8:10]}/{e['inici'][5:7]} de {e['inici'][11:]} a {e['fi'][11:]}"
    return t


def _compress_effects(effects: list[dict[str, Any]]) -> list[str]:
    """Resum llegible: agrupa blocatges del mateix recurs en un període."""
    blocks: dict[str, list[dict[str, Any]]] = {}
    out = []
    for e in effects:
        if e["tipus"] == "bloqueig_recurs":
            blocks.setdefault(e["resource_id"], []).append(e)
        else:
            out.append(describe_effect(e))
    for rid, items in blocks.items():
        if len(items) == 1:
            out.insert(0, describe_effect(items[0]))
        else:
            a, b = min(i["inici"] for i in items), max(i["fi"] for i in items)
            out.insert(0, f"Bloquejar {rid} en {len(items)} jornades, del {a[8:10]}/{a[5:7]} al {b[8:10]}/{b[5:7]}")
    return out


# --- Gestió d'incidències --------------------------------------------------------------
def create_from_scenario(scenario_id: str, actor: str) -> dict[str, Any]:
    row = db.get("incident_catalog", scenario_id)
    if not row:
        raise ValueError("Escenari inexistent")
    world = state.load_world()
    return _create(
        escenari=scenario_id,
        tipus=row["tipus"],
        titol=f"{scenario_id}: {TYPE_LABEL.get(row['tipus'], row['tipus'])}",
        descripcio=row["accio"],
        trigger_at=row["trigger_at"],
        efectes=scenario_effects(row, world),
        actor=actor,
        objectiu=row["objectiu"],
    )


def create_custom(body: dict[str, Any], actor: str, rol: str, seccio: str | None = None) -> dict[str, Any]:
    t = body["tipus"]
    world = state.load_world()
    trigger = body.get("trigger_at") or state.sim_now()
    eff: list[dict[str, Any]] = []
    motiu = body.get("motiu", "").strip()
    if t in ("BLOCK_RESOURCE", "RESOURCE_ABSENCE"):
        rid = body["resource_id"]
        res = world.resources.get(rid)
        if not res:
            raise ValueError("Recurs inexistent")
        if rol == "seccio" and res["seccio"] != seccio:
            raise PermissionError(f"Només pots modificar recursos de {seccio}")
        for d in _range_dates(f"{body['data_inici']}/{body.get('data_fi') or body['data_inici']}"):
            if tu.day_index(date.fromisoformat(d)) in world.base_free.get(rid, {}):
                eff.append({"tipus": "bloqueig_recurs", "resource_id": rid, "inici": f"{d}T{body.get('inici', '00:00')}", "fi": f"{d}T{body.get('fi', '23:55')}", "motiu": motiu})
        if not eff:
            raise ValueError("El recurs no té franges en aquest període")
        titol = f"{res['nom']} no disponible"
    elif t == "CANCEL_APPOINTMENT":
        b = next((x for x in world.bookings if x["id"] == body["booking_id"]), None)
        if not b:
            raise ValueError("Cita inexistent")
        eff.append({"tipus": "cancel_cita", "booking_id": b["id"], "motiu": motiu})
        eff.append({"tipus": "franja_no_disponible", "participant_id": b["participant_id"], "inici": b["inici"], "fi": b["fi"], "motiu": motiu})
        titol = f"Cancel·lació de {b['id']} ({b['participant_id']})"
    elif t == "RESULT_DELAY":
        eff.append({"tipus": "retard_informe", "participant_id": body["participant_id"], "clau": f"{body['visit_id']}:{body['activity_id']}", "dies": int(body["dies"]), "motiu": motiu})
        titol = f"Retard del resultat {body['activity_id']} de {body['participant_id']}"
    elif t == "LIMIT_AVAILABILITY":
        eff.append({"tipus": "disponibilitat_participant", "participant_id": body["participant_id"], "disponibilitat": body["disponibilitat"], "motiu": motiu})
        titol = f"Nova disponibilitat de {body['participant_id']}"
    else:
        raise ValueError("Tipus d'incidència no suportat")
    return _create(escenari=None, tipus=t, titol=titol, descripcio=motiu or titol, trigger_at=trigger, efectes=eff, actor=actor, objectiu=body.get("resource_id") or body.get("participant_id") or body.get("booking_id"), rol=rol)


def _create(*, escenari, tipus, titol, descripcio, trigger_at, efectes, actor, objectiu, rol="coordinacio", extra: dict[str, Any] | None = None) -> dict[str, Any]:
    iid = state.next_id("INC", 4)
    impact = analyse(efectes, trigger_at)
    inc = {
        "id": iid,
        "escenari": escenari,
        "tipus": tipus,
        "tipus_nom": TYPE_LABEL.get(tipus, tipus),
        "titol": titol,
        "descripcio": descripcio,
        "objectiu": objectiu,
        "trigger_at": trigger_at,
        "estat": "oberta",
        "creat_per": actor,
        "creat_rol": rol,
        "creat_at": state.sim_now(),
        "efectes": efectes,
        "efectes_resum": _compress_effects(efectes),
        "impacte": impact,
        "proposal_id": None,
        "historial": [{"at": state.sim_now(), "estat": "oberta", "actor": actor, "nota": "Incidència registrada"}],
        **(extra or {}),
    }
    db.put("incidents", iid, inc)
    state.audit(actor, rol, "incidencia", f"incidència {iid}", f"{titol}. {len(impact['cites_afectades'])} cites afectades.", motiu=descripcio, validacio="pendent", refs={"incident_id": iid})
    if impact["cites_afectades"]:
        state.notify("Coordinació", "rol", f"Incidència {iid}: {titol}", f"Hi ha {len(impact['cites_afectades'])} cites afectades de {len(impact['participants'])} participants. Cal revisar les alternatives.", refs={"incident_id": iid})
    return inc


def _world_after(effects: list[dict[str, Any]], trigger_at: str) -> tuple[World, World]:
    base = state.load_world()
    base.now = max(base.now, tu.parse_datetime(trigger_at))
    w = base.copy()
    apply_effects_world(w, effects)
    return base, w


def analyse(effects: list[dict[str, Any]], trigger_at: str) -> dict[str, Any]:
    """Quines cites i participants queden afectats si s'apliquen els efectes."""
    base, w = _world_after(effects, trigger_at)
    now = w.now
    affected_ids: set[str] = set()
    participants: set[str] = set()
    for e in effects:
        if e["tipus"] == "cancel_cita":
            affected_ids.add(e["booking_id"])
        if "participant_id" in e:
            participants.add(e["participant_id"])
    live_future = [b for b in w.bookings if b["estat"] in ("confirmada", "proposada") and tu.parse_datetime(b["inici"]) >= now]
    for v in validate(w, check_completeness=False):
        for bid in v["booking_ids"]:
            b = next((x for x in live_future if x["id"] == bid), None)
            if b:
                affected_ids.add(bid)
        if v["participant_id"]:
            if any(b["participant_id"] == v["participant_id"] for b in live_future):
                participants.add(v["participant_id"])
    for bid in affected_ids:
        b = next((x for x in base.bookings if x["id"] == bid), None)
        if b:
            participants.add(b["participant_id"])
    # Participants amb agenda però que encara no s'han planificat no es reprogramen aquí.
    with_plan = {b["participant_id"] for b in base.bookings if b["estat"] in ("confirmada", "proposada")}
    target = sorted(p for p in participants if p in with_plan or any(e.get("participant_id") == p for e in effects))
    from services.capacity import capacity_report

    groups = sorted({w.resources[e["resource_id"]]["grup"] for e in effects if e["tipus"] == "bloqueig_recurs" and e["resource_id"] in w.resources})
    # Les cites afectades tornen a ser demanda pendent per a l'anàlisi de capacitat
    w_cap = w.copy()
    for b in w_cap.bookings:
        if b["id"] in affected_ids:
            b["estat"] = "cancel·lada"
    cap = capacity_report(w_cap, groups=groups) if groups else []
    bookings = {b["id"]: b for b in base.bookings}
    return {
        "cites_afectades": sorted(affected_ids),
        "detall_cites": [bookings[i] for i in sorted(affected_ids) if i in bookings],
        "participants": target,
        "capacitat": [c for c in cap if c["nivell"] != "ok"],
    }


def simulate(incident_id: str, strategies: list[str], actor: str) -> dict[str, Any]:
    inc = db.get("incidents", incident_id)
    if not inc:
        raise ValueError("Incidència inexistent")
    if inc["estat"] in ("resolta", "descartada"):
        raise ValueError("La incidència ja està tancada")
    base, w = _world_after(inc["efectes"], inc["trigger_at"])
    impact = analyse(inc["efectes"], inc["trigger_at"])
    participants = impact["participants"]
    if not participants:
        raise ValueError("Aquesta incidència no afecta cap agenda vigent. Primer cal tenir una agenda validada.")
    participants = sorted(participants, key=lambda x: (w.participants[x]["d0_preferit"], x))
    proposal = planning.create_proposal(
        tipus="reprogramacio",
        titol=f"Reprogramació per la incidència {inc['id']} ({inc['titol']})",
        world=w,
        participants=participants,
        strategies=strategies,
        actor=actor,
        keep_fn=planning.keep_done,
        previous_fn=planning.previous_live,
        incident_id=incident_id,
        efectes=inc["efectes"],
        context={"impacte": impact},
        before_bookings=base.bookings,
    )
    if inc.get("proposal_id"):
        other = db.get("proposals", inc["proposal_id"])
        if other and other["estat"] in ("calculant", "pendent_validacio"):
            other["estat"] = "obsoleta"
            db.put("proposals", other["id"], other)
    inc["proposal_id"] = proposal["id"]
    inc["estat"] = "pendent_validacio"
    inc["impacte"] = impact
    inc["historial"].append({"at": state.sim_now(), "estat": "pendent_validacio", "actor": actor, "nota": f"Alternatives calculades a la proposta {proposal['id']}"})
    db.put("incidents", incident_id, inc)
    return proposal


def on_proposal_closed(proposal: dict[str, Any], actor: str, *, approved: bool) -> None:
    iid = proposal.get("incident_id")
    if not iid:
        return
    inc = db.get("incidents", iid)
    if not inc:
        return
    if approved:
        inc["estat"] = "resolta"
        nota = f"Resolta amb l'alternativa «{proposal.get('alternativa_aprovada')}»"
        # Les sol·licituds de participant vinculades queden resoltes
        for r in db.all("requests"):
            if r.get("incident_id") == iid:
                r["estat"] = "resolta"
                db.put("requests", r["id"], r)
    else:
        inc["estat"] = "oberta"
        nota = "Proposta rebutjada; la incidència continua oberta"
    inc["historial"].append({"at": state.sim_now(), "estat": inc["estat"], "actor": actor, "nota": nota})
    db.put("incidents", iid, inc)


def escalate(incident_id: str, actor: str, nota: str) -> dict[str, Any]:
    inc = db.get("incidents", incident_id)
    inc["estat"] = "escalada"
    inc["historial"].append({"at": state.sim_now(), "estat": "escalada", "actor": actor, "nota": nota or "Escalada a coordinació per manca d'agenda vàlida"})
    db.put("incidents", incident_id, inc)
    state.audit(actor, "coordinacio", "escalat", f"incidència {incident_id}", "Sense agenda vàlida: s'escala per valorar capacitat addicional o redistribució.", motiu=nota, validacio="pendent", refs={"incident_id": incident_id})
    sections = {db.get("resources", e["resource_id"])["seccio"] for e in inc["efectes"] if e["tipus"] == "bloqueig_recurs" and db.get("resources", e["resource_id"])}
    for s in sections or {"Coordinació"}:
        state.notify(s, "seccio", f"Cal capacitat addicional ({inc['id']})", f"{inc['titol']}: no hi ha agenda vàlida dins del protocol. Valoreu franges extraordinàries autoritzades.", refs={"incident_id": incident_id})
    return inc


def discard(incident_id: str, actor: str, nota: str) -> dict[str, Any]:
    inc = db.get("incidents", incident_id)
    inc["estat"] = "descartada"
    inc["historial"].append({"at": state.sim_now(), "estat": "descartada", "actor": actor, "nota": nota or "Descartada"})
    db.put("incidents", incident_id, inc)
    if inc.get("proposal_id"):
        p = db.get("proposals", inc["proposal_id"])
        if p and p["estat"] in ("pendent_validacio", "calculant"):
            p["estat"] = "descartada"
            db.put("proposals", p["id"], p)
    state.audit(actor, "coordinacio", "descart_incidencia", f"incidència {incident_id}", "Incidència descartada sense canvis a l'agenda.", motiu=nota, validacio="rebutjada", refs={"incident_id": incident_id})
    return inc


# --- Sol·licituds del participant (E10) ---------------------------------------------------
def create_request(participant_id: str, booking_id: str | None, tipus: str, motiu: str, preferencia: str) -> dict[str, Any]:
    rid = state.next_id("SOL", 4)
    req = {
        "id": rid,
        "participant_id": participant_id,
        "booking_id": booking_id,
        "tipus": tipus,
        "motiu": motiu,
        "preferencia": preferencia,
        "estat": "pendent",
        "creat_at": state.sim_now(),
        "incident_id": None,
    }
    db.put("requests", rid, req)
    labels = {"canvi": "demana canviar una cita", "no_puc_venir": "avisa que no pot venir", "consulta": "fa una consulta"}
    state.notify("Coordinació", "rol", f"{participant_id} {labels.get(tipus, 'envia una sol·licitud')}", motiu or "Sense comentaris", refs={"request_id": rid})
    state.audit(participant_id, "participant", "sollicitud", f"sol·licitud {rid}", f"{participant_id} {labels.get(tipus, 'envia una sol·licitud')}.", motiu=motiu, validacio="pendent", refs={"request_id": rid, "booking_id": booking_id})
    return req


def request_to_incident(request_id: str, actor: str, scope: str = "dia") -> dict[str, Any]:
    req = db.get("requests", request_id)
    if not req or not req.get("booking_id"):
        raise ValueError("La sol·licitud no té cap cita associada")
    b = db.get("bookings", req["booking_id"])
    if scope == "dia":
        s, e = f"{b['inici'][:10]}T00:00", f"{b['inici'][:10]}T23:55"
    else:
        s, e = b["inici"], b["fi"]
    eff = [{"tipus": "franja_no_disponible", "participant_id": b["participant_id"], "inici": s, "fi": e, "motiu": req["motiu"] or "Sol·licitud del participant"}]
    inc = _create(
        escenari=None,
        tipus="PARTICIPANT_REQUEST",
        titol=f"{b['participant_id']} demana canviar la cita del {b['inici'][8:10]}/{b['inici'][5:7]}",
        descripcio=req["motiu"] or "Sol·licitud de canvi des del portal",
        trigger_at=state.sim_now(),
        efectes=eff,
        actor=actor,
        objectiu=b["participant_id"],
        extra={"request_id": request_id},
    )
    req["estat"] = "en_gestio"
    req["incident_id"] = inc["id"]
    db.put("requests", request_id, req)
    return inc
