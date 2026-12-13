"""Creació i gestió del catàleg d'assaigs clínics."""

from __future__ import annotations

import json
import re
import threading
import unicodedata
from datetime import date
from typing import Any

from config import ACTIVE_STUDY, DATA_DIR, DEFAULT_STUDY, STUDIES, STUDIES_PATH
from database import db
from services.importer import _read, import_study

DEMO_STUDY_IDS = (DEFAULT_STUDY, "MEMORIA-01", "HORITZO-03")

_lock = threading.Lock()
_VALID_ID = re.compile(r"^[A-Z0-9][A-Z0-9-]{1,31}$")
_VALID_TONES = {"blau", "turquesa", "lila"}
_VALID_DATA_IMG = re.compile(r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$")
_VALID_LOCAL_IMG = re.compile(r"^/assaigs/[a-zA-Z0-9._-]+$")
_MAX_IMG_LEN = 500_000


class StudyError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def slugify_study_id(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^A-Za-z0-9]+", "-", norm).strip("-").upper()
    return slug[:32]


def creation_options() -> dict[str, Any]:
    """Opcions disponibles dels fitxers base per configurar un assaig nou."""
    visits = [
        {
            "id": r["visit_id"],
            "nom": r["nom"],
            "dia_min": int(r["dia_min"]),
            "dia_max": int(r["dia_max"]),
            "obligatoria": r["visit_id"] in {"S", "B"},
        }
        for r in _read(DATA_DIR / "visites.csv")
    ]
    participants = [
        {
            "id": r["participant_id"],
            "d0_preferit": r["d0_preferit"],
            "preferencia": r["preferencia"],
            "estat": r["estat"],
        }
        for r in _read(DATA_DIR / "participants.csv")
    ]
    return {
        "protocol_base": DEFAULT_STUDY,
        "visites": visits,
        "participants": participants,
        "valors_defecte": {
            "origen": "Unitat de Memòria · Sant Pau",
            "versio": "1.0",
            "to": "blau",
            "marge_recurs_min": 10,
            "trasllat_diferent_edifici_min": 15,
            "inici_simulacio": "2027-02-01",
            "cites_inicials": False,
        },
    }


def _persist_studies(*, exclude: str | None = None) -> None:
    entries = [entry for sid, entry in STUDIES.items() if sid != exclude]
    payload = json.dumps(entries, ensure_ascii=False, indent=2) + "\n"
    tmp = STUDIES_PATH.with_suffix(".json.tmp")
    tmp.write_text(payload, encoding="utf-8")
    tmp.replace(STUDIES_PATH)


def remove_created_studies() -> None:
    """Elimina els assaigs creats fora del catàleg inicial i les seves dades."""
    with _lock, db._lock:
        for study_id in tuple(STUDIES):
            if study_id in DEMO_STUDY_IDS:
                continue
            try:
                _persist_studies(exclude=study_id)
                try:
                    if study_id.upper() == "SESSIONS":
                        # En un sistema sense distinció de caixa pot compartir el fitxer de sessions.
                        token = ACTIVE_STUDY.set(study_id)
                        try:
                            with db.transaction():
                                conn = db.connect()
                                conn.execute("DELETE FROM docs")
                                conn.execute("DELETE FROM kv")
                        finally:
                            ACTIVE_STUDY.reset(token)
                    else:
                        db.delete_study_database(study_id)
                except Exception:
                    _persist_studies()
                    raise
            except OSError as exc:
                raise ValueError(f"No s'ha pogut eliminar l'assaig «{study_id}».") from exc
            del STUDIES[study_id]


def create_study(data: dict[str, Any]) -> dict[str, Any]:
    """Valida, desa i inicialitza un assaig nou amb la seva pròpia base de dades SQLite."""
    nom = (data.get("nom") or "").strip()
    if len(nom) < 2 or len(nom) > 80:
        raise StudyError("El nom de l'assaig ha de tenir entre 2 i 80 caràcters.")

    raw_id = (data.get("id") or "").strip()
    study_id = slugify_study_id(raw_id or nom)
    if not _VALID_ID.match(study_id):
        raise StudyError("El codi de l'assaig ha de tenir entre 2 i 32 caràcters (lletres, números o guions).")
    if study_id == "SESSIONS":
        raise StudyError("El codi «SESSIONS» està reservat.")

    origen = (data.get("origen") or "Unitat de Memòria · Sant Pau").strip()[:80]
    if not origen:
        origen = "Unitat de Memòria · Sant Pau"

    versio = (data.get("versio") or "1.0").strip()[:20] or "1.0"
    fase = (data.get("fase") or "").strip()[:40]
    descripcio = (data.get("descripcio") or "").strip()[:400]
    if not descripcio:
        prefix = f"Assaig clínic ({fase})" if fase else "Assaig clínic"
        descripcio = f"{prefix} coordinat per {origen}, basat en el protocol {DEFAULT_STUDY}."
    elif fase and fase.lower() not in descripcio.lower():
        descripcio = f"{fase} · {descripcio}"

    to = (data.get("to") or "blau").strip().lower()
    if to not in _VALID_TONES:
        raise StudyError("El color identificatiu no és vàlid (tria blau, turquesa o lila).")

    available_participants = [r["participant_id"] for r in _read(DATA_DIR / "participants.csv")]
    available_set = set(available_participants)
    raw_cohort = data.get("cohort")
    if not isinstance(raw_cohort, list) or not raw_cohort:
        raise StudyError("Selecciona almenys un participant per crear l'assaig.")
    cohort: list[str] = []
    for pid in raw_cohort:
        code = str(pid).strip().upper()
        if code not in available_set:
            raise StudyError(f"Participant desconegut: {code}.")
        if code not in cohort:
            cohort.append(code)

    available_visits = [r["visit_id"] for r in _read(DATA_DIR / "visites.csv")]
    available_visits_set = set(available_visits)
    raw_visits = data.get("visites")
    visites: list[str] | None = None
    if raw_visits is not None:
        if not isinstance(raw_visits, list) or not raw_visits:
            raise StudyError("Cal incloure almenys les visites obligatòries del protocol.")
        selected = {str(v).strip() for v in raw_visits}
        unknown = selected - available_visits_set
        if unknown:
            raise StudyError(f"Visites desconegudes: {', '.join(sorted(unknown))}.")
        if not {"S", "B"}.issubset(selected):
            raise StudyError("Les visites de Selecció (S) i Basal (B) són obligatòries.")
        visites = [v for v in available_visits if v in selected]

    try:
        marge = int(data.get("marge_recurs_min", 10))
        trasllat = int(data.get("trasllat_diferent_edifici_min", 15))
    except (TypeError, ValueError) as exc:
        raise StudyError("Els paràmetres de marge i trasllat han de ser nombres enters.") from exc
    if not (0 <= marge <= 60):
        raise StudyError("El marge entre cites del mateix recurs ha d'estar entre 0 i 60 minuts.")
    if not (0 <= trasllat <= 60):
        raise StudyError("El temps de trasllat entre edificis ha d'estar entre 0 i 60 minuts.")

    raw_date = (data.get("inici_simulacio") or "2027-02-01").strip()
    try:
        parsed_date = date.fromisoformat(raw_date[:10])
    except ValueError as exc:
        raise StudyError("La data d'inici ha de tenir el format AAAA-MM-DD.") from exc
    inici_simulacio = f"{parsed_date.isoformat()}T00:00"

    cites_inicials = bool(data.get("cites_inicials", False))

    imatge_raw = data.get("imatge")
    imatge: str | None = None
    if imatge_raw:
        img = str(imatge_raw).strip()
        if len(img) > _MAX_IMG_LEN:
            raise StudyError("La imatge de portada és massa gran. Fes servir un fitxer més lleuger.")
        if not (_VALID_LOCAL_IMG.match(img) or _VALID_DATA_IMG.match(img)):
            raise StudyError("El format de la imatge de portada no és admès.")
        imatge = img

    entry: dict[str, Any] = {
        "id": study_id,
        "nom": nom,
        "protocol": DEFAULT_STUDY,
        "origen": origen,
        "to": to,
        "versio": versio,
        "descripcio": descripcio,
        "cohort": cohort,
        "marge_recurs_min": marge,
        "trasllat_diferent_edifici_min": trasllat,
        "inici_simulacio": inici_simulacio,
        "cites_inicials": cites_inicials,
    }
    if visites is not None:
        entry["visites"] = visites
    if fase:
        entry["fase"] = fase
    if imatge:
        entry["imatge"] = imatge

    with _lock:
        if study_id in STUDIES:
            raise StudyError(f"Ja existeix un assaig amb el codi «{study_id}».", status=409)
        STUDIES[study_id] = entry
        try:
            token = ACTIVE_STUDY.set(study_id)
            try:
                with db.transaction():
                    import_study()
            finally:
                ACTIVE_STUDY.reset(token)
            _persist_studies()
        except Exception:
            STUDIES.pop(study_id, None)
            raise

    return entry
