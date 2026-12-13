"""Motor de planificació amb OR-Tools CP-SAT.

Planifica l'agenda completa d'un participant (totes les visites del SoA) respectant les
restriccions dures del protocol, i optimitza les preferències flexibles segons l'estratègia.
Els altres participants es tracten com a ocupació fixa dels recursos.
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass, field
from typing import Any

from ortools.sat.python import cp_model

from planner import timeutil as tu
from planner.world import Interval, World, intersect, merge

DAY = tu.UNITS_PER_DAY

STRATEGIES: dict[str, dict[str, Any]] = {
    "equilibrada": {
        "nom": "Equilibrada",
        "descripcio": "Pocs dies presencials, poca espera i D0 proper al preferit.",
        "pes": {"dies": 1000, "espera": 2, "d0": 150, "canvis": 4000, "data": 0},
    },
    "menys_dies": {
        "nom": "Menys dies presencials",
        "descripcio": "Concentra les activitats en el mínim de dies possible.",
        "pes": {"dies": 6000, "espera": 1, "d0": 40, "canvis": 2000, "data": 0},
    },
    "primera_data": {
        "nom": "Primera data possible",
        "descripcio": "Avança tant com es pugui cada activitat i el D0.",
        "pes": {"dies": 50, "espera": 0, "d0": 0, "canvis": 2000, "data": 1},
    },
    "minims_canvis": {
        "nom": "Mínims canvis",
        "descripcio": "Manté totes les cites confirmades possibles i només mou el necessari.",
        "pes": {"dies": 600, "espera": 1, "d0": 100, "canvis": 100000, "data": 0},
    },
}


@dataclass
class Task:
    key: str  # "<visita>:<activitat>"
    visit: str
    activity: str
    dur: int
    groups: list[str]
    building: str
    rest_after: int
    fixed: dict[str, Any] | None = None  # reserva que no es pot moure (realitzada / en el passat)
    previous: dict[str, Any] | None = None  # reserva vigent que es preferiria mantenir
    allowed: dict[str, list[Interval]] = field(default_factory=dict)  # recurs -> inicis permesos [s, e]
    days: list[int] = field(default_factory=list)


@dataclass
class PlanResult:
    participant_id: str
    status: str  # "ok" | "inviable"
    bookings: list[dict[str, Any]] = field(default_factory=list)
    d0: str | None = None
    objective: float | None = None
    solver_status: str = ""
    causes: list[dict[str, Any]] = field(default_factory=list)
    wall_time: float = 0.0


class PlanningInput:
    """Prepara les tasques i els dominis d'un participant sobre un `World`."""

    def __init__(self, world: World, participant_id: str, *, keep: list[dict[str, Any]], previous: list[dict[str, Any]], earliest: int):
        self.world = world
        self.p = world.participants[participant_id]
        self.pid = participant_id
        self.earliest = earliest
        self.d0_min = tu.day_index(tu.parse_date(self.p["d0_min"]))
        self.d0_max = tu.day_index(tu.parse_date(self.p["d0_max"]))
        self.d0_pref = tu.day_index(tu.parse_date(self.p["d0_preferit"]))
        self.cap = tu.min_to_units(int(self.p["max_min_actius_dia"]))
        self.visits = world.visits
        self.visit_by_id = {v["id"]: v for v in self.visits}
        acts = world.activities
        keep_by_key = {f"{b['visit_id']}:{b['activity_id']}": b for b in keep}
        prev_by_key = {f"{b['visit_id']}:{b['activity_id']}": b for b in previous}
        rest = world.config.get("descans_posterior_min", {})
        self.tasks: list[Task] = []
        for visit_id, act_id in world.required_tasks(self.p):
            a = acts[act_id]
            key = f"{visit_id}:{act_id}"
            self.tasks.append(
                Task(
                    key=key,
                    visit=visit_id,
                    activity=act_id,
                    dur=tu.min_to_units(a["durada_min"]),
                    groups=a["grups"],
                    building=a["edifici"],
                    rest_after=tu.min_to_units(rest.get(act_id, 0)),
                    fixed=keep_by_key.get(key),
                    previous=prev_by_key.get(key),
                )
            )
        self.by_key = {t.key: t for t in self.tasks}
        # Si l'administració basal ja és fixa, el D0 queda determinat.
        anchor = self._anchor_task()
        if anchor and anchor.fixed:
            d = tu.unit_day(tu.parse_datetime(anchor.fixed["inici"]))
            self.d0_min = self.d0_max = d

    def _anchor_task(self) -> Task | None:
        for c in self.world.config.get("restriccions", []):
            if c["tipus"] == "dia_exacte_ancora":
                for v in c["visites"]:
                    t = self.by_key.get(f"{v}:{c['activitat']}")
                    if t:
                        return t
        return None

    def visit_day_range(self, visit_id: str) -> tuple[int, int]:
        v = self.visit_by_id[visit_id]
        return self.d0_min + v["dia_min"], self.d0_max + v["dia_max"]

    def compute_domains(self, free: dict[str, dict[int, list[Interval]]]) -> None:
        buf = self.world.buffer_units
        earliest_day = tu.unit_day(self.earliest)
        for t in self.tasks:
            if t.fixed:
                continue
            lo, hi = self.visit_day_range(t.visit)
            lo = max(lo, earliest_day)
            per_res: dict[str, list[Interval]] = {}
            days: set[int] = set()
            for d in range(lo, hi + 1):
                pw = self.world.participant_windows(self.p, d)
                if not pw:
                    continue
                # inici vàlid segons el participant: [a, b - dur]
                p_starts = [(a, b - t.dur + 1) for a, b in pw if b - t.dur >= a]
                p_starts = [(max(s, self.earliest), e) for s, e in p_starts if e > self.earliest]
                if not p_starts:
                    continue
                group_ok = True
                day_res: dict[str, list[Interval]] = {}
                for g in t.groups:
                    any_res = False
                    for r in self.world.resources_in_group(g):
                        fr = free.get(r, {}).get(d, [])
                        r_starts = [(s, e - t.dur - buf + 1) for s, e in fr if e - t.dur - buf >= s]
                        ok = intersect(p_starts, r_starts)
                        if ok:
                            day_res[r] = ok
                            any_res = True
                    if not any_res:
                        group_ok = False
                        break
                if not group_ok:
                    continue
                days.add(d)
                for r, iv in day_res.items():
                    per_res.setdefault(r, []).extend(iv)
            t.days = sorted(days)
            t.allowed = {r: merge(iv) for r, iv in per_res.items()}


def _domain(intervals: list[Interval]) -> cp_model.Domain:
    # Els intervals interns són [s, e) d'inicis; Domain usa extrems inclusius.
    return cp_model.Domain.FromIntervals([[s, e - 1] for s, e in intervals if e - 1 >= s])


def _task_start_intervals(t: Task, world: World) -> list[Interval]:
    """Inicis on hi ha almenys un recurs de cada grup disponible."""
    result: list[Interval] | None = None
    for g in t.groups:
        g_iv = merge([iv for r in world.resources_in_group(g) for iv in t.allowed.get(r, [])])
        result = g_iv if result is None else intersect(result, g_iv)
    return result or []


class ModelBuilder:
    """Construeix el model CP-SAT. Cada família de restriccions pot anar condicionada a un literal
    d'hipòtesi, per poder explicar inviabilitats."""

    def __init__(self, inp: PlanningInput, strategy: str, *, assumptions: bool = False):
        self.inp = inp
        self.world = inp.world
        self.m = cp_model.CpModel()
        self.strategy = strategy
        self.use_assumptions = assumptions
        self.families: dict[str, cp_model.IntVar] = {}
        self.start: dict[str, Any] = {}
        self.end: dict[str, Any] = {}
        self.day: dict[str, Any] = {}
        self.x: dict[str, dict[int, Any]] = {}
        self.pres: dict[str, dict[str, Any]] = {}
        self.fixed_res: dict[str, list[str]] = {}
        self.changed: dict[str, Any] = {}

    def lit(self, family: str):
        if not self.use_assumptions:
            return []
        if family not in self.families:
            self.families[family] = self.m.NewBoolVar(family)
        return [self.families[family]]

    def build(self) -> bool:
        m, inp, world = self.m, self.inp, self.world
        self.d0 = m.NewIntVar(inp.d0_min, inp.d0_max, "d0")
        res_intervals: dict[str, list[Any]] = {}

        for t in inp.tasks:
            if t.fixed:
                s0 = tu.parse_datetime(t.fixed["inici"])
                self.start[t.key] = m.NewConstant(s0)
                self.end[t.key] = m.NewConstant(s0 + t.dur)
                self.day[t.key] = m.NewConstant(tu.unit_day(s0))
                self.fixed_res[t.key] = list(t.fixed["recursos"])
                for r in t.fixed["recursos"]:
                    if self.use_assumptions:
                        q = self.lit("R07:capacitat_recursos")[0]
                        res_intervals.setdefault(r, []).append(m.NewOptionalFixedSizeIntervalVar(s0, t.dur + world.buffer_units, q, f"fx_{t.key}_{r}"))
                    else:
                        res_intervals.setdefault(r, []).append(m.NewFixedSizeIntervalVar(s0, t.dur + world.buffer_units, f"fx_{t.key}_{r}"))
                continue
            starts = _task_start_intervals(t, world)
            if not starts or not t.days:
                return False
            s = m.NewIntVarFromDomain(_domain(starts), f"s_{t.key}")
            self.start[t.key] = s
            self.end[t.key] = s + t.dur
            # Dia de l'activitat
            xs = {}
            for d in t.days:
                xs[d] = m.NewBoolVar(f"x_{t.key}_{d}")
                m.Add(s >= d * DAY).OnlyEnforceIf(xs[d])
                m.Add(s < (d + 1) * DAY).OnlyEnforceIf(xs[d])
            m.AddExactlyOne(xs.values())
            self.x[t.key] = xs
            dv = m.NewIntVar(min(t.days), max(t.days), f"d_{t.key}")
            m.Add(dv == sum(d * v for d, v in xs.items()))
            self.day[t.key] = dv
            # Recursos alternatius per grup
            self.pres[t.key] = {}
            for g in t.groups:
                lits = []
                for r in world.resources_in_group(g):
                    iv = t.allowed.get(r)
                    if not iv:
                        continue
                    p = m.NewBoolVar(f"p_{t.key}_{r}")
                    m.AddLinearExpressionInDomain(s, _domain(iv)).OnlyEnforceIf(p)
                    presence = p
                    if self.use_assumptions:
                        # En mode diagnòstic, la capacitat dels recursos també es pot relaxar
                        cap_lit = self.lit("R07:capacitat_recursos")[0]
                        presence = m.NewBoolVar(f"q_{t.key}_{r}")
                        m.AddBoolAnd([p, cap_lit]).OnlyEnforceIf(presence)
                        m.AddBoolOr([p.Not(), cap_lit.Not(), presence])
                    res_intervals.setdefault(r, []).append(
                        m.NewOptionalFixedSizeIntervalVar(s, t.dur + world.buffer_units, presence, f"i_{t.key}_{r}")
                    )
                    self.pres[t.key][r] = p
                    lits.append(p)
                if not lits:
                    return False
                m.AddExactlyOne(lits)

        # R07: capacitat 1 per recurs (incloent el marge posterior)
        for r, ivs in res_intervals.items():
            if len(ivs) > 1:
                m.AddNoOverlap(ivs)

        self._visit_windows()
        self._participant_sequencing()
        self._protocol_constraints()
        self._daily_capacity()
        self._objective()
        return True

    # --- Restriccions -------------------------------------------------------------
    def _visit_windows(self):
        m, inp = self.m, self.inp
        for t in inp.tasks:
            v = inp.visit_by_id[t.visit]
            m.Add(self.day[t.key] >= self.d0 + v["dia_min"]).OnlyEnforceIf(self.lit("R02:finestra"))
            m.Add(self.day[t.key] <= self.d0 + v["dia_max"]).OnlyEnforceIf(self.lit("R02:finestra"))

    def gap(self, a: Task, b: Task) -> int:
        return max(a.rest_after, self.world.transfer_units(a.building, b.building))

    def _participant_sequencing(self):
        """R07/R08: el participant no pot estar en dues activitats alhora; descans i trasllat entre activitats."""
        m, inp = self.m, self.inp
        by_visit: dict[str, list[Task]] = {}
        for t in inp.tasks:
            by_visit.setdefault(t.visit, []).append(t)
        for tasks in by_visit.values():
            for a, b in itertools.combinations(tasks, 2):
                if a.fixed and b.fixed:
                    continue
                o = m.NewBoolVar(f"o_{a.key}_{b.key}")
                m.Add(self.start[b.key] >= self.end[a.key] + self.gap(a, b)).OnlyEnforceIf([o] + self.lit("R08:descans_trasllat"))
                m.Add(self.start[a.key] >= self.end[b.key] + self.gap(b, a)).OnlyEnforceIf([o.Not()] + self.lit("R08:descans_trasllat"))
        # R12: les visites són seqüencials
        if any(c["tipus"] == "visites_sequencials" for c in self.world.config.get("restriccions", [])):
            visit_ids = [v["id"] for v in inp.visits if v["id"] in by_visit]
            max_transfer = self.world.transfer_units("A", "B")
            for v1, v2 in zip(visit_ids, visit_ids[1:]):
                for a in by_visit[v1]:
                    for b in by_visit[v2]:
                        if a.fixed and b.fixed:
                            continue
                        m.Add(self.start[b.key] >= self.end[a.key] + max(a.rest_after, max_transfer)).OnlyEnforceIf(self.lit("R12:ordre_visites"))

    def _protocol_constraints(self):
        m, inp, world = self.m, self.inp, self.world
        hour_report = tu.hm_to_units(world.config["parametres"].get("hora_informe", "08:00"))
        reports = world.config.get("informes", {})
        delays = inp.p.get("retards_informe", {})

        def visits_of(c):
            vs = c.get("visites", "*")
            return [v["id"] for v in inp.visits] if vs == "*" else vs

        for c in world.config.get("restriccions", []):
            tipus, regla = c["tipus"], c["regla"]
            for v in visits_of(c) if tipus != "visites_sequencials" else []:
                if tipus == "precedencia":
                    a, b = inp.by_key.get(f"{v}:{c['abans']}"), inp.by_key.get(f"{v}:{c['despres']}")
                    if a and b:
                        m.Add(self.start[b.key] >= self.end[a.key] + self.gap(a, b)).OnlyEnforceIf(self.lit(f"{regla}:{c['abans']}<{c['despres']}"))
                elif tipus in ("primera_de_visita", "ultima_de_visita"):
                    x = inp.by_key.get(f"{v}:{c['activitat']}")
                    if not x:
                        continue
                    for t in inp.tasks:
                        if t.visit != v or t is x:
                            continue
                        if tipus == "primera_de_visita":
                            m.Add(self.start[t.key] >= self.end[x.key] + self.gap(x, t)).OnlyEnforceIf(self.lit(f"{regla}:{c['activitat']}_primera"))
                        else:
                            m.Add(self.start[x.key] >= self.end[t.key] + self.gap(t, x)).OnlyEnforceIf(self.lit(f"{regla}:{c['activitat']}_ultima"))
                elif tipus == "despres_informe":
                    x = inp.by_key.get(f"{v}:{c['activitat']}")
                    if not x:
                        continue
                    for req in c["requereix"]:
                        r = inp.by_key.get(f"{v}:{req}")
                        if not r or req not in reports:
                            continue
                        extra = int(delays.get(f"{v}:{req}", 0))
                        days = int(reports[req]["dies"]) + extra
                        m.Add(self.start[x.key] >= (self.day[r.key] + days) * DAY + hour_report).OnlyEnforceIf(self.lit(f"{regla}:informe_{req}"))
                        m.Add(self.start[x.key] >= self.end[r.key]).OnlyEnforceIf(self.lit(f"{regla}:informe_{req}"))
                elif tipus == "dia_exacte_ancora":
                    x = inp.by_key.get(f"{v}:{c['activitat']}")
                    if x:
                        m.Add(self.day[x.key] == self.d0).OnlyEnforceIf(self.lit(f"{regla}:{c['activitat']}_D0"))
                elif tipus == "dies_diferents":
                    ts = [inp.by_key.get(f"{v}:{a}") for a in c["activitats"]]
                    ts = [t for t in ts if t]
                    for a, b in itertools.combinations(ts, 2):
                        m.Add(self.day[a.key] != self.day[b.key]).OnlyEnforceIf(self.lit(f"{regla}:dies_diferents"))

    def _daily_capacity(self):
        """R08: màxim de minuts actius per dia del participant."""
        m, inp = self.m, self.inp
        per_day: dict[int, list[Any]] = {}
        fixed_load: dict[int, int] = {}
        for t in inp.tasks:
            if t.fixed:
                d = tu.unit_day(tu.parse_datetime(t.fixed["inici"]))
                fixed_load[d] = fixed_load.get(d, 0) + t.dur
                continue
            for d, x in self.x[t.key].items():
                per_day.setdefault(d, []).append(t.dur * x)
        self.present: dict[int, Any] = {}
        for d, terms in per_day.items():
            m.Add(sum(terms) + fixed_load.get(d, 0) <= inp.cap).OnlyEnforceIf(self.lit("R08:maxim_diari"))
            y = m.NewBoolVar(f"y_{d}")
            for t in inp.tasks:
                if not t.fixed and d in self.x[t.key]:
                    m.AddImplication(self.x[t.key][d], y)
            self.present[d] = y

    def _objective(self):
        m, inp = self.m, self.inp
        w = STRATEGIES[self.strategy]["pes"]
        terms = []
        # Dies presencials
        terms.append(w["dies"] * sum(self.present.values()))
        # Espera: amplitud de cada visita (temps entre la primera i l'última activitat)
        if w["espera"]:
            by_visit: dict[str, list[Task]] = {}
            for t in inp.tasks:
                by_visit.setdefault(t.visit, []).append(t)
            for v, ts in by_visit.items():
                if all(t.fixed for t in ts):
                    continue
                lo = m.NewIntVar(0, 10**8, f"vs_{v}")
                hi = m.NewIntVar(0, 10**8, f"ve_{v}")
                m.AddMinEquality(lo, [self.start[t.key] for t in ts])
                m.AddMaxEquality(hi, [self.end[t.key] for t in ts])
                span = m.NewIntVar(0, 10**8, f"span_{v}")
                m.Add(span == hi - lo)
                # Penalitza minuts d'espera; les nits ja queden cobertes pel terme de dies.
                terms.append(w["espera"] * span)
        # Desviació del D0 preferit
        if w["d0"]:
            dev = m.NewIntVar(0, 400, "d0_dev")
            m.AddAbsEquality(dev, self.d0 - inp.d0_pref)
            terms.append(w["d0"] * dev)
        # Primera data possible
        if w["data"]:
            terms.append(w["data"] * sum(self.start[t.key] - inp.earliest for t in inp.tasks if not t.fixed))
            terms.append(2000 * (self.d0 - inp.d0_min))
        # Canvis respecte a les cites vigents
        if w["canvis"]:
            for t in inp.tasks:
                if t.fixed or not t.previous:
                    continue
                ch = m.NewBoolVar(f"ch_{t.key}")
                s0 = tu.parse_datetime(t.previous["inici"])
                m.Add(self.start[t.key] == s0).OnlyEnforceIf(ch.Not())
                for r in t.previous["recursos"]:
                    p = self.pres[t.key].get(r)
                    if p is not None:
                        m.AddImplication(ch.Not(), p)
                    else:
                        m.Add(ch == 1)
                self.changed[t.key] = ch
                terms.append(w["canvis"] * ch)
        m.Minimize(sum(terms))

    # --- Resultat -----------------------------------------------------------------
    def extract(self, solver: cp_model.CpSolver) -> tuple[list[dict[str, Any]], int]:
        out = []
        for t in self.inp.tasks:
            s = solver.Value(self.start[t.key])
            if t.fixed:
                res = self.fixed_res[t.key]
            else:
                res = [r for r, p in self.pres[t.key].items() if solver.Value(p)]
            out.append(
                {
                    "participant_id": self.inp.pid,
                    "visit_id": t.visit,
                    "activity_id": t.activity,
                    "inici": tu.iso(s),
                    "fi": tu.iso(s + t.dur),
                    "recursos": sorted(res, key=lambda r: t.groups.index(self.world.resources[r]["grup"])),
                    "fixa": bool(t.fixed),
                    "previa_id": (t.fixed or t.previous or {}).get("id"),
                }
            )
        return out, solver.Value(self.d0)


def solve_participant(
    world: World,
    participant_id: str,
    *,
    strategy: str = "equilibrada",
    keep: list[dict[str, Any]] | None = None,
    previous: list[dict[str, Any]] | None = None,
    earliest: int | None = None,
    time_limit: float = 4.0,
) -> PlanResult:
    """Planifica un participant. `keep` són reserves que no es poden moure; `previous` les vigents."""
    world = world.for_participant(participant_id)
    keep = keep or []
    previous = previous or []
    earliest = world.now if earliest is None else earliest
    own_ids = {b["id"] for b in previous} | {b["id"] for b in keep}
    free = world.free_map(exclude_participants={participant_id}, exclude_booking_ids=own_ids)
    # Les reserves fixes del mateix participant ocupen recurs.
    inp = PlanningInput(world, participant_id, keep=keep, previous=previous, earliest=earliest)
    inp.compute_domains(free)

    from planner.diagnose import diagnose  # import tardà per evitar cicles

    builder = ModelBuilder(inp, strategy)
    if not builder.build():
        return PlanResult(participant_id, "inviable", causes=diagnose(inp, free), solver_status="DOMINI_BUIT")
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    # Les estratègies es calculen en paral·lel. Limita la feina de presolució
    # sobre els dominis discontinus per deixar més temps a la cerca d'una agenda.
    solver.parameters.num_workers = 2
    solver.parameters.cp_model_probing_level = 0
    status = solver.Solve(builder.m)
    wall_time = solver.WallTime()
    if status == cp_model.UNKNOWN:
        # Si l'optimització esgota el temps, prioritza trobar una agenda vàlida.
        solver.parameters.num_workers = 1
        solver.parameters.linearization_level = 0
        solver.parameters.stop_after_first_solution = True
        status = solver.Solve(builder.m)
        wall_time += solver.WallTime()
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        bookings, d0 = builder.extract(solver)
        return PlanResult(
            participant_id,
            "ok",
            bookings=bookings,
            d0=tu.day_date(d0).isoformat(),
            objective=solver.ObjectiveValue(),
            solver_status=solver.StatusName(status),
            wall_time=wall_time,
        )
    return PlanResult(
        participant_id,
        "inviable",
        causes=diagnose(inp, free),
        solver_status=solver.StatusName(status),
        wall_time=wall_time,
    )
