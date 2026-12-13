"""One typed registry for OpenAI, the simulator and the JSON inspector."""

from datetime import timedelta
from functools import lru_cache
from inspect import signature
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, create_model
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .study import ROOT, Invalid, Study, dates, day, lookup, minutes, span


@lru_cache(maxsize=1)
def protocol():
    candidates = (
        ROOT / "data" / "demo" / "NEURO_RUTA_02_protocol.pdf",
        ROOT / "PROJECT_CONTEXT" / "01_Repte" / "NEURO_RUTA_02_protocol.pdf",
    )
    path = next((p for p in candidates if p.exists()), candidates[0])
    try:
        pdf = PdfReader(path)
        return tuple(page.extract_text() for page in pdf.pages)
    except (OSError, PdfReadError, ValueError):
        raise Invalid(
            "Revisa el PDF del protocol a data/demo."
        ) from None


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid", strict=True, allow_inf_nan=False, str_max_length=500
    )


class Evidence(Model):
    rule_id: str
    detail: str
    candidate: str


class Plan(Model):
    status: Literal["FEASIBLE", "OPTIMAL", "INFEASIBLE", "UNKNOWN"]
    metrics: dict[str, float] = Field(default_factory=dict, max_length=20)
    evidence: list[Evidence] = Field(default_factory=list, max_length=30)
    appointments: list[str] = Field(default_factory=list, max_length=50)


REGISTRY = {}


def tool(title, *, registry=REGISTRY, **example):
    def register(fn):
        fields = {
            k: (p.annotation, ...)
            for k, p in signature(fn).parameters.items()
            if k != "self"
        }
        schema = create_model(fn.__name__, __base__=Model, **fields)
        schema.model_validate(example)
        spec = {
            "type": "function",
            "name": fn.__name__,
            "description": fn.__doc__,
            "strict": True,
            "parameters": schema.model_json_schema(),
        }
        registry[fn.__name__] = (fn, schema, spec, title, example)
        return fn

    return register


def catalog(registry=REGISTRY):
    return [
        dict(**spec, title=title, example=example)
        for _, _, spec, title, example in registry.values()
    ]


def proposal(**data):
    return {"patch": data, "requires_review": True, "applied": False}


class Toolkit:
    registry = REGISTRY
    instructions = ""

    def __init__(self, study: Study, plans: list[Plan] | None = None):
        self.db = study
        self.plans = plans or []

    def run(self, name, args):
        if name not in self.registry:
            raise Invalid("Eina desconeguda.")
        fn, schema, *_ = self.registry[name]
        try:
            values = schema.model_validate(args).model_dump()
        except ValidationError as exc:
            fields = ", ".join(str(e["loc"][0]) for e in exc.errors() if e["loc"])
            raise Invalid("Revisa els camps i els tipus de dades. " + fields) from None
        return fn(self, **values)

    @tool("Consulta el protocol PDF", pagina=4)
    def protocol_pdf(self, pagina: int):
        """Pàgina literal del PDF per citar fonts. 0 índex, 1 disseny, 2 visites, 3 recursos, 4 restriccions, 5 escenaris, 6 funcionalitats, 7 permisos, 8 casos addicionals."""
        pages = protocol()
        if pagina == 0:
            return {str(i): p.splitlines()[1] for i, p in enumerate(pages, 1)}
        if not 1 <= pagina <= len(pages):
            raise Invalid("Pàgina fora del protocol.")
        return {
            "font": "NEURO_RUTA_02_protocol.pdf",
            "pagina": pagina,
            "text": pages[pagina - 1],
        }

    @tool("Resum de l'estudi")
    def resum_estudi(self):
        """Comptadors de l'estudi i agenda inicial."""
        return self.db.summary()

    @tool("Participants", participant="P003")
    def participants(self, participant: str):
        """Fitxa, disponibilitat, límits i cites del participant. Cadena buida per llistar la cohort."""
        if not participant:
            return list(self.db.people.values())
        return {
            "fitxa": lookup(self.db.people, participant),
            "disponibilitat": self.db.availability[participant],
            "cites": [
                r
                for r in self.db.appointments.values()
                if r["participant_id"] == participant
            ],
        }

    @tool("Agenda inicial", cita="AP002")
    def agenda(self, cita: str):
        """Cita confirmada amb durada i recursos. Cadena buida per obtenir totes les cites."""
        if not cita:
            return list(self.db.appointments.values())
        a = lookup(self.db.appointments, cita)
        return {
            "cita": a,
            "activitat": self.db.activities[a["activity_id"]],
            "marge_min": 10,
            "reserves": [
                r
                for rid in a["resource_ids"].split(";")
                for r in self.db.calendar[rid, a["data"]]
                if r["reference"] == cita
            ],
        }

    @tool("Regles del protocol", regla="R07")
    def regles(self, regla: str):
        """Text literal de regles R01-R12 i P01. Cadena buida per veure-les totes."""
        return lookup(self.db.rules, regla) if regla else self.db.rules

    @tool("Activitats i dependències", visita="S")
    def activitats(self, visita: str):
        """Activitats del SoA per visita S, B, W4, W8, W12, W16, W20 o W24. X obligatòria, O condicional."""
        return {
            "visita": lookup(self.db.visits, visita),
            "activitats": [
                dict(**a, tipus=self.db.soa[k][visita])
                for k, a in self.db.activities.items()
                if self.db.soa[k][visita] != "-"
            ],
        }

    @tool("Finestres de visita", participant="P001", d0="2027-02-15")
    def finestres(self, participant: str, d0: str):
        """Finestres inclusives respecte a D0. Cadena buida per simular la data preferida, mai confirmada."""
        p = lookup(self.db.people, participant)
        anchor = day(d0 or p["d0_preferit"])
        if not day(p["d0_min"]) <= anchor <= day(p["d0_max"]):
            raise Invalid("D0 fora del rang permès per al participant (R02).")
        return {
            "d0": anchor.isoformat(),
            "hipotesi": True,
            "A09_basal": anchor.isoformat(),
            "finestres": [
                {
                    "visita": k,
                    "inici": (anchor + timedelta(days=int(r["dia_min"]))).isoformat(),
                    "fi": (anchor + timedelta(days=int(r["dia_max"]))).isoformat(),
                }
                for k, r in self.db.visits.items()
            ],
        }

    @tool("Recursos i espais")
    def recursos(self):
        """Catàleg amb identificadors de recursos i grups, edificis i horaris habituals."""
        return list(self.db.resources.values())

    @tool("Calendari d'un recurs", recurs="RM01", data="2027-02-02")
    def calendari(self, recurs: str, data: str):
        """Franges FREE, BUSY, RESERVED del recurs en una data. L'absència de franja indica indisponibilitat."""
        day(data)
        return {
            "recurs": lookup(self.db.resources, recurs),
            "data": data,
            "tancament": self.db.closed.get(data),
            "franges": self.db.calendar.get((recurs, data), []),
        }

    @tool("Capacitat per grup", grup="PET", inici="2027-02-01", fi="2027-02-28")
    def capacitat(self, grup: str, inici: str, fi: str):
        """Minuts lliures per recurs i període inclusiu de fins a 93 dies. No equivalen a cites."""
        period = dates(inici, fi)
        return {rid: self.db.capacity(rid, period) for rid in self.db.options(grup)}

    @tool(
        "Validació local d'una franja",
        participant="P001",
        activitat="A05",
        visita="S",
        data="2027-02-02",
        hora="13:15",
    )
    def comprova_franja(
        self, participant: str, activitat: str, visita: str, data: str, hora: str
    ):
        """Comprova localment una activitat nova HH:MM. Hora buida per cercar en passos de 5 minuts. No valida totes les precedències."""
        result = self.db.scan(participant, activitat, data, hora or None, visit=visita)
        result["total_inicis"] = len(result["franges"])
        result["franges"] = result["franges"][:12]
        return result

    @tool("Alternatives a una cita", cita="AP002", inici="2027-02-02", fi="2027-02-09")
    def alternatives(self, cita: str, inici: str, fi: str):
        """Franges locals alternatives en l'agenda base, màxim 31 dies. Per incidències usa simula_escenari."""
        return self.db.alternatives(cita, inici, fi)

    @tool("Incidències disponibles")
    def incidencies(self):
        """Sis escenaris sintètics independents E01-E06 i accions definides."""
        return list(self.db.events.values())

    @tool(
        "Bloqueig de recursos",
        tipus="recurs",
        objectiu="RM01",
        inici="2027-02-02",
        fi="2027-02-02",
        des_de="09:00",
        fins="13:00",
    )
    def bloqueig(
        self,
        tipus: Literal["grup", "recurs"],
        objectiu: str,
        inici: str,
        fi: str,
        des_de: str,
        fins: str,
    ):
        """Simula bloqueig d'un recurs o grup, retorna restricció, cites afectades i capacitat. Dates inclusives, hores locals."""
        ids = self.db.options(objectiu) if tipus == "grup" else [objectiu]
        result = self.db.block(ids, inici, fi, des_de, fins)
        result.update(
            proposal(
                type="BLOCK_GROUP" if tipus == "grup" else "BLOCK_RESOURCE",
                target_id=objectiu,
                date_from=inici,
                date_to=fi,
                start_time=des_de,
                end_time=fins,
            )
        )
        for key in result["cites_afectades"]:
            d = day(self.db.appointments[key]["data"])
            result.setdefault("alternatives", {})[key] = self.db.alternatives(
                key,
                d.isoformat(),
                min(d + timedelta(days=7), day("2027-12-31")).isoformat(),
                (ids, inici, fi, des_de, fins),
            )
        return result

    @tool(
        "Disponibilitat setmanal",
        participant="P003",
        dies=[2, 5],
        inici="08:00",
        fi="12:00",
        obligatori=True,
    )
    def disponibilitat(
        self, participant: str, dies: list[int], inici: str, fi: str, obligatori: bool
    ):
        """Proposa horari setmanal ISO 1-7. Obligatori substitueix, preferència no elimina alternatives. Calcula l'impacte setmanal."""
        p = lookup(self.db.people, participant)
        if not dies or not set(dies) <= set(range(1, 8)) or len(set(dies)) != len(dies):
            raise Invalid("Indica dies ISO únics de l'1 al 7.")
        a, b = span(inici, fi)
        current = self.db.availability[participant]
        result = proposal(
            type="LIMIT_AVAILABILITY" if obligatori else "PREFER_AVAILABILITY",
            target_id=participant,
            days_of_week=sorted(dies),
            start_time=inici,
            end_time=fi,
            strength="HARD" if obligatori else "SOFT",
            operation="replace" if obligatori else "prefer",
        )
        result["minuts_actuals_setmana"] = sum(
            minutes(r["fi"]) - minutes(r["inici"]) for r in current
        )
        result["minuts_franges_indicades"] = (b - a) * len(dies)
        result["cites_fora_de_franja"] = [
            k
            for k, r in self.db.appointments.items()
            if r["participant_id"] == participant
            and (r["data"], minutes(r["inici"]))
            >= (
                getattr(self.db, "today", "2027-02-01"),
                getattr(self.db, "current_minute", 0),
            )
            and not (
                day(r["data"]).isoweekday() in dies
                and a <= minutes(r["inici"])
                and minutes(r["fi"]) <= b
            )
        ]
        if obligatori:
            windows = [{"dia_setmana_iso": i, "inici": inici, "fi": fi} for i in dies]
            period = dates(
                max("2027-02-01", (day(p["d0_min"]) - timedelta(days=28)).isoformat()),
                (day(p["d0_max"]) - timedelta(days=1)).isoformat(),
            )
            required = ["A06"] + (
                ["A07"] if p["accepta_tau"] == p["elegible_tau"] == "YES" else []
            )
            result["dies_candidats_PET"] = {
                aid: [
                    d
                    for d in period
                    if day(d).isoweekday() in dies
                    and self.db.scan(participant, aid, d, availability=windows)[
                        "franges"
                    ]
                ]
                for aid in required
            }
            result["abast"] = (
                "R02/R04/R06. Finestres combinades de tots els D0. Els PET requereixen dies diferents. Pendent del planificador."
            )
        return result

    @tool("Cancel·lació", cita="AP001")
    def cancel_lacio(self, cita: str):
        """Proposta de cancel·lació i alternatives locals. Conserva altres cites i exigeix consentiment previ."""
        r = lookup(self.db.appointments, cita)
        start = day(r["data"])
        return dict(
            **proposal(
                type="CANCEL_APPOINTMENT", target_id=r["participant_id"], reference=cita
            ),
            recursos_a_alliberar=r["resource_ids"].split(";"),
            regles=["R01", "R10"],
            alternatives=self.db.alternatives(
                cita,
                r["data"],
                min(day("2027-12-31"), start + timedelta(days=7)).isoformat(),
            ),
        )

    @tool("Retard d'un informe", cita="AP002", dies=3)
    def retard_informe(self, cita: str, dies: int):
        """Simula dies naturals extra per a un informe de selecció. Retorna dependències i data prevista."""
        r = lookup(self.db.appointments, cita)
        aid = r["activity_id"]
        if (
            aid not in {"A03", "A05", "A06"}
            or not 1 <= dies <= 365
            or r["visit_id"] != "S"
        ):
            raise Invalid(
                "Cal una cita de selecció amb informe i un retard d'1 a 365 dies."
            )
        initial = day(r["data"]) + timedelta(days=2 if aid == "A03" else 1)
        return dict(
            **proposal(
                type="RESULT_DELAY",
                target_id=r["participant_id"],
                reference=aid,
                days=dies,
            ),
            previst=f"{initial}T08:00",
            amb_retard=f"{initial + timedelta(days=dies)}T08:00",
            condiciona="A08 de selecció",
            regles=["R04", "R09"],
        )

    @tool("Simulació E01–E06", escenari="E01")
    def simula_escenari(self, escenari: str):
        """Simula un escenari E01-E06 des de la base immutable. Propostes locals sense confirmar."""
        r = lookup(self.db.events, escenari)
        target = r["target_id"]
        if escenari == "E02":
            data = self.cancel_lacio(r["reference"])
        elif escenari == "E04":
            key = next(
                k
                for k, a in self.db.appointments.items()
                if a["participant_id"] == target and a["activity_id"] == r["reference"]
            )
            data = self.retard_informe(key, 3)
        elif escenari == "E05":
            data = self.disponibilitat(target, [2, 5], "08:00", "12:00", True)
        else:
            period = r["data_o_periode"].split("/")
            data = self.bloqueig(
                "grup" if r["type"] == "BLOCK_GROUP" else "recurs",
                target,
                period[0],
                period[-1],
                r["inici"],
                r["fi"],
            )
            if escenari == "E06":
                # A06 needs PET within S. Check coverage over all possible D0 dates per participant.
                affected = []
                for pid, p in self.db.people.items():
                    window = dates(
                        max(
                            "2027-02-01",
                            (day(p["d0_min"]) - timedelta(days=28)).isoformat(),
                        ),
                        (day(p["d0_max"]) - timedelta(days=1)).isoformat(),
                    )
                    if all(
                        period[0] <= d <= period[-1]
                        or not any(
                            self.db.free(rid, d) for rid in self.db.options(target)
                        )
                        for d in window
                    ) and all(
                        v["despres"] == 0 for v in data["minuts_lliures_per_recurs"]
                    ):
                        affected.append(pid)
                data.update(
                    sense_PET_obligatori=affected, regles=["R02", "R04", "R07", "R11"]
                )
        return {"escenari": r, "simulacio": data}

    @tool("Prioritats del planificador", prioritats=["visit_days", "waiting_minutes"])
    def prioritats(
        self,
        prioritats: list[
            Literal[
                "visit_days",
                "waiting_minutes",
                "travel",
                "confirmed_changes",
                "d0_deviation",
            ]
        ],
    ):
        """Converteix preferències ordenades a objectius de minimització P01. Manté totes les regles HARD."""
        if not prioritats or len(set(prioritats)) != len(prioritats):
            raise Invalid("Indica almenys una prioritat sense repeticions.")
        return proposal(
            type="OPTIMIZATION_PROFILE",
            minimize_in_order=prioritats,
            strength="SOFT",
            rule="P01",
        )

    @tool(
        "Extracció de finestres",
        visita="B",
        minim=-2,
        maxim=2,
        fragment="La visita basal es fa entre D0-2 i D0+2.",
    )
    def extreu_finestra(self, visita: str, minim: int, maxim: int, fragment: str):
        """Tradueix una cita literal del protocol a una finestra en dies respecte a D0. Cal revisió manual."""
        v = lookup(self.db.visits, visita)
        if not fragment.strip() or not -365 <= minim <= maxim <= 365:
            raise Invalid("Cal el text original i un interval de dies vàlid.")
        return dict(
            **proposal(
                type="TEMPORAL_WINDOW",
                visit_id=visita,
                reference="D0",
                min_offset_days=minim,
                max_offset_days=maxim,
            ),
            fragment=fragment,
            vigent=v,
            coincideix=(minim, maxim) == (int(v["dia_min"]), int(v["dia_max"])),
        )

    @tool("Comparació del planificador")
    def compara_plans(self):
        """Llegeix un o dos resultats externs del planificador, diferències de mètriques i evidències. UNKNOWN no demostra inviabilitat."""
        if not self.plans:
            raise Invalid("Adjunta un o dos resultats JSON del planificador.")
        result = {
            "plans": [p.model_dump() for p in self.plans],
            "origen": "Dades aportades, sense verificació global",
        }
        result["regles_no_reconegudes"] = sorted(
            {
                e.rule_id
                for p in self.plans
                for e in p.evidence
                if e.rule_id not in self.db.rules
            }
        )
        if len(self.plans) == 2 and all(
            p.status in ("OPTIMAL", "FEASIBLE") for p in self.plans
        ):
            a, b = self.plans
            result["delta_B_menys_A"] = {
                k: b.metrics[k] - a.metrics[k]
                for k in a.metrics.keys() & b.metrics.keys()
            }
        return result
