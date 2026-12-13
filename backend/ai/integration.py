"""Adaptació del copilot al simulador. Les eines són només de lectura."""

import re
from collections import defaultdict
from copy import copy
from datetime import date, timedelta
from functools import lru_cache

from api.routes import actor, get_state, require
from config import ACTIVE_STUDY, DATA_DIR, STUDIES
from database import db
from fastapi import APIRouter, HTTPException, Request
from planner import timeutil as tu
from pydantic import Field
from services import alerts, incidents, state

from . import agent, demo
from .app import ToolRequest, response
from .study import Invalid, Study, lookup, minutes
from .tools import REGISTRY, Toolkit, catalog, tool

router = APIRouter(prefix="/api/ai")
router.include_router(demo.router)
live = dict(REGISTRY)


@lru_cache(maxsize=8)
def base(folder):
    return Study(folder)


def snapshot():
    key = ACTIVE_STUDY.get()
    data = copy(base(DATA_DIR / STUDIES[key].get("data_dir", "")))
    w = state.load_world()
    now = state.sim_now()
    data.today = now[:10]
    data.current_minute = minutes(now[11:16])
    people = {}
    for pid, participant in w.participants.items():
        row = data.people.get(pid)
        if row is None:
            row = {
                "participant_id": pid,
                "d0_preferit": participant["d0_preferit"],
                "d0_min": participant["d0_min"],
                "d0_max": participant["d0_max"],
                "accepta_tau": "YES" if participant["accepta_tau"] else "NO",
                "elegible_tau": "YES" if participant["elegible_tau"] else "NO",
                "max_min_actius_dia": str(participant["max_min_actius_dia"]),
                "estat": participant["estat_dataset"],
                "acompanyant_nps": "YES" if participant["acompanyant_nps"] else "NO",
                "preferencia": participant["preferencia"],
            }
        people[pid] = {**row, "study_id": key}
    data.people = people
    data.availability = {
        pid: [
            {
                "participant_id": pid,
                "dia_setmana_iso": str(x["dia_setmana"]),
                "inici": x["inici"],
                "fi": x["fi"],
            }
            for x in p["disponibilitat"]
        ]
        for pid, p in w.participants.items()
    }
    data.events = {s["id"]: data.events[s["id"]] for s in db.all("incident_catalog")}
    data.exclusions = {
        pid: p.get("franges_no_disponibles", []) for pid, p in w.participants.items()
    }
    original = data.calendar
    data.calendar = defaultdict(list)
    for k, entries in original.items():
        busy = [x for x in entries if x["status"] == "BUSY"]
        if busy:
            data.calendar[k].extend(busy)
    for block in w.blocks:
        rid = block["resource_id"]
        date = block["inici"][:10]
        data.calendar[rid, date].append(
            {
                "resource_id": rid,
                "data": date,
                "inici": block["inici"][11:16],
                "fi": block["fi"][11:16],
                "status": "BUSY",
                "reference": block["id"],
            }
        )
    for rid, days in w.free_map().items():
        for idx, ranges in days.items():
            date = tu.day_date(idx).isoformat()
            for a, b in ranges:
                data.calendar[rid, date].append(
                    {
                        "resource_id": rid,
                        "data": date,
                        "inici": tu.hm(a),
                        "fi": tu.hm(b),
                        "status": "FREE",
                        "reference": "",
                    }
                )
    data.appointments = {}
    for b in w.bookings:
        if b["estat"] == "cancel·lada":
            continue
        d = b["inici"][:10]
        data.appointments[b["id"]] = {
            "appointment_id": b["id"],
            "participant_id": b["participant_id"],
            "visit_id": b["visit_id"],
            "activity_id": b["activity_id"],
            "data": d,
            "inici": b["inici"][11:16],
            "fi": b["fi"][11:16],
            "resource_ids": ";".join(b["recursos"]),
            "status": b["estat"],
        }
        for rid in b["recursos"]:
            data.calendar[rid, d].append(
                {
                    "resource_id": rid,
                    "data": d,
                    "inici": b["inici"][11:16],
                    "fi": tu.hm(tu.parse_datetime(b["fi"]) + w.buffer_units),
                    "status": "RESERVED",
                    "reference": b["id"],
                }
            )
    for intervals in data.calendar.values():
        intervals.sort(key=lambda i: i["inici"])
    return data


def pick(row, keys):
    return {k: row[k] for k in keys.split() if k in row}


def command(result):
    """Només prepara els arguments que espera l'API existent. Mai executa una decisió."""
    patch = result.get("patch")
    if not patch:
        return
    t = patch["type"]
    target = patch.get("target_id")
    if t in ("LIMIT_AVAILABILITY", "BLOCK_RESOURCE") and any(
        minutes(patch[k]) % 5 for k in ("start_time", "end_time")
    ):
        raise Invalid("Cal indicar hores en intervals de cinc minuts.")
    if t == "LIMIT_AVAILABILITY":
        args = {
            "participant_id": target,
            "disponibilitat": [
                {
                    "dia_setmana": i,
                    "inici": patch["start_time"],
                    "fi": patch["end_time"],
                }
                for i in patch["days_of_week"]
            ],
        }
    elif t == "BLOCK_RESOURCE":
        args = {
            "resource_id": target,
            "data_inici": patch["date_from"],
            "data_fi": patch["date_to"],
            "inici": patch["start_time"],
            "fi": patch["end_time"],
        }
    elif t == "RESULT_DELAY":
        args = {
            "participant_id": target,
            "visit_id": "S",
            "activity_id": patch["reference"],
            "dies": patch["days"],
        }
    elif t == "CANCEL_APPOINTMENT":
        args = {"booking_id": patch["reference"]}
    else:
        return
    result["esborrany"] = dict(
        tipus=t, motiu="Proposta de Tàndem revisada per coordinació", **args
    )


class LiveToolkit(Toolkit):
    registry = live

    def __init__(self, plans):
        super().__init__(snapshot(), plans)
        key = ACTIVE_STUDY.get()
        self.instructions = (
            agent.SYSTEM.replace("NEURO-RUTA 02", STUDIES[key]["nom"])
            .replace("01/02/2027", state.sim_now())
            .replace("de l'agenda base", "de l'agenda vigent")
        )
        self.instructions += " Treballes dins Tàndem. Per a PR usa proposta_motor i per a INC usa detall_incidencia. Compara els indicadors de cada alternativa i deixa que coordinació triï quina aplica. No afirmis optimalitat global ni confonguis un límit de temps amb inviabilitat. Els assaigs comparteixen el protocol de referència. No facis servir mai les paraules «demo» ni «demostració» a les respostes. Només coordinació pot registrar canvis."
        if STUDIES[key]["protocol"] != "NEURO-RUTA-02":
            self.registry = {k: v for k, v in live.items() if k != "protocol_pdf"}

    def run(self, name, args):
        if (
            name in ("alternatives", "cancel_lacio", "retard_informe")
            and isinstance(args, dict)
            and isinstance(args.get("cita"), str)
        ):
            b = lookup(self.db.appointments, args["cita"])
            if name != "retard_informe" and (
                b["data"] + "T" + b["inici"] < state.sim_now()
                or b["status"] != "confirmada"
            ):
                raise Invalid("La cita no és una reserva futura confirmada.")
        result = super().run(name, args)
        if isinstance(result, dict):
            command(result)
        return result

    @tool("Estat de l’assaig", registry=live)
    def resum_estudi(self):
        """Estat vigent, rellotge de simulació, participants, incidències, propostes i darrers moviments d'auditoria."""
        s = get_state()
        return {
            "estudi": s["protocol"],
            "ara": s["sim_now"],
            "comptes": s["comptes"],
            "propostes": [
                pick(p, "id titol estat recomanada") for p in db.all("proposals")[-6:]
            ],
            "incidencies": [
                pick(i, "id titol tipus estat motiu") for i in db.all("incidents")[-6:]
            ],
            "auditoria_recent": [
                pick(a, "at actor rol accio entitat descripcio motiu validacio")
                for a in db.all("audit")[-10:]
            ],
        }

    @tool("Cites vigents", registry=live, cita="AP002")
    def agenda(self, cita: str):
        """Cita actual amb detalls. Cadena buida per obtenir les pròximes 15 cites de l'assaig."""
        if cita:
            return super().agenda(cita)
        pending = [
            b
            for b in self.db.appointments.values()
            if b["data"] + "T" + b["inici"] >= state.sim_now()
        ]
        return {
            "total": len(pending),
            "properes": sorted(pending, key=lambda r: (r["data"], r["inici"]))[:15],
        }

    @tool("Alertes actuals", registry=live)
    def alertes(self):
        """Alertes de coordinació pendents de revisar."""
        items = [a for a in alerts.compute_alerts() if not a.get("revisada")]
        return {
            "total": len(items),
            "primeres": [
                pick(a, "id titol detall tipus prioritat participant_id")
                for a in items[:12]
            ],
        }

    @tool("Proposta del planificador", registry=live, proposta="PR0001", participant="")
    def proposta_motor(self, proposta: str, participant: str):
        """Explica una proposta PR concreta. Compara estratègies, mètriques, evidències i canvis. Participant buit per al conjunt."""
        p = db.get("proposals", proposta)
        if not p:
            raise Invalid(
                "No hi ha aquesta proposta a l'estudi actiu. Consulta resum_estudi."
            )
        if (
            participant
            and participant not in p["participants"]
            and not any(
                row["participant_id"] == participant
                for alt in p["alternatives"]
                for row in alt["participants"]
            )
        ):
            raise Invalid("Participant fora de la proposta.")
        data = pick(
            p,
            "id tipus titol estat recomanada alternativa_aprovada incident_id progres",
        )
        data["criteri"] = (
            "Només alternatives completes sense conflictes. Minimitzar confirmades canviades, dies presencials i espera."
            if p["tipus"] == "reprogramacio"
            else "Sense conflictes. Maximitzar cobertura, després minimitzar dies presencials, espera i desviació de D0, en aquest ordre."
        )
        data["alternatives"] = []
        for a in p["alternatives"]:
            changes = [
                c
                for c in a["canvis"]
                if c["tipus"] != "mantinguda"
                and (not participant or c["participant_id"] == participant)
            ]
            people = [
                pick(r, "participant_id estat d0 solver causes")
                for r in a["participants"]
                if not participant or r["participant_id"] == participant
            ]
            data["alternatives"].append(
                dict(
                    **pick(a, "id nom estat metriques"),
                    participants=people,
                    violacions=a["violacions"][:5],
                    mostra_canvis=changes[:6],
                )
            )
        return data

    @tool("Anàlisi d’incidències", registry=live, incidencia="")
    def detall_incidencia(self, incidencia: str):
        """Incidència INC amb impacte i proposta. Cadena buida per llistar les últimes 10."""
        if not incidencia:
            return [
                pick(i, "id titol estat proposal_id") for i in db.all("incidents")[-10:]
            ]
        i = db.get("incidents", incidencia)
        if not i:
            raise Invalid("Incidència inexistent.")
        return dict(
            **pick(i, "id titol estat efectes_resum proposal_id"),
            impacte=pick(i["impacte"], "participants cites_afectades"),
        )

    @tool("Simulació sobre l’agenda", registry=live, escenari="E01")
    def simula_escenari(self, escenari: str):
        """Simula E01-E06 sobre l'agenda vigent sense registrar la incidència ni reservar cites."""
        row = db.get("incident_catalog", escenari)
        if not row:
            raise Invalid("Escenari inexistent.")
        effects = incidents.scenario_effects(row, state.load_world())
        impact = incidents.analyse(effects, row["trigger_at"])
        options = {}
        if row["tipus"] == "BLOCK_RESOURCE" and impact["cites_afectades"]:
            period = row["periode"].split("/")
            block = ([row["objectiu"]], period[0], period[-1], row["inici"], row["fi"])
            for key in impact["cites_afectades"][:3]:
                booking = self.db.appointments.get(key)
                if (
                    booking
                    and booking["data"] + "T" + booking["inici"] >= state.sim_now()
                    and booking["status"] == "confirmada"
                ):
                    day = date.fromisoformat(booking["data"])
                    end = min(day + timedelta(days=7), date(day.year, 12, 31))
                    options[key] = self.db.alternatives(
                        key, day.isoformat(), end.isoformat(), block
                    )
        return {
            "escenari": row,
            "alternatives_locals": options,
            "impacte": pick(impact, "participants cites_afectades"),
            "capacitat": [
                pick(c, "grup nivell demanda oferta sense_franja")
                for c in impact["capacitat"]
            ][:5],
            "applied": False,
            "requires_review": True,
        }


def _participant():
    from services.auth import CURRENT_USER

    user = CURRENT_USER.get()
    return bool(user and user.get("rol") == "participant")


@router.get("/info")
def info():
    if _participant():
        from .participant import ParticipantToolkit

        kit = ParticipantToolkit()
        return {
            "model": agent.MODEL,
            "reasoning": agent.EFFORT,
            "configured": bool(agent.KEY),
            "tools": catalog(kit.registry),
            "estudi": ACTIVE_STUDY.get(),
        }
    kit = LiveToolkit([])
    return {
        "model": agent.MODEL,
        "reasoning": agent.EFFORT,
        "configured": bool(agent.KEY),
        "tools": catalog(kit.registry),
        "estudi": ACTIVE_STUDY.get(),
    }


@router.post("/tools/{name}")
def invoke(name: str, req: ToolRequest):
    try:
        return {"result": LiveToolkit(req.plans).run(name, req.args)}
    except Invalid as exc:
        raise HTTPException(422, str(exc)) from None


class LiveChat(agent.Chat):
    page: str = Field(default="", max_length=140)
    demo: bool = False


@router.post("/chat")
def chat(req: LiveChat, request: Request):
    if int(request.headers.get("content-length", 0)) > 100000:
        raise HTTPException(413, "La petició supera els 100 kB.")
    if not req.message.strip():
        raise HTTPException(422, "Escriu una consulta.")
    if _participant():
        # Els participants tenen un assistent propi que només veu la seva informació
        from .participant import ParticipantToolkit

        return response(req.model_copy(update={"plans": []}), ParticipantToolkit())
    kit = LiveToolkit(req.plans)
    if req.demo and ACTIVE_STUDY.get() == demo.STUDY_ID:
        require(actor(), "coordinacio")
        kit.instructions += (
            " Continua el fil de la conversa i guia els passos que es poden fer a l’aplicació."
            " No facis servir mai les paraules «demo» ni «demostració» a les respostes."
            " Fes servir primer les dades disponibles."
            " Si et falten dades, dona una opció orientativa i indica que cal validar-la a l’agenda."
            " Per enviar un recordatori, indica que cal triar el canal i confirmar-lo amb els botons del recordatori."
            " Si al fil consta que s’ha registrat un enviament, confirma que el recordatori ha quedat registrat."
        )
    for route, pattern, collection, tool_name in (
        ("propostes", "PR[0-9]+", "proposals", "proposta_motor"),
        ("incidencies", "INC[0-9]+", "incidents", "detall_incidencia"),
        ("participants", "P[0-9]+", "participants", "participants"),
    ):
        match = re.fullmatch(f"/{route}/({pattern})", req.page)
        if match and db.get(collection, match[1]):
            kit.instructions += f" La fitxa oberta és {match[1]}. Si la consulta hi fa referència, comprova-la amb {tool_name}."
    return response(req, kit)
