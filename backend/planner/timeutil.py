"""Conversió entre dates/hores locals (Europe/Madrid, sense desplaçament) i unitats enteres.

Tots els horaris del repte són locals de paret i múltiples de 5 minuts, de manera
que el motor treballa amb unitats de 5 minuts comptades des d'un origen fix.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

ORIGIN = date(2020, 1, 1)
UNIT_MIN = 5
UNITS_PER_DAY = 24 * 60 // UNIT_MIN


def day_index(d: date) -> int:
    return (d - ORIGIN).days


def day_date(idx: int) -> date:
    return ORIGIN + timedelta(days=idx)


def parse_date(s: str) -> date:
    return date.fromisoformat(s)


def hm_to_units(hm: str) -> int:
    h, m = hm.split(":")
    total = int(h) * 60 + int(m)
    if total % UNIT_MIN:
        raise ValueError(f"L'hora {hm} no és múltiple de {UNIT_MIN} minuts")
    return total // UNIT_MIN


def min_to_units(minutes: int) -> int:
    return -(-minutes // UNIT_MIN)  # arrodoniment cap amunt


def at(d: date | str, hm: str) -> int:
    if isinstance(d, str):
        d = parse_date(d)
    return day_index(d) * UNITS_PER_DAY + hm_to_units(hm)


def from_datetime(dt: datetime) -> int:
    return day_index(dt.date()) * UNITS_PER_DAY + (dt.hour * 60 + dt.minute) // UNIT_MIN


def parse_datetime(s: str) -> int:
    return from_datetime(datetime.fromisoformat(s))


def to_datetime(units: int) -> datetime:
    d, rem = divmod(units, UNITS_PER_DAY)
    return datetime.combine(day_date(d), time()) + timedelta(minutes=rem * UNIT_MIN)


def iso(units: int) -> str:
    return to_datetime(units).strftime("%Y-%m-%dT%H:%M")


def date_str(units: int) -> str:
    return to_datetime(units).strftime("%Y-%m-%d")


def hm(units: int) -> str:
    return to_datetime(units).strftime("%H:%M")


def unit_day(units: int) -> int:
    return units // UNITS_PER_DAY
