"""Via 03: plantilles de visita per professional, continuïtat de la informació i curs clínic.

Les plantilles es generen a partir del SoA del protocol i d'un fitxer de camps per activitat.
L'esborrany del curs clínic es crea amb una plantilla determinista; si hi ha un mòdul d'IA
disponible (`ai.curs_clinic.generar_esborrany`), es fa servir en lloc seu. El professional
sempre revisa i valida el text: res no es registra automàticament.
"""

from __future__ import annotations

import json
from typing import Any

from config import PROTOCOLS_DIR, STUDIES
from database import db
from planner import timeutil as tu
from services import state
from services.status import participant_summary

ROLE_ORDER = ["neurologia", "infermeria", "neuropsicologia", "imatge"]


def templates(study_id: str) -> dict[str, Any]:
    study_id = STUDIES.get(study_id,{}).get("protocol",study_id)
    path = PROTOCOLS_DIR / f"{study_id}.templates.json"
    if not path.exists():
        return {"rols": {}, "activitats": {}}
    return json.loads(path.read_text(encoding="utf-8"))


def prior_data(pid: str, visit_id: str, visit_order: list[str]) -> dict[str, Any]:
    recs = [r for r in db.all("clinical_records") if r["participant_id"] == pid]
    idx = visit_order.index(visit_id) if visit_id in visit_order else len(visit_order)
    before = [r for r in recs if r["visit_id"] in visit_order[:idx] or r["visit_id"] == visit_id and r.get("origen") != "visita"]
    ae_active = [r for r in recs if r["tipus"] == "AE" and r["estat"] == "actiu"]
    ae_closed = [r for r in recs if r["tipus"] == "AE" and r["estat"] != "actiu"]
    conmed = [r for r in recs if r["tipus"] == "CONMED"]
    nps = [r for r in recs if r["tipus"] == "NPS"]
    vitals = [r for r in recs if r["tipus"] == "CONSTANTS"]
    return {
        "ae_actius": ae_active,
        "ae_historial": ae_closed,
        "medicacio": conmed,
        "puntuacions_nps": nps,
        "constants": vitals,
        "registres_previs": len(before),
    }


def visit_template(pid: str, visit_id: str, rol: str | None) -> dict[str, Any]:
    world = state.load_world()
    p = world.participants.get(pid)
    if not p:
        raise ValueError("Participant inexistent")
    proto = world.for_participant(pid)
    tpl = templates(p["study_id"])
    summary = participant_summary(world, pid)
    visit = next((v for v in summary["visites"] if v["visit_id"] == visit_id), None)
    if not visit:
        raise ValueError("La visita no correspon a aquest participant")
    order = [v["id"] for v in proto.visits]
    acts = proto.activities
    roles = [rol] if rol else [r for r in ROLE_ORDER if r in tpl["rols"]]
    sections = []
    for r in roles:
        rdef = tpl["rols"].get(r)
        if not rdef:
            continue
        for proc in visit["procediments"]:
            aid = proc["activity_id"]
            if aid not in rdef["activitats"]:
                continue
            fields = []
            for f in tpl["activitats"].get(aid, []):
                if f.get("des_de_visita") and order.index(visit_id) < order.index(f["des_de_visita"]):
                    continue
                if f.get("si_participant") and not p.get(f["si_participant"]):
                    continue
                fields.append(f)
            sections.append(
                {
                    "rol": r,
                    "rol_nom": rdef["nom"],
                    "activity_id": aid,
                    "nom": acts[aid]["nom"],
                    "durada_min": acts[aid]["durada_min"],
                    "estat": proc["estat"],
                    "booking": proc["booking"],
                    "condicional": proc["condicional"],
                    "resultat": proc["resultat"],
                    "camps": fields,
                }
            )
    record = db.get("visit_records", f"{pid}:{visit_id}")
    prev_visit = order[order.index(visit_id) - 1] if order.index(visit_id) > 0 else None
    return {
        "participant": {k: summary[k] for k in ("id", "study_id", "fase", "d0", "acompanyant_nps", "accepta_tau", "elegible_tau")},
        "visita": {k: visit[k] for k in ("visit_id", "nom", "estat", "finestra", "dies")},
        "visita_anterior": prev_visit,
        "rols_disponibles": [{"id": r, "nom": tpl["rols"][r]["nom"]} for r in ROLE_ORDER if r in tpl["rols"]],
        "seccions": sections,
        "previ": prior_data(pid, visit_id, order),
        "registre": record,
        "avis": "Material sintètic. La plantilla no substitueix el criteri professional ni registra res als sistemes clínics.",
    }


def _fmt_val(field: dict[str, Any], v: Any) -> str:
    if v is None or v == "":
        return "—"
    if field["tipus"] == "boolea":
        return "sí" if v else "no"
    if field.get("unitat"):
        return f"{v} {field['unitat']}"
    return str(v)


def draft_clinical_course(pid: str, visit_id: str, valors: dict[str, Any], rol: str | None = None) -> dict[str, Any]:
    tpl = visit_template(pid, visit_id, rol)
    context = {"plantilla": tpl, "valors": valors}
    fallback_reason = None
    try:  # Integració opcional amb el mòdul d'IA (desenvolupat a backend/ai)
        from ai.curs_clinic import generar_esborrany  # type: ignore

        text = generar_esborrany(context)
        if text:
            return {"text": text, "origen": "ia", "avis": "Esborrany generat amb IA. Cal revisar-lo i validar-lo."}
    except ImportError:
        pass
    except Exception:  # no exposem dades de la petició ni errors del proveïdor
        fallback_reason = "servei no disponible"

    v = tpl["visita"]
    lines = [f"Curs clínic de {tpl['participant']['id']}, visita {v['nom']} ({v['visit_id']})"]
    if v["dies"]:
        lines.append("Data: " + ", ".join(tu.parse_date(d).strftime("%d/%m/%Y") for d in v["dies"]))
    lines.append(f"Estudi {tpl['participant']['study_id']} (dades sintètiques).")
    lines.append("")
    by_field = {f["id"]: (f, s) for s in tpl["seccions"] for f in s["camps"]}
    sit = valors.get("situacio_clinica")
    if sit:
        lines.append(f"Situació clínica: {sit}")
    prev = tpl["previ"]
    rev = valors.get("revisio_ae") or {}
    if prev["ae_actius"]:
        parts = []
        for ae in prev["ae_actius"]:
            r = rev.get(ae["record_id"], {})
            estat = {"resolt": "resolt", "actiu": "continua actiu"}.get(r.get("estat"), "pendent de revisió")
            comentari = f" ({r['comentari']})" if r.get("comentari") else ""
            parts.append(f"{ae['record_id']} {ae['valor']}: {estat}{comentari}")
        lines.append("Esdeveniments adversos previs: " + "; ".join(parts) + ".")
    if prev["ae_historial"]:
        lines.append("Historial d'AE tancats: " + "; ".join(f"{a['record_id']} {a['valor']}" for a in prev["ae_historial"]) + ".")
    nous = valors.get("nous_ae") or []
    if nous:
        lines.append("Nous AE: " + "; ".join(n.get("descripcio", "") for n in nous if n.get("descripcio")) + ".")
    if prev["medicacio"]:
        cm = valors.get("revisio_conmed") or {}
        lines.append("Medicació concomitant: " + "; ".join(f"{m['valor']} ({cm.get(m['record_id'], m['estat'])})" for m in prev["medicacio"]) + ".")
    vitals = [k for k in ("ta_sistolica", "ta_diastolica", "fc", "temperatura", "pes") if valors.get(k) not in (None, "")]
    if vitals:
        ta = f"TA {valors.get('ta_sistolica', '—')}/{valors.get('ta_diastolica', '—')} mmHg" if valors.get("ta_sistolica") else ""
        rest = [f"{by_field[k][0]['etiqueta'].lower()} {_fmt_val(by_field[k][0], valors[k])}" for k in ("fc", "temperatura", "pes") if k in vitals and k in by_field]
        lines.append("Constants: " + ", ".join(x for x in [ta] + rest if x) + ".")
    if valors.get("extraccio_feta") is not None:
        lines.append(f"Extracció: {'realitzada' if valors.get('extraccio_feta') else 'no realitzada'}" + (f" a les {valors['hora_extraccio']}" if valors.get("hora_extraccio") else "") + ".")
    if valors.get("puntuacio_cognitiva") not in (None, ""):
        before = prev["puntuacions_nps"][-1]["valor"] if prev["puntuacions_nps"] else None
        lines.append(f"Avaluació neuropsicològica: puntuació sintètica {valors['puntuacio_cognitiva']}" + (f" (prèvia: {before})" if before else "") + ".")
    for k, label in (("exploracio", "Exploració"), ("observacions_nps", "Observacions NPS"), ("observacions_validacio", "Validació"), ("incidencies_admin", "Administració"), ("observacions_tancament", "Tancament")):
        if valors.get(k):
            lines.append(f"{label}: {valors[k]}")
    if valors.get("decisio"):
        lines.append(f"Decisió registrada: {valors['decisio']}.")
    done = [s["nom"] for s in tpl["seccions"] if s["estat"] in ("realitzat", "en_curs")]
    pending = [s["nom"] for s in tpl["seccions"] if s["estat"] not in ("realitzat", "en_curs")]
    if done:
        lines.append("Procediments realitzats: " + ", ".join(done) + ".")
    if pending:
        lines.append("Procediments pendents: " + ", ".join(pending) + ".")
    out = {"text": "\n".join(lines), "origen": "plantilla", "avis": "Esborrany generat a partir dels camps. Cal revisar-lo i validar-lo."}
    if fallback_reason:
        out["avis"] += f" (La IA no ha respost: {fallback_reason})"
    return out


def save_record(pid: str, visit_id: str, body: dict[str, Any], actor: str, rol: str) -> dict[str, Any]:
    rid = f"{pid}:{visit_id}"
    rec = db.get("visit_records", rid) or {"id": rid, "participant_id": pid, "visit_id": visit_id, "valors": {}, "historial": []}
    rec["valors"].update(body.get("valors", {}))
    if body.get("curs_clinic") is not None:
        rec["curs_clinic"] = body["curs_clinic"]
    rec["estat"] = "esborrany"
    rec["actualitzat_at"] = state.sim_now()
    rec["actualitzat_per"] = actor
    rec["historial"].append({"at": state.sim_now(), "actor": actor, "rol": rol, "accio": "desat"})
    db.put("visit_records", rid, rec)
    return rec


def validate_record(pid: str, visit_id: str, body: dict[str, Any], actor: str, rol: str) -> dict[str, Any]:
    rec = save_record(pid, visit_id, body, actor, rol)
    tpl = visit_template(pid, visit_id, None)
    missing = []
    vals = rec["valors"]
    completed_acts = set(body.get("activitats_completades", []))
    for s in tpl["seccions"]:
        if s["activity_id"] not in completed_acts:
            continue
        for f in s["camps"]:
            if f.get("obligatori") and f["tipus"] not in ("revisio_ae", "revisio_conmed", "revisio_resultats") and vals.get(f["id"]) in (None, ""):
                missing.append(f"{s['activity_id']}: {f['etiqueta']}")
        if any(f["tipus"] == "revisio_ae" and f.get("obligatori") for f in s["camps"]):
            rev = vals.get("revisio_ae") or {}
            for ae in tpl["previ"]["ae_actius"]:
                if not rev.get(ae["record_id"], {}).get("estat"):
                    missing.append(f"{s['activity_id']}: revisar {ae['record_id']}")
    if missing:
        raise ValueError("Falten camps obligatoris: " + "; ".join(missing))

    # Retorn a gestió: estat dels procediments i continuïtat de la informació
    updated = []
    for s in tpl["seccions"]:
        if s["activity_id"] in completed_acts and s["booking"]:
            b = db.get("bookings", s["booking"]["id"])
            if b and b["estat"] in ("confirmada", "proposada"):
                b["estat"] = "realitzada"
                b["realitzada_at"] = state.sim_now()
                db.put("bookings", b["id"], b)
                updated.append(b["id"])
    for ae_id, r in (vals.get("revisio_ae") or {}).items():
        doc = db.get("clinical_records", f"{pid}-{ae_id}")
        if doc and r.get("estat") == "resolt" and doc["estat"] == "actiu":
            doc["estat"] = "tancat"
            doc["tancat_a_visita"] = visit_id
            db.put("clinical_records", doc["id"], doc)
    for n in vals.get("nous_ae") or []:
        if not n.get("descripcio"):
            continue
        new_id = state.next_id("AE", 2)
        while db.get("clinical_records", f"{pid}-{new_id}"):
            new_id = state.next_id("AE", 2)
        db.put("clinical_records", f"{pid}-{new_id}", {"id": f"{pid}-{new_id}", "participant_id": pid, "visit_id": visit_id, "tipus": "AE", "record_id": new_id, "valor": n["descripcio"], "estat": "actiu", "origen": "visita"})
    if vals.get("puntuacio_cognitiva") not in (None, ""):
        nid = state.next_id("NPS", 2)
        while db.get("clinical_records", f"{pid}-{nid}"):
            nid = state.next_id("NPS", 2)
        db.put("clinical_records", f"{pid}-{nid}", {"id": f"{pid}-{nid}", "participant_id": pid, "visit_id": visit_id, "tipus": "NPS", "record_id": nid, "valor": f"Puntuació sintètica {vals['puntuacio_cognitiva']}", "estat": "registrat", "origen": "visita"})
    rec = db.get("visit_records", f"{pid}:{visit_id}")
    rec["estat"] = "validat"
    rec["validat_per"] = actor
    rec["validat_at"] = state.sim_now()
    rec["historial"].append({"at": state.sim_now(), "actor": actor, "rol": rol, "accio": "validat"})
    db.put("visit_records", rec["id"], rec)
    state.audit(actor, rol, "registre_visita", f"visita {pid}/{visit_id}", f"Registre de la visita validat; {len(updated)} procediments marcats com a realitzats.", despres={"procediments": updated}, validacio="validada", refs={"participant_id": pid, "visit_id": visit_id})
    return {"registre": rec, "procediments_actualitzats": updated}
