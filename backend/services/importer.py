"""Importa un estudi (CSV del protocol i dades operatives) a la base de dades.

El protocol entra com a dades: visites, activitats, SoA i regles textuals vénen dels
CSV, i la traducció estructurada de les regles ve de `protocols/<study_id>.rules.json`.
Incorporar un estudi nou consisteix a aportar aquests fitxers, sense tocar el codi.
"""

from __future__ import annotations

import csv
import json
from datetime import datetime
from pathlib import Path
from typing import Any

from config import ACTIVE_STUDY, DEFAULT_STUDY, STUDIES, DATA_DIR, PROTOCOLS_DIR
from database import db

# Col·leccions que canvien amb l'ús de l'aplicació. Es desen a les instantànies.
DYNAMIC_COLLECTIONS = [
    "bookings",
    "participants",
    "resources",
    "resource_blocks",
    "incidents",
    "proposals",
    "audit",
    "notifications",
    "requests",
    "visit_records",
    "clinical_records",
]


def _read(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return [{k.strip(): (v or "").strip() for k, v in row.items()} for row in csv.DictReader(f)]


def _yes(v: str) -> bool:
    return v.strip().upper() in {"YES", "SI", "SÍ", "TRUE", "1"}


def _split(v: str) -> list[str]:
    return [p.strip() for p in v.split(";") if p.strip()]


SECTION_BY_SERVICE = {
    "Neurologia": "Neurologia",
    "Infermeria": "Infermeria",
    "Neuropsicologia": "Neuropsicologia",
    "Imatge": "Imatge",
}


def build_protocol(data_dir: Path, rules: dict[str, Any], resources: list[dict[str, Any]]) -> dict[str, Any]:
    allowed_visits = set(rules["visites_incloses"]) if rules.get("visites_incloses") else None
    raw_visits = [
        r for r in _read(data_dir / "visites.csv") if allowed_visits is None or r["visit_id"] in allowed_visits
    ]
    visits = [
        {
            "id": r["visit_id"],
            "nom": r["nom"],
            "dia_min": int(r["dia_min"]),
            "dia_max": int(r["dia_max"]),
            "ancora": r["ancora"],
            "ordre": i,
        }
        for i, r in enumerate(raw_visits)
    ]
    visit_ids = {v["id"] for v in visits}
    if allowed_visits is not None:
        filtered_rules = []
        for rule in rules.get("restriccions", []):
            rv = rule.get("visites")
            if isinstance(rv, list):
                kept = [vid for vid in rv if vid in visit_ids]
                if not kept:
                    continue
                filtered_rules.append({**rule, "visites": kept})
            else:
                filtered_rules.append(rule)
        rules = {**rules, "restriccions": filtered_rules}
    building_by_group: dict[str, str] = {}
    for res in resources:
        building_by_group.setdefault(res["grup"], res["edifici"])

    informes = rules.get("informes", {})
    descans = rules.get("descans_posterior_min", {})
    condicionals = rules.get("activacio_condicional", {})
    activities = []
    for r in _read(data_dir / "activitats.csv"):
        groups = _split(r["grups_simultanis"])
        buildings = sorted({building_by_group.get(g, "?") for g in groups})
        activities.append(
            {
                "id": r["activity_id"],
                "nom": r["nom"],
                "durada_min": int(r["durada_min"]),
                "grups": groups,
                "servei": r["servei"],
                "nota": r["nota"],
                "edifici": buildings[0] if len(buildings) == 1 else "/".join(buildings),
                "informe": informes.get(r["activity_id"]),
                "descans_min": descans.get(r["activity_id"], 0),
                "condicional": condicionals.get(r["activity_id"]),
            }
        )

    soa_rows = _read(data_dir / "schedule_of_activities.csv")
    soa = {row["activity_id"]: {v["id"]: row.get(v["id"], "-") or "-" for v in visits} for row in soa_rows}
    rule_texts = [
        {"id": r["rule_id"], "tipus": "dura" if r["type"].upper() == "HARD" else "flexible", "descripcio": r["descripcio"]}
        for r in _read(data_dir / "regles.csv")
    ]
    study_id = rules["study_id"]
    version = rules["version"]
    return {
        "id": f"{study_id}@{version}",
        "study_id": study_id,
        "versio": version,
        "nom": rules.get("nom", study_id),
        "descripcio": rules.get("descripcio", ""),
        "visites": visits,
        "activitats": activities,
        "soa": soa,
        "regles": rule_texts,
        "config": rules,
        "importat_at": datetime.now().strftime("%Y-%m-%dT%H:%M"),
    }


def import_study(data_dir: Path = DATA_DIR, rules_path: Path | None = None, *, reset: bool = True) -> dict[str, Any]:
    entry = STUDIES[ACTIVE_STUDY.get()]
    if "data_dir" in entry:
        data_dir = DATA_DIR / entry["data_dir"]
    if not data_dir.exists():
        raise FileNotFoundError(
            f"No es troba la carpeta de dades {data_dir}. Defineix TRIALFLOW_DATA_DIR o copia les dades del repte."
        )
    if reset:
        for name in DYNAMIC_COLLECTIONS + ["protocols", "studies", "calendar", "closures", "incident_catalog"]:
            db.clear(name)

    resources = []
    activities_raw = _read(data_dir / "activitats.csv")
    service_by_group: dict[str, str] = {}
    for a in activities_raw:
        for g in _split(a["grups_simultanis"]):
            service_by_group.setdefault(g, a["servei"])

    for r in _read(data_dir / "recursos.csv"):
        group = r["group_id"]
        section = SECTION_BY_SERVICE.get(service_by_group.get(group, ""), "Coordinació")
        resources.append(
            {
                "id": r["resource_id"],
                "grup": group,
                "nom": r["nom"],
                "edifici": r["edifici"],
                "capacitat": int(r["capacitat"] or 1),
                "dies_setmana": [int(x) for x in _split(r["dies_setmana_iso"])],
                "inici_habitual": r["inici_habitual"],
                "fi_habitual": r["fi_habitual"],
                "seccio": section,
                # Dada de prova per a l'escenari E08: fins quan el responsable ha confirmat
                # la disponibilitat. El calendari del repte cobreix tot el 2027.
                "disponibilitat_confirmada_fins": "2027-03-31",
                "disponibilitat_confirmada_at": "2027-01-15T10:00",
            }
        )
    # NPS02 encara no ha confirmat el mes de febrer (escenari E08).
    for res in resources:
        if res["id"] == "NPS02":
            res["disponibilitat_confirmada_fins"] = "2027-01-31"
            res["disponibilitat_confirmada_at"] = "2026-12-20T09:30"

    rules_path = rules_path or PROTOCOLS_DIR / (entry["protocol"] + ".rules.json")
    rules = json.loads(rules_path.read_text(encoding="utf-8"))
    if entry["id"] != DEFAULT_STUDY:
        rules.update(study_id=entry["id"], nom=entry["nom"])
        if entry.get("versio"):
            rules["version"] = entry["versio"]
        if entry.get("descripcio"):
            rules["descripcio"] = entry["descripcio"]
        elif "cohort" in entry:
            rules["descripcio"] = f"Cohort sintètica de demostració basada en {entry['protocol']}. Agenda independent."
        if entry.get("inici_simulacio"):
            rules["inici_simulacio"] = entry["inici_simulacio"]
        if entry.get("visites"):
            rules["visites_incloses"] = list(entry["visites"])
        if entry.get("marge_recurs_min") is not None:
            rules.setdefault("parametres", {})["marge_recurs_min"] = int(entry["marge_recurs_min"])
        if entry.get("trasllat_diferent_edifici_min") is not None:
            rules.setdefault("parametres", {}).setdefault("trasllat_min", {})["diferent_edifici"] = int(
                entry["trasllat_diferent_edifici_min"]
            )
    protocol = build_protocol(data_dir, rules, resources)
    study_id = protocol["study_id"]
    visit_ids = {v["id"] for v in protocol["visites"]}

    db.put("protocols", protocol["id"], protocol)
    db.put(
        "studies",
        study_id,
        {
            "id": study_id,
            "nom": protocol["nom"],
            "descripcio": protocol["descripcio"],
            "protocol_actiu": protocol["id"],
            "versions": [protocol["id"]],
            "estat": "actiu",
        },
    )
    db.put_many("resources", [(r["id"], r) for r in resources])

    calendar: dict[str, list[dict[str, str]]] = {}
    for row in _read(data_dir / "calendaris_2027.csv"):
        calendar.setdefault(row["resource_id"], []).append(
            {"data": row["data"], "inici": row["inici"], "fi": row["fi"], "estat": row["status"], "referencia": row["reference"]}
        )
    db.put_many("calendar", [(rid, {"id": rid, "franges": rows}) for rid, rows in calendar.items()])

    db.put_many("closures", [(r["data"], {"id": r["data"], "data": r["data"], "motiu": r["motiu"]}) for r in _read(data_dir / "tancaments.csv")])

    availability: dict[str, list[dict[str, Any]]] = {}
    for r in _read(data_dir / "disponibilitat_participants.csv"):
        availability.setdefault(r["participant_id"], []).append(
            {"dia_setmana": int(r["dia_setmana_iso"]), "inici": r["inici"], "fi": r["fi"]}
        )
    participants = []
    for r in _read(data_dir / "participants.csv"):
        pid = r["participant_id"]
        if "cohort" in entry and pid not in entry["cohort"]:
            continue
        participants.append(
            {
                "id": pid,
                "study_id": study_id,
                "d0_preferit": r["d0_preferit"],
                "d0_min": r["d0_min"],
                "d0_max": r["d0_max"],
                "accepta_tau": _yes(r["accepta_tau"]),
                "elegible_tau": _yes(r["elegible_tau"]),
                "max_min_actius_dia": int(r["max_min_actius_dia"]),
                "estat_dataset": r["estat"],
                "acompanyant_nps": _yes(r["acompanyant_nps"]),
                "preferencia": r["preferencia"],
                "disponibilitat": sorted(availability.get(pid, []), key=lambda a: a["dia_setmana"]),
                "retards_informe": {},
                "historial_tau": [],
            }
        )
    db.put_many("participants", [(p["id"], p) for p in participants])

    cohort = {p["id"] for p in participants}
    bookings = []
    if entry.get("cites_inicials", True):
        for r in _read(data_dir / "cites_inicials.csv"):
            if r["participant_id"] not in cohort or r["visit_id"] not in visit_ids:
                continue
            bookings.append(
                {
                    "id": r["appointment_id"],
                    "participant_id": r["participant_id"],
                    "study_id": study_id,
                    "visit_id": r["visit_id"],
                    "activity_id": r["activity_id"],
                    "inici": f"{r['data']}T{r['inici']}",
                    "fi": f"{r['data']}T{r['fi']}",
                    "recursos": _split(r["resource_ids"]),
                    "estat": "confirmada" if r["status"].upper() == "CONFIRMED" else "proposada",
                    "origen": "inicial",
                }
            )
    db.put_many("bookings", [(b["id"], b) for b in bookings])

    catalog = []
    for r in _read(data_dir / "incidencies.csv"):
        if r["type"] in ("CANCEL_APPOINTMENT","LIMIT_AVAILABILITY","RESULT_DELAY") and r["target_id"] not in cohort:
            continue
        catalog.append(
            {
                "id": r["scenario_id"],
                "trigger_at": r["trigger_at"],
                "tipus": r["type"],
                "objectiu": r["target_id"],
                "periode": r["data_o_periode"],
                "inici": r["inici"],
                "fi": r["fi"],
                "referencia": r["reference"],
                "accio": r["accio"],
            }
        )
    db.put_many("incident_catalog", [(c["id"], c) for c in catalog])

    records = []
    for r in _read(data_dir / "registre_clinic_demo.csv"):
        if r["participant_id"] not in cohort:
            continue
        records.append(
            {
                "id": f"{r['participant_id']}-{r['record_id']}",
                "participant_id": r["participant_id"],
                "visit_id": r["visit_id"],
                "tipus": r["tipus"],
                "record_id": r["record_id"],
                "valor": r["valor_sintetic"],
                "estat": r["estat"].lower(),
            }
        )
    db.put_many("clinical_records", [(c["id"], c) for c in records])

    sim_start = rules.get("inici_simulacio", "2027-02-01T00:00")
    db.kv_set("sim_now", sim_start)
    db.kv_set("seq", {})
    db.put(
        "audit",
        "000000",
        {
            "id": "000000",
            "at": sim_start,
            "actor": "Sistema",
            "rol": "sistema",
            "accio": "importacio",
            "entitat": f"estudi {study_id}",
            "descripcio": f"Importació del protocol {protocol['nom']} v{protocol['versio']}, {len(participants)} participants, {len(resources)} recursos i {len(bookings)} cites inicials.",
            "abans": None,
            "despres": None,
            "motiu": "Càrrega inicial de dades sintètiques",
            "validacio": "no_requerida",
        },
    )
    db.kv_set("snapshot:inicial", db.collections_snapshot(DYNAMIC_COLLECTIONS))
    db.kv_set("snapshot:inicial:sim_now", sim_start)
    return {"protocol": protocol["id"], "participants": len(participants), "recursos": len(resources), "cites": len(bookings)}
