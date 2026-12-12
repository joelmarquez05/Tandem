"""Estat del món que necessita el motor: protocol, participants, recursos, calendaris i reserves.

`World` és una còpia en memòria que es pot modificar lliurement per simular incidències
sense tocar la base de dades fins que coordinació valida una proposta.
"""

from __future__ import annotations

import copy
import dataclasses
from dataclasses import dataclass, field
from typing import Any

from planner import timeutil as tu

ACTIVE_BOOKING_STATES = {"confirmada", "proposada", "realitzada", "en_curs"}

Interval = tuple[int, int]  # [inici, fi) en unitats absolutes


def merge(intervals: list[Interval]) -> list[Interval]:
    out: list[Interval] = []
    for s, e in sorted(intervals):
        if out and s <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], e))
        else:
            out.append((s, e))
    return out


def subtract(intervals: list[Interval], cut: Interval) -> list[Interval]:
    a, b = cut
    out: list[Interval] = []
    for s, e in intervals:
        if e <= a or s >= b:
            out.append((s, e))
            continue
        if s < a:
            out.append((s, a))
        if e > b:
            out.append((b, e))
    return out


def intersect(xs: list[Interval], ys: list[Interval]) -> list[Interval]:
    out: list[Interval] = []
    i = j = 0
    xs, ys = sorted(xs), sorted(ys)
    while i < len(xs) and j < len(ys):
        s = max(xs[i][0], ys[j][0])
        e = min(xs[i][1], ys[j][1])
        if s < e:
            out.append((s, e))
        if xs[i][1] < ys[j][1]:
            i += 1
        else:
            j += 1
    return out


@dataclass
class World:
    protocol: dict[str, Any]
    participants: dict[str, dict[str, Any]]
    resources: dict[str, dict[str, Any]]
    base_free: dict[str, dict[int, list[Interval]]]
    closures: set[int]
    blocks: list[dict[str, Any]] = field(default_factory=list)
    bookings: list[dict[str, Any]] = field(default_factory=list)
    now: int = 0
    protocols: dict[str, dict[str, Any]] = field(default_factory=dict)  # study_id -> protocol

    def for_study(self, study_id: str) -> "World":
        """Vista del món amb el protocol d'un altre estudi; comparteix reserves i recursos."""
        proto = self.protocols.get(study_id)
        if proto is None or proto is self.protocol:
            return self
        return dataclasses.replace(self, protocol=proto)

    def for_participant(self, participant_id: str) -> "World":
        return self.for_study(self.participants[participant_id]["study_id"])

    # --- Protocol -----------------------------------------------------------------
    @property
    def config(self) -> dict[str, Any]:
        return self.protocol["config"]

    @property
    def visits(self) -> list[dict[str, Any]]:
        return sorted(self.protocol["visites"], key=lambda v: v["ordre"])

    @property
    def activities(self) -> dict[str, dict[str, Any]]:
        return {a["id"]: a for a in self.protocol["activitats"]}

    @property
    def buffer_units(self) -> int:
        return tu.min_to_units(self.config["parametres"].get("marge_recurs_min", 0))

    def transfer_units(self, building_a: str, building_b: str) -> int:
        t = self.config["parametres"].get("trasllat_min", {})
        minutes = t.get("mateix_edifici", 0) if building_a == building_b else t.get("diferent_edifici", 0)
        return tu.min_to_units(minutes)

    def resources_in_group(self, group: str) -> list[str]:
        return sorted(r for r, res in self.resources.items() if res["grup"] == group)

    def is_activated(self, participant: dict[str, Any], activity_id: str, visit_id: str) -> bool:
        mark = self.protocol["soa"].get(activity_id, {}).get(visit_id, "-")
        if mark == "X":
            return True
        if mark == "O":
            cond = self.config.get("activacio_condicional", {}).get(activity_id)
            if not cond:
                return False
            return all(bool(participant.get(flag)) for flag in cond["requereix"])
        return False

    def required_tasks(self, participant: dict[str, Any]) -> list[tuple[str, str]]:
        tasks = []
        for v in self.visits:
            for a in self.protocol["activitats"]:
                if self.is_activated(participant, a["id"], v["id"]):
                    tasks.append((v["id"], a["id"]))
        return tasks

    # --- Disponibilitat -----------------------------------------------------------
    def participant_windows(self, participant: dict[str, Any], day: int) -> list[Interval]:
        if day in self.closures:
            return []
        weekday = tu.day_date(day).isoweekday()
        base = day * tu.UNITS_PER_DAY
        wins = merge(
            [
                (base + tu.hm_to_units(a["inici"]), base + tu.hm_to_units(a["fi"]))
                for a in participant.get("disponibilitat", [])
                if a["dia_setmana"] == weekday
            ]
        )
        # Franges concretes en què el participant ha dit que no pot venir
        for x in participant.get("franges_no_disponibles", []):
            s, e = tu.parse_datetime(x["inici"]), tu.parse_datetime(x["fi"])
            if s < base + tu.UNITS_PER_DAY and e > base:
                wins = subtract(wins, (s, e))
        return wins

    def free_map(self, exclude_participants: set[str] | frozenset[str] = frozenset(), exclude_booking_ids: set[str] | frozenset[str] = frozenset()) -> dict[str, dict[int, list[Interval]]]:
        """Franges lliures per recurs i dia, descomptant blocatges i reserves actives d'altres participants."""
        free = {r: {d: list(iv) for d, iv in days.items() if d not in self.closures} for r, days in self.base_free.items()}
        for blk in self.blocks:
            rid = blk["resource_id"]
            if rid not in free:
                continue
            s, e = tu.parse_datetime(blk["inici"]), tu.parse_datetime(blk["fi"])
            for d in range(tu.unit_day(s), tu.unit_day(e - 1) + 1):
                if d in free[rid]:
                    free[rid][d] = subtract(free[rid][d], (s, e))
        buf = self.buffer_units
        for b in self.bookings:
            if b["estat"] not in ACTIVE_BOOKING_STATES:
                continue
            if b["participant_id"] in exclude_participants or b["id"] in exclude_booking_ids:
                continue
            s, e = tu.parse_datetime(b["inici"]), tu.parse_datetime(b["fi"]) + buf
            d = tu.unit_day(s)
            for rid in b["recursos"]:
                if rid in free and d in free[rid]:
                    free[rid][d] = subtract(free[rid][d], (s, e))
        return free

    def copy(self) -> "World":
        return World(
            protocol=self.protocol,
            participants=copy.deepcopy(self.participants),
            resources=copy.deepcopy(self.resources),
            base_free=self.base_free,
            closures=set(self.closures),
            blocks=copy.deepcopy(self.blocks),
            bookings=copy.deepcopy(self.bookings),
            now=self.now,
            protocols=self.protocols,
        )


def build_base_free(calendar_docs: list[dict[str, Any]]) -> dict[str, dict[int, list[Interval]]]:
    """FREE i RESERVED són temps utilitzable del recurs; les reserves es descompten a part."""
    out: dict[str, dict[int, list[Interval]]] = {}
    for doc in calendar_docs:
        per_day: dict[int, list[Interval]] = {}
        for f in doc["franges"]:
            if f["estat"] not in ("FREE", "RESERVED"):
                continue
            s, e = tu.at(f["data"], f["inici"]), tu.at(f["data"], f["fi"])
            per_day.setdefault(tu.unit_day(s), []).append((s, e))
        out[doc["id"]] = {d: merge(iv) for d, iv in per_day.items()}
    return out
