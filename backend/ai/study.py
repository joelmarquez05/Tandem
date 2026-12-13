"""Consultes deterministes sobre les dades de demostració. No reserva cap recurs."""

import csv
import os
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_DEFAULT_DATA = ROOT / "data" / "demo"
DATA = Path(
    os.environ.get(
        "TRIALFLOW_DATA_DIR",
        _DEFAULT_DATA if _DEFAULT_DATA.exists() else ROOT / "PROJECT_CONTEXT" / "02_Dades",
    )
)
BASE = "2027-02-01"
MARGIN = 10
LIMIT = (
    "Comprovació local de franges. Cal validar l'agenda conjunta amb el planificador."
)


class Invalid(Exception):
    """Missatge de validació segur per a l'usuari."""


def day(value: str) -> date:
    try:
        result = date.fromisoformat(value)
        if result.year == 2027 and result.isoformat() == value:
            return result
    except ValueError:
        pass
    raise Invalid("Cal una data vàlida de 2027 en format AAAA-MM-DD.")


def minutes(s: str) -> int:
    if len(s) == 5 and s[2] == ":" and s[:2].isdigit() and s[3:].isdigit():
        h, m = int(s[:2]), int(s[3:])
        if h < 24 and m < 60:
            return h * 60 + m
    raise Invalid("Hora invàlida. Fes servir HH:MM.")


def clock(m):
    return f"{m // 60:02d}:{m % 60:02d}"


def span(start, end):
    a, b = minutes(start), minutes(end)
    if a >= b:
        raise Invalid("L'inici ha de ser anterior al final.")
    return a, b


def dates(start, end, limit=93):
    a, b = day(start), day(end)
    if not 0 <= (b - a).days < limit:
        raise Invalid(f"El període ha de tenir entre 1 i {limit} dies.")
    return [(a + timedelta(days=i)).isoformat() for i in range((b - a).days + 1)]


def rows(name, folder=DATA):
    with (folder / f"{name}.csv").open(encoding="utf-8-sig", newline="") as file:
        yield from csv.DictReader(file)


def lookup(table, key):
    if key not in table:
        raise Invalid(f"Identificador desconegut: {key[:40]}. Consulta el catàleg.")
    return table[key]


class Study:
    def __init__(self, folder=DATA):
        def indexed(name, key):
            return {r[key]: r for r in rows(name, folder)}

        self.people = indexed("participants", "participant_id")
        self.resources = indexed("recursos", "resource_id")
        self.activities = indexed("activitats", "activity_id")
        self.visits = indexed("visites", "visit_id")
        self.soa = indexed("schedule_of_activities", "activity_id")
        self.rules = indexed("regles", "rule_id")
        self.appointments = indexed("cites_inicials", "appointment_id")
        self.events = indexed("incidencies", "scenario_id")
        self.closed = indexed("tancaments", "data")
        self.availability = defaultdict(list)
        self.calendar = defaultdict(list)
        for r in rows("disponibilitat_participants", folder):
            self.availability[r["participant_id"]].append(r)
        for r in rows("calendaris_2027", folder):
            self.calendar[r["resource_id"], r["data"]].append(r)

    def options(self, group):
        options = [k for k, r in self.resources.items() if r["group_id"] == group]
        if not options:
            raise Invalid("Grup de recursos desconegut.")
        return options

    def summary(self):
        return {
            "estudi": "NEURO-RUTA-02",
            "data_base": BASE,
            "fus": "Europe/Madrid",
            "participants": len(self.people),
            "recursos": len(self.resources),
            "activitats": len(self.activities),
            "cites_confirmades": len(self.appointments),
            "escenaris": len(self.events),
            "avis": "Dades sintètiques. Només s'ha proporcionat l'agenda inicial.",
        }

    def free(self, rid, d):
        return [
            r
            for r in self.calendar.get((rid, d), [])
            if r["status"] == "FREE" and d not in self.closed
        ]

    def capacity(self, rid, period, block=None):
        lookup(self.resources, rid)
        total = 0
        for d in period:
            for r in self.free(rid, d):
                a, b = span(r["inici"], r["fi"])
                total += b - a
                if block:
                    total -= max(0, min(b, block[1]) - max(a, block[0]))
        return total

    def block(self, ids, start, end, h1, h2):
        period = dates(start, end)
        period_set = set(period)
        a, b = span(h1, h2)
        affected = []
        for k, r in self.appointments.items():
            if (
                r["data"] in period_set
                and (r["data"], minutes(r["inici"]))
                >= (getattr(self, "today", BASE), getattr(self, "current_minute", 0))
                and set(ids).intersection(r["resource_ids"].split(";"))
                and minutes(r["inici"]) < b
                and minutes(r["fi"]) + MARGIN > a
            ):
                affected.append(k)
        return {
            "cites_afectades": affected,
            "minuts_lliures_per_recurs": [
                {
                    "recurs": rid,
                    "abans": self.capacity(rid, period),
                    "despres": self.capacity(rid, period, (a, b)),
                }
                for rid in ids
            ],
            "abast": "Minuts FREE abans d'alliberar reserves. Les cites reals es mantenen.",
        }

    def scan(
        self,
        pid,
        aid,
        when,
        at=None,
        moving=None,
        blocked=None,
        availability=None,
        visit="S",
    ):
        """Check local capacity; skip exactly the reservation being rescheduled."""
        person = lookup(self.people, pid)
        act = lookup(self.activities, aid)
        lookup(self.visits, visit)
        d = day(when)
        duration = int(act["durada_min"])
        errors = []
        if when in self.closed:
            errors.append("Tancament general")
        if self.soa[aid][visit] == "-":
            errors.append("SoA: activitat fora de la visita")
        if aid == "A07" and (
            person["accepta_tau"] != "YES" or person["elegible_tau"] != "YES"
        ):
            errors.append("R06: PET tau no activat")
        if visit == "S" and not (
            day(person["d0_min"]) - timedelta(days=28) <= d < day(person["d0_max"])
        ):
            errors.append("R02: fora de totes les finestres possibles de selecció")
        if when < getattr(self, "today", BASE):
            errors.append("Data anterior a l'inici de la simulació")
        others = [
            r
            for k, r in self.appointments.items()
            if k != moving and r["participant_id"] == pid
        ]
        same = [r for r in others if r["data"] == when]
        if sum(minutes(r["fi"]) - minutes(r["inici"]) for r in same) + duration > int(
            person["max_min_actius_dia"]
        ):
            errors.append("R08: límit diari superat")
        windows = [
            span(r["inici"], r["fi"])
            for r in (
                availability if availability is not None else self.availability[pid]
            )
            if int(r["dia_setmana_iso"]) == d.isoweekday()
        ]
        if not windows:
            errors.append("R09: sense disponibilitat del participant")
        groups = [self.options(g) for g in act["grups_simultanis"].split(";")]
        slots = []
        reasons = set(errors)
        times = [minutes(at)] if at is not None else range(0, 1440, 5)
        for t in times if not errors else []:
            end = t + duration
            if when == getattr(self, "today", None) and t < self.current_minute:
                reasons.add("Hora anterior al rellotge de simulació")
                continue
            reserved = end + MARGIN
            unavailable = getattr(self, "exclusions", {}).get(pid, [])
            if any(
                window["inici"] < when + "T" + clock(end)
                and window["fi"] > when + "T" + clock(t)
                for window in unavailable
            ):
                reasons.add("R09: indisponibilitat puntual del participant")
                continue
            if not any(a <= t and end <= b for a, b in windows):
                reasons.add("R09: fora de la disponibilitat del participant")
                continue
            conflicts = []
            chosen = []
            for options in groups:

                def fits(rid, t=t, reserved=reserved):
                    if (
                        blocked
                        and rid in blocked[0]
                        and t < blocked[2]
                        and reserved > blocked[1]
                    ):
                        return False
                    return any(
                        (
                            r["status"] == "FREE"
                            or (
                                moving
                                and r["status"] == "RESERVED"
                                and r["reference"] == moving
                            )
                        )
                        and minutes(r["inici"]) <= t
                        and reserved <= minutes(r["fi"])
                        for r in self.calendar.get((rid, when), [])
                    )

                rid = next((k for k in options if fits(k)), None)
                if rid:
                    chosen.append(rid)
                else:
                    conflicts.append(
                        "R07: sense franja amb marge a " + " / ".join(options)
                    )
            if aid != "A01" and any(
                r["activity_id"] == "A01" and (r["data"], minutes(r["fi"])) > (when, t)
                for r in others
            ):
                conflicts.append("R01: consentiment pendent")
            if aid == "A01" and any(
                (r["data"], minutes(r["inici"])) < (when, end) for r in others
            ):
                conflicts.append("R01: el consentiment ha de precedir les proves")
            for r in same:
                earlier = minutes(r["fi"]) <= t
                gap = t - minutes(r["fi"]) if earlier else minutes(r["inici"]) - end
                building = self.resources[groups[0][0]]["edifici"]
                other = self.resources[r["resource_ids"].split(";")[0]]["edifici"]
                rest = 15 if (r["activity_id"] if earlier else aid) == "A04" else 0
                if gap < max(rest, 5 if building == other else 15):
                    conflicts.append(
                        "R07/R08: solapament, descans o trasllat insuficient"
                    )
            reasons.update(conflicts)
            if not conflicts:
                slots.append(
                    {
                        "data": when,
                        "inici": clock(t),
                        "fi": clock(end),
                        "reserva_fins": clock(reserved),
                        "recursos": chosen,
                    }
                )
        return {
            "participant": pid,
            "activitat": aid,
            "visita": visit,
            "data": when,
            "durada_min": duration,
            "marge_min": MARGIN,
            "franges": slots,
            "motius": [] if slots else sorted(reasons),
            "abast": LIMIT,
        }

    def alternatives(self, key, start, end, block=None):
        r = lookup(self.appointments, key)
        choices = []
        for d in dates(start, end, 31):
            restrictions = None
            if block and block[1] <= d <= block[2]:
                restrictions = (block[0], *span(block[3], block[4]))
            scan = self.scan(
                r["participant_id"],
                r["activity_id"],
                d,
                moving=key,
                blocked=restrictions,
                visit=r["visit_id"],
            )
            choices.extend(
                s
                for s in scan["franges"]
                if (s["data"], s["inici"]) != (r["data"], r["inici"])
            )
        by_day = {}
        for slot in choices:
            by_day.setdefault(slot["data"], slot)
        return {
            "original": r,
            "opcions_per_dia": list(by_day.values()),
            "inicis_possibles": len(choices),
            "criteri": "Primer inici diferent per dia, en passos de 5 minuts. Les opcions són excloents.",
            "abast": LIMIT,
        }
