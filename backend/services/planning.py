"""Propostes de planificació i reprogramació.

Una proposta conté una o més alternatives (una per estratègia). Cada alternativa porta les
reserves resultants, la diferència respecte a l'agenda vigent, les mètriques per comparar-les,
la verificació independent de regles i, si escau, la causa de la inviabilitat.
Res no canvia a l'agenda fins que coordinació valida una alternativa (R10).
"""

from __future__ import annotations

import threading
import uuid
from contextvars import copy_context
import traceback
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

from config import ACTIVE_STUDY, SOLVER_TIME_LIMIT_S, STUDIES
from database import db
from planner import timeutil as tu
from planner.engine import STRATEGIES, solve_participant
from planner.validator import validate
from planner.world import World
from services import state
from services.status import booking_state

_jobs_lock = threading.Lock()
_active_jobs: set[str] = set()


# --- Mètriques ------------------------------------------------------------------------
def plan_metrics(world: World, bookings: list[dict[str, Any]]) -> dict[str, Any]:
    by_pd: dict[tuple[str, str], list[tuple[int, int]]] = defaultdict(list)
    for b in bookings:
        s, e = tu.parse_datetime(b["inici"]), tu.parse_datetime(b["fi"])
        by_pd[(b["participant_id"], b["inici"][:10])].append((s, e))
    wait = 0
    for items in by_pd.values():
        items.sort()
        span = items[-1][1] - items[0][0]
        active = sum(e - s for s, e in items)
        wait += (span - active) * tu.UNIT_MIN
    d0_dev = 0
    for pid in {b["participant_id"] for b in bookings}:
        p = world.participants[pid]
        proto = world.for_participant(pid)
        for c in proto.config.get("restriccions", []):
            if c["tipus"] == "dia_exacte_ancora":
                for v in c["visites"]:
                    anchor = next((b for b in bookings if b["participant_id"] == pid and b["visit_id"] == v and b["activity_id"] == c["activitat"]), None)
                    if anchor:
                        d0_dev += abs(tu.day_index(tu.parse_date(anchor["inici"][:10])) - tu.day_index(tu.parse_date(p["d0_preferit"])))
    return {
        "dies_presencials": len(by_pd),
        "espera_min": wait,
        "desviacio_d0_dies": d0_dev,
        "activitats": len(bookings),
        "primera_cita": min((b["inici"] for b in bookings), default=None),
        "darrera_cita": max((b["fi"] for b in bookings), default=None),
    }


def _diff(before: list[dict[str, Any]], after: list[dict[str, Any]], now: int) -> list[dict[str, Any]]:
    """Diferència per activitat entre l'agenda vigent i la proposada."""
    key = lambda b: (b["participant_id"], b["visit_id"], b["activity_id"])  # noqa: E731
    bmap = {key(b): b for b in before}
    amap = {key(b): b for b in after}
    out = []
    for k in sorted(set(bmap) | set(amap)):
        b, a = bmap.get(k), amap.get(k)
        snap = lambda x: {"inici": x["inici"], "fi": x["fi"], "recursos": x["recursos"]} if x else None  # noqa: E731
        if b and a:
            same = b["inici"] == a["inici"] and sorted(b["recursos"]) == sorted(a["recursos"])
            if same:
                tipus = "mantinguda"
            else:
                tipus = "moguda"
        elif a:
            tipus = "nova"
        else:
            tipus = "cancel·lada"
        out.append(
            {
                "tipus": tipus,
                "participant_id": k[0],
                "visit_id": k[1],
                "activity_id": k[2],
                "booking_id": b["id"] if b else None,
                "estat_previ": booking_state(b, now) if b else None,
                "abans": snap(b),
                "despres": snap(a),
            }
        )
    return out


# --- Execució -------------------------------------------------------------------------
def _run_strategy(
    base: World,
    strategy: str,
    participants: list[str],
    *,
    keep_fn: Callable[[World, str], list[dict[str, Any]]],
    previous_fn: Callable[[World, str], list[dict[str, Any]]],
    progress: Callable[[], None],
    allow_cascade: bool = False,
) -> dict[str, Any]:
    w = base.copy()
    results = []
    extra: list[str] = []
    for pid in participants:
        keep = keep_fn(w, pid)
        prev = previous_fn(w, pid)
        r = solve_participant(w, pid, strategy=strategy, keep=keep, previous=prev, time_limit=SOLVER_TIME_LIMIT_S)
        res = {"participant_id": pid, "estat": r.status, "d0": r.d0, "causes": r.causes, "temps_s": round(r.wall_time, 2), "solver": r.solver_status}
        if r.status == "ok":
            _commit(w, pid, r, keep, prev, strategy)
            res["reserves"] = len(r.bookings)
        elif allow_cascade:
            moved = _try_cascade(w, pid, strategy, keep_fn, previous_fn, r.causes, skip=set(participants))
            if moved is not None:
                res.update({"estat": "ok", "causes": [], "cascada": [m["participant_id"] for m in moved], "nota": "Només és possible movent cites d'altres participants."})
                for m in moved:
                    if m["participant_id"] not in extra:
                        extra.append(m["participant_id"])
                        results.append(m)
        results.append(res)
        progress()
    return {"world": w, "participants": results, "extra_participants": extra}


def _commit(w: World, pid: str, r, keep, prev, strategy: str) -> None:
    own_ids = {b["id"] for b in prev} | {b["id"] for b in keep}
    w.bookings = [b for b in w.bookings if not (b["participant_id"] == pid and (b["id"] in own_ids))]
    for i, b in enumerate(r.bookings):
        b["id"] = f"~{strategy}:{pid}:{i}"
        b["estat"] = "realitzada" if b["fixa"] else "proposada"
        b["study_id"] = w.participants[pid]["study_id"]
    w.bookings.extend(r.bookings)


def _try_cascade(w: World, pid: str, strategy: str, keep_fn, previous_fn, causes, *, skip: set[str]) -> list[dict[str, Any]] | None:
    """Si un participant no té agenda possible, prova d'alliberar els recursos escassos que ocupen
    altres participants dins de les seves finestres i reprogramar-los amb el mínim de canvis."""
    wp = w.for_participant(pid)
    p = w.participants[pid]
    acts = wp.activities
    scarce = {g for c in causes for g in c.get("grups", [])}
    for _, aid in wp.required_tasks(p):
        for g in acts[aid]["grups"]:
            if len(w.resources_in_group(g)) == 1:
                scarce.add(g)
    if not scarce:
        return None
    d0_lo, d0_hi = tu.day_index(tu.parse_date(p["d0_min"])), tu.day_index(tu.parse_date(p["d0_max"]))
    # Prova visita per visita (de la primera pendent a l'última) per moure el mínim de participants
    done = {(b["visit_id"], b["activity_id"]) for b in keep_fn(w, pid)}
    for v in wp.visits:
        tasks = [aid for vid, aid in wp.required_tasks(p) if vid == v["id"] and (vid, aid) not in done and scarce & set(acts[aid]["grups"])]
        if not tasks:
            continue
        lo, hi = d0_lo + v["dia_min"], d0_hi + v["dia_max"]
        groups = {g for aid in tasks for g in acts[aid]["grups"] if g in scarce}
        scarce_res = {r for g in groups for r in w.resources_in_group(g)}
        blocking = [
            b for b in w.bookings
            if b["participant_id"] != pid and b["participant_id"] not in skip
            and b["estat"] in ("confirmada", "proposada") and tu.parse_datetime(b["inici"]) >= w.now
            and scarce_res & set(b["recursos"])
            and lo <= tu.unit_day(tu.parse_datetime(b["inici"])) <= hi
        ]
        result = _cascade_once(w, pid, strategy, keep_fn, previous_fn, blocking)
        if result is not None:
            return result
    return None


def _cascade_once(w: World, pid: str, strategy: str, keep_fn, previous_fn, blocking: list[dict[str, Any]]) -> list[dict[str, Any]] | None:
    others = sorted({b["participant_id"] for b in blocking}, key=lambda x: (w.participants[x]["d0_preferit"], x))
    if not others or len(others) > 4:
        return None
    trial = w.copy()
    original_prev = {o: previous_fn(trial, o) for o in others}
    blocking_ids = {b["id"] for b in blocking}
    for b in trial.bookings:
        if b["id"] in blocking_ids:
            b["estat"] = "cancel·lada"
    keep = keep_fn(trial, pid)
    prev = previous_fn(trial, pid)
    r = solve_participant(trial, pid, strategy=strategy, keep=keep, previous=prev, time_limit=SOLVER_TIME_LIMIT_S)
    if r.status != "ok":
        return None
    _commit(trial, pid, r, keep, prev, strategy)
    moved = []
    for o in others:
        for b in trial.bookings:  # les cites alliberades tornen a ser «vigents» per minimitzar-ne els canvis
            if b["id"] in blocking_ids and b["participant_id"] == o:
                b["estat"] = "confirmada"
        k = keep_fn(trial, o)
        prev_o = original_prev[o]
        ro = solve_participant(trial, o, strategy="minims_canvis", keep=k, previous=prev_o, time_limit=SOLVER_TIME_LIMIT_S)
        if ro.status != "ok":
            return None
        _commit(trial, o, ro, k, prev_o, strategy)
        moved.append({"participant_id": o, "estat": "ok", "d0": ro.d0, "causes": [], "temps_s": round(ro.wall_time, 2), "solver": ro.solver_status, "reserves": len(ro.bookings), "mogut_per": pid, "nota": f"Es mou per fer lloc a {pid}."})
    w.bookings = trial.bookings
    return moved


def _alternative(base: World, strategy: str, out: dict[str, Any], participants: list[str], before_bookings: list[dict[str, Any]]) -> dict[str, Any]:
    w: World = out["world"]
    participants = list(participants) + [x for x in out.get("extra_participants", []) if x not in participants]
    plist = set(participants)
    live = ("confirmada", "proposada", "realitzada", "en_curs")
    before = [b for b in before_bookings if b["participant_id"] in plist and b["estat"] in live]
    after = [b for b in w.bookings if b["participant_id"] in plist and b["estat"] in live]
    # Participants inviables: conserven les reserves vigents
    infeasible = {r["participant_id"] for r in out["participants"] if r["estat"] != "ok"}
    changes = [c for c in _diff(before, after, base.now) if c["participant_id"] not in infeasible]
    violations = validate(w, participants=[p for p in participants if p not in infeasible], check_completeness=True)
    new_bookings = [b for b in after if b["id"].startswith("~") and b["participant_id"] not in infeasible]
    metrics = plan_metrics(w, [b for b in after if b["participant_id"] not in infeasible])
    confirmed_changed = [c for c in changes if c["tipus"] in ("moguda", "cancel·lada") and c["estat_previ"] in ("confirmada", "en_curs")]
    metrics.update(
        {
            "participants_planificats": len(plist - infeasible),
            "participants_total": len(participants),
            "obligatories_dins_finestra": sum(1 for b in new_bookings) - sum(1 for v in violations if v["regla"] == "R02"),
            "obligatories_total": sum(len(base.for_participant(p).required_tasks(base.participants[p])) for p in participants),
            "cites_confirmades_canviades": len(confirmed_changed),
            "cites_noves": sum(1 for c in changes if c["tipus"] == "nova"),
            "cites_mogudes": sum(1 for c in changes if c["tipus"] == "moguda"),
            "recursos_afectats": sorted({r for c in changes if c["tipus"] != "mantinguda" for x in (c["abans"], c["despres"]) if x for r in x["recursos"]}),
            "temps_calcul_s": round(sum(r["temps_s"] for r in out["participants"]), 1),
            "altres_participants_afectats": out.get("extra_participants", []),
        }
    )
    estat = "ok" if not infeasible else ("inviable" if len(infeasible) == len(participants) else "parcial")
    return {
        "id": strategy,
        "nom": STRATEGIES[strategy]["nom"],
        "descripcio": STRATEGIES[strategy]["descripcio"],
        "estat": estat,
        "metriques": metrics,
        "participants": out["participants"],
        "canvis": changes,
        "reserves": [{k: v for k, v in b.items() if k not in ("fixa", "previa_id")} | {"previa_id": b.get("previa_id")} for b in new_bookings],
        "violacions": violations,
    }


def _pick_recommended(alts: list[dict[str, Any]], tipus: str) -> str | None:
    valid = [a for a in alts if not any(v["gravetat"] == "conflicte" for v in a["violacions"])]
    ok = [a for a in valid if a["estat"] == "ok"]
    if not ok and tipus == "planificacio":
        ok = [a for a in valid if a["estat"] == "parcial"]
    if not ok:
        return None
    if tipus == "reprogramacio":
        return min(ok, key=lambda a: (a["metriques"]["cites_confirmades_canviades"], a["metriques"]["dies_presencials"], a["metriques"]["espera_min"]))["id"]
    return min(ok, key=lambda a: (-a["metriques"]["participants_planificats"], a["metriques"]["dies_presencials"], a["metriques"]["espera_min"], a["metriques"]["desviacio_d0_dies"]))["id"]


def create_proposal(
    *,
    tipus: str,
    titol: str,
    world: World,
    participants: list[str],
    strategies: list[str],
    actor: str,
    keep_fn: Callable[[World, str], list[dict[str, Any]]],
    previous_fn: Callable[[World, str], list[dict[str, Any]]],
    incident_id: str | None = None,
    efectes: list[dict[str, Any]] | None = None,
    context: dict[str, Any] | None = None,
    before_bookings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    before_bookings = before_bookings if before_bookings is not None else world.bookings
    pid = state.next_id("PR", 4)
    total = len(participants) * len(strategies)
    job_id = uuid.uuid4().hex
    proposal = {
        "job_id": job_id,
        "base_revision": db.kv_get("revision", 0),
        "base_clock": state.sim_now(),
        "id": pid,
        "tipus": tipus,
        "titol": titol,
        "estat": "calculant",
        "incident_id": incident_id,
        "creat_at": state.sim_now(),
        "creat_per": actor,
        "participants": participants,
        "estrategies": strategies,
        "progres": {"fet": 0, "total": total},
        "alternatives": [],
        "recomanada": None,
        "efectes": efectes or [],
        "context": context or {},
        "now": tu.iso(world.now),
    }
    db.put("proposals", pid, proposal)
    counter = {"n": 0}

    def progress():
        with _jobs_lock, db.transaction():
            counter["n"] += 1
            cur = db.get("proposals", pid)
            if cur and cur.get("job_id")==job_id and cur["estat"]=="calculant":
                cur["progres"]["fet"] = counter["n"]
                db.put("proposals", pid, cur)

    def job():
        try:
            with ThreadPoolExecutor(max_workers=max(1, len(strategies))) as ex:
                futs = {
                    s: ex.submit(copy_context().run, _run_strategy, world, s, participants, keep_fn=keep_fn, previous_fn=previous_fn, progress=progress, allow_cascade=(tipus == "reprogramacio"))
                    for s in strategies
                }
                alts = [_alternative(world, s, futs[s].result(), participants, before_bookings) for s in strategies]
            with _jobs_lock, db.transaction():
                cur = db.get("proposals", pid)
                if not cur or cur.get("job_id")!=job_id or cur["estat"]!="calculant":
                    return
                cur["alternatives"] = alts
                cur["recomanada"] = _pick_recommended(alts, tipus)
                cur["estat"] = "pendent_validacio" if cur["recomanada"] else "inviable"
                cur["progres"]["fet"] = total
                db.put("proposals", pid, cur)
            if cur["estat"] == "inviable":
                state.audit(actor, "coordinacio", "proposta_inviable", f"proposta {pid}", f"No s'ha trobat cap agenda vàlida per a: {', '.join(participants)}.", refs={"proposal_id": pid, "incident_id": incident_id})
        except Exception as exc:  # pragma: no cover - es mostra a la interfície
            with _jobs_lock, db._lock:
                if ACTIVE_STUDY.get() not in STUDIES:
                    return
                with db.transaction():
                    cur = db.get("proposals", pid)
                    if not cur or cur.get("job_id")!=job_id or cur["estat"]!="calculant":
                        return
                    cur["estat"] = "error"
                    cur["error"] = f"{exc.__class__.__name__}: {exc}"
                    cur["traceback"] = traceback.format_exc()[-2000:]
                    db.put("proposals", pid, cur)
        finally:
            with db._lock:
                _active_jobs.discard(job_id)

    worker = threading.Thread(target=copy_context().run, args=(job,), daemon=True)
    with db._lock:
        _active_jobs.add(job_id)
        try:
            worker.start()
        except RuntimeError:
            _active_jobs.discard(job_id)
            raise
    return proposal


# --- Aplicació ------------------------------------------------------------------------
def apply_alternative(proposal: dict[str, Any], alt_id: str, actor: str, motiu: str) -> dict[str, Any]:
    if proposal.get("base_revision",0)!=db.kv_get("revision",0) or proposal.get("base_clock",state.sim_now())!=state.sim_now():
        raise ValueError("L'agenda o la data han canviat. Torna a calcular la proposta.")
    if proposal.get("incident_id"):
        inc = db.get("incidents", proposal["incident_id"])
        if not inc or inc["proposal_id"] != proposal["id"] or inc["estat"] in ("resolta", "descartada"):
            raise ValueError("La incidència ja no està vinculada a aquesta proposta.")
    alt = next((a for a in proposal["alternatives"] if a["id"] == alt_id), None)
    if not alt:
        raise ValueError("Alternativa inexistent")
    if alt["estat"] == "inviable" or (proposal.get("efectes") and alt["estat"]!="ok"):
        raise ValueError("No es pot validar una alternativa sense agenda vàlida")
    if any(v["gravetat"] == "conflicte" for v in alt["violacions"]):
        raise ValueError("L'alternativa té conflictes amb les regles i no es pot confirmar")

    # 1. Efectes de la incidència (blocatges, disponibilitats, retards...)
    db.kv_set("revision",db.kv_get("revision",0)+1)
    from services.incidents import apply_effects

    apply_effects(proposal.get("efectes", []), actor)

    # 2. Reserves
    existing = {b["id"]: b for b in db.all("bookings")}
    infeasible = {p["participant_id"] for p in alt["participants"] if p["estat"] != "ok"}
    changed_participants: set[str] = set()
    for c in alt["canvis"]:
        if c["participant_id"] in infeasible or c["tipus"] == "mantinguda":
            continue
        changed_participants.add(c["participant_id"])
        if c["booking_id"] and c["tipus"] in ("moguda", "cancel·lada"):
            old = existing.get(c["booking_id"])
            if old:
                old["estat"] = "cancel·lada"
                old["motiu_cancel"] = "Reprogramada" if c["tipus"] == "moguda" else motiu or "Cancel·lada per incidència"
                old["cancel_at"] = state.sim_now()
                db.put("bookings", old["id"], old)
    new_ids = []
    for b in alt["reserves"]:
        if b["participant_id"] in infeasible:
            continue
        ch = next((c for c in alt["canvis"] if (c["participant_id"], c["visit_id"], c["activity_id"]) == (b["participant_id"], b["visit_id"], b["activity_id"])), None)
        if ch and ch["tipus"] == "mantinguda":
            continue
        nid = state.next_id("C", 5)
        rec = {
            "id": nid,
            "participant_id": b["participant_id"],
            "study_id": b.get("study_id"),
            "visit_id": b["visit_id"],
            "activity_id": b["activity_id"],
            "inici": b["inici"],
            "fi": b["fi"],
            "recursos": b["recursos"],
            "estat": "confirmada",
            "origen": proposal["tipus"],
            "proposal_id": proposal["id"],
            "substitueix": ch["booking_id"] if ch else None,
            "confirmada_participant": False,
        }
        db.put("bookings", nid, rec)
        new_ids.append(nid)

    # 3. Traçabilitat i notificacions
    proposal["estat"] = "aprovada"
    proposal["alternativa_aprovada"] = alt_id
    proposal["aprovada_per"] = actor
    proposal["aprovada_at"] = state.sim_now()
    proposal["motiu"] = motiu
    db.put("proposals", proposal["id"], proposal)
    m = alt["metriques"]
    state.audit(
        actor,
        "coordinacio",
        "validacio_proposta",
        f"proposta {proposal['id']}",
        f"Validada l'alternativa «{alt['nom']}»: {m['cites_noves']} cites noves, {m['cites_mogudes']} mogudes, {m['cites_confirmades_canviades']} confirmades afectades.",
        abans={"cites_afectades": [c["booking_id"] for c in alt["canvis"] if c["tipus"] in ("moguda", "cancel·lada")]},
        despres={"cites_noves": new_ids},
        motiu=motiu,
        validacio="validada",
        refs={"proposal_id": proposal["id"], "incident_id": proposal.get("incident_id")},
    )
    for p in sorted(changed_participants):
        moved = [c for c in alt["canvis"] if c["participant_id"] == p and c["tipus"] == "moguda"]
        new = [c for c in alt["canvis"] if c["participant_id"] == p and c["tipus"] == "nova"]
        if moved:
            first = min(moved, key=lambda c: c["despres"]["inici"])
            body = f"Hem canviat {len(moved)} cites de la seva agenda. La primera passa a ser el {tu.to_datetime(tu.parse_datetime(first['despres']['inici'])):%d/%m/%Y a les %H:%M}. Pot consultar-la al portal i confirmar-la."
            state.notify(p, "participant", "Canvi a la seva agenda", body, canal="portal i SMS simulat", refs={"proposal_id": proposal["id"]})
        elif new:
            first = min(new, key=lambda c: c["despres"]["inici"])
            body = f"Hem programat {len(new)} activitats noves de l'estudi. La primera de les noves és el {tu.to_datetime(tu.parse_datetime(first['despres']['inici'])):%d/%m/%Y a les %H:%M}. Pot consultar tota l'agenda al portal."
            state.notify(p, "participant", "Nova agenda de visites", body, canal="portal i SMS simulat", refs={"proposal_id": proposal["id"]})
    sections = defaultdict(int)
    resources = {r["id"]: r for r in db.all("resources")}
    for r in m.get("recursos_afectats", []):
        if r in resources:
            sections[resources[r]["seccio"]] += 1
    for s, n in sections.items():
        state.notify(s, "seccio", "Canvis a l'agenda dels recursos", f"S'han actualitzat reserves de {n} recursos de {s} després de validar la proposta {proposal['id']}.", refs={"proposal_id": proposal["id"]})
    invalidate_pending()
    return {"cites_noves": new_ids, "participants": sorted(changed_participants)}


def invalidate_pending():
    """Una reserva o el rellotge poden afectar la disponibilitat de tot l’assaig."""
    for other in db.all("proposals"):
        if other["estat"] in ("calculant", "pendent_validacio"):
            other["estat"] = "obsoleta"
            db.put("proposals", other["id"], other)


def reject_proposal(proposal: dict[str, Any], actor: str, motiu: str) -> None:
    key = _open_initial_key(proposal)
    if key is not None:
        for other in db.all("proposals"):
            if other["id"] != proposal["id"] and _open_initial_key(other) == key:
                other["estat"] = "obsoleta"
                db.put("proposals", other["id"], other)
    proposal["estat"] = "rebutjada"
    proposal["rebutjada_per"] = actor
    proposal["motiu"] = motiu
    db.put("proposals", proposal["id"], proposal)
    state.audit(actor, "coordinacio", "rebuig_proposta", f"proposta {proposal['id']}", f"Proposta rebutjada: {proposal['titol']}.", motiu=motiu, validacio="rebutjada", refs={"proposal_id": proposal["id"], "incident_id": proposal.get("incident_id")})


# --- Planificació inicial -------------------------------------------------------------
def _initial_key(revision: int, clock: str, participants: list[str], strategies: list[str]):
    return revision, clock, frozenset(participants), frozenset(strategies)


def _open_initial_key(proposal: dict[str, Any]):
    if proposal.get("tipus") != "planificacio" or proposal["estat"] not in ("calculant", "pendent_validacio"):
        return None
    return _initial_key(
        proposal.get("base_revision", 0),
        proposal.get("base_clock", proposal["creat_at"]),
        proposal["participants"],
        proposal["estrategies"],
    )


def _review_priority(proposal: dict[str, Any]) -> int:
    if proposal["estat"] == "pendent_validacio":
        return 2
    return int(proposal.get("job_id") in _active_jobs)


def visible_proposals() -> list[dict[str, Any]]:
    """Mostra una sola proposta oberta per cada planificació equivalent."""
    with db._lock:
        plans = {}
        visible = []
        for proposal in db.all("proposals"):
            key = _open_initial_key(proposal)
            if key is None:
                visible.append(proposal)
                continue
            previous = plans.get(key)
            if previous is None or _review_priority(proposal) > _review_priority(previous):
                plans[key] = proposal
        return sorted([*visible, *plans.values()], key=lambda proposal: proposal["id"])


def unscheduled_participants(world: World) -> list[str]:
    out = []
    for pid, p in world.participants.items():
        proto = world.for_participant(pid)
        have = {(b["visit_id"], b["activity_id"]) for b in world.bookings if b["participant_id"] == pid and b["estat"] in ("confirmada", "proposada", "realitzada")}
        if any(t not in have for t in proto.required_tasks(p)):
            out.append(pid)
    return sorted(out, key=lambda x: (world.participants[x]["d0_preferit"], x))


def keep_done(world: World, pid: str) -> list[dict[str, Any]]:
    """Reserves que ja no es poden moure: les realitzades o començades abans d'ara."""
    return [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ("confirmada", "realitzada", "en_curs") and tu.parse_datetime(b["inici"]) < world.now]


def keep_confirmed(world: World, pid: str) -> list[dict[str, Any]]:
    """Planificació inicial: les cites ja confirmades no es mouen; s'omplen els buits."""
    return [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ("confirmada", "realitzada", "en_curs")]


def previous_proposed(world: World, pid: str) -> list[dict[str, Any]]:
    return [b for b in world.bookings if b["participant_id"] == pid and b["estat"] == "proposada"]


def previous_live(world: World, pid: str) -> list[dict[str, Any]]:
    return [b for b in world.bookings if b["participant_id"] == pid and b["estat"] in ("confirmada", "proposada") and tu.parse_datetime(b["inici"]) >= world.now]


def plan_initial(
    participants: list[str] | None,
    strategies: list[str],
    actor: str,
) -> dict[str, Any]:
    world = state.load_world()
    targets = participants or unscheduled_participants(world)
    targets = sorted(targets, key=lambda x: (world.participants[x]["d0_preferit"], x))
    if not targets:
        raise ValueError("Tots els participants ja tenen l'agenda completa")
    key = _initial_key(db.kv_get("revision", 0), state.sim_now(), targets, strategies)
    matches = [p for p in db.all("proposals") if _open_initial_key(p) == key]
    if matches:
        candidate = max(matches, key=_review_priority)
        if _review_priority(candidate):
            return candidate
        # Un càlcul interromput es pot tornar a iniciar.
        for proposal in matches:
            proposal["estat"] = "obsoleta"
            db.put("proposals", proposal["id"], proposal)
    return create_proposal(
        tipus="planificacio",
        titol=f"Planificació de {len(targets)} participants",
        world=world,
        participants=targets,
        strategies=strategies,
        actor=actor,
        keep_fn=keep_confirmed,
        previous_fn=previous_proposed,
    )
