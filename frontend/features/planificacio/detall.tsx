"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avis, Codi, cx, Estat } from "@/components/ui";
import { LlistaCauses } from "@/features/planificacio/comu";
import { TIPUS_CANVI } from "@/lib/etiquetes";
import { dataCurta, dataNum, hora, plural } from "@/lib/format";
import type { Alternativa, Canvi } from "@/types/api";

export type NomsActivitat = Record<string, string>;

function Moment({ x }: { x: { inici: string; fi: string; recursos: string[] } | null }) {
  if (!x) return <span className="text-tinta-3">—</span>;
  return (
    <span>
      <span className="tabular font-semibold">
        {dataCurta(x.inici)} {hora(x.inici)}–{hora(x.fi)}
      </span>
      <span className="block text-xs text-tinta-3">{x.recursos.join(", ")}</span>
    </span>
  );
}

const esSensible = (c: Canvi) => c.tipus !== "nova" && c.tipus !== "mantinguda" && c.estat_previ === "confirmada";

function resumGrup(llista: Canvi[]): string {
  const n = (t: Canvi["tipus"]) => llista.filter((c) => c.tipus === t).length;
  const parts = [
    n("nova") && plural(n("nova"), "nova", "noves"),
    n("moguda") && plural(n("moguda"), "es mou", "es mouen"),
    n("cancel·lada") && plural(n("cancel·lada"), "s'anul·la", "s'anul·len"),
    n("mantinguda") && plural(n("mantinguda"), "es manté", "es mantenen"),
  ].filter(Boolean);
  return parts.join(", ");
}

export function Canvis({ alt, noms }: { alt: Alternativa; noms: NomsActivitat }) {
  const [totes, setTotes] = useState(false);
  const canvis = useMemo(() => alt.canvis ?? [], [alt.canvis]);
  const visibles = totes ? canvis : canvis.filter((c) => c.tipus !== "mantinguda");
  const perParticipant = useMemo(() => {
    const m = new Map<string, Canvi[]>();
    for (const c of visibles) {
      if (!m.has(c.participant_id)) m.set(c.participant_id, []);
      m.get(c.participant_id)!.push(c);
    }
    for (const llista of m.values()) llista.sort((a, b) => ((a.despres ?? a.abans)?.inici ?? "").localeCompare((b.despres ?? b.abans)?.inici ?? ""));
    return [...m.entries()];
  }, [visibles]);
  const mantingudes = canvis.filter((c) => c.tipus === "mantinguda").length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <p className="text-sm text-tinta-2">
          {plural(canvis.length - mantingudes, "canvi", "canvis")}
          {mantingudes > 0 && `, ${plural(mantingudes, "cita es manté igual", "cites es mantenen igual")}`}
        </p>
        {mantingudes > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={totes} onChange={(e) => setTotes(e.target.checked)} className="h-4 w-4 accent-[var(--color-ruta)]" />
            Mostrar també les cites que no canvien
          </label>
        )}
      </div>
      {perParticipant.length === 0 && <p className="px-5 pb-5 text-sm text-tinta-2">Aquesta alternativa no canvia cap cita.</p>}
      {perParticipant.map(([pid, llista]) => (
        <details key={pid} open={perParticipant.length <= 3 || llista.some(esSensible)} className="group border-t border-linia">
          <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 bg-paper/60 px-5 py-2.5 hover:bg-paper [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="inline-block w-3 text-tinta-3 transition-transform group-open:rotate-90">
              ›
            </span>
            <span className="font-semibold">{pid}</span>
            <span className="text-sm text-tinta-2">{resumGrup(llista)}</span>
            <Link href={`/participants/${pid}`} className="ml-auto text-sm text-ruta hover:underline">
              Fitxa del participant
            </Link>
          </summary>
          <table className="w-full text-sm">
            <thead className="sr-only">
              <tr>
                <th>Canvi</th>
                <th>Activitat</th>
                <th>Abans</th>
                <th>Passa a</th>
              </tr>
            </thead>
            <tbody>
              {llista.map((c) => {
                const t = TIPUS_CANVI[c.tipus];
                return (
                  <tr key={`${c.visit_id}:${c.activity_id}`} className="border-t border-linia/70 align-top">
                    <td className="w-28 px-5 py-2">
                      <Estat to={t.to}>{t.text}</Estat>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="font-semibold">{noms[c.activity_id] ?? c.activity_id}</span>
                      <span className="block text-xs text-tinta-3">
                        Visita {c.visit_id}
                        {c.estat_previ === "confirmada" && c.tipus !== "mantinguda" && ", cita confirmada"}
                      </span>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="block text-xs text-tinta-3">Abans</span>
                      <span className={cx(c.tipus === "moguda" || c.tipus === "cancel·lada" ? "text-tinta-3 line-through decoration-tinta-3/50" : undefined)}>
                        <Moment x={c.abans} />
                      </span>
                    </td>
                    <td className="py-2 pr-5">
                      <span className="block text-xs text-tinta-3">Passa a</span>
                      <Moment x={c.despres} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      ))}
    </div>
  );
}

export function ResultatsParticipants({ alt }: { alt: Alternativa }) {
  const res = alt.participants ?? [];
  return (
    <ul className="divide-y divide-linia">
      {res.map((r) => (
        <li key={r.participant_id} className="px-5 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href={`/participants/${r.participant_id}`} className="font-semibold hover:underline">
              {r.participant_id}
            </Link>
            {r.estat === "ok" ? <Estat to="valid">Agenda vàlida</Estat> : <Estat to="conflicte">Sense agenda vàlida</Estat>}
            {r.d0 && <span className="tabular text-sm text-tinta-2">D0 {dataNum(r.d0)}</span>}
            {r.reserves != null && <span className="tabular text-sm text-tinta-3">{plural(r.reserves, "activitat", "activitats")}</span>}
          </div>
          {r.mogut_per && <p className="mt-1 text-sm text-pendent">Es mouen cites seves per fer lloc a {r.mogut_per}.</p>}
          {r.cascada && r.cascada.length > 0 && (
            <p className="mt-1 text-sm text-pendent">Només és possible movent cites d&apos;altres participants: {r.cascada.join(", ")}.</p>
          )}
          {r.estat !== "ok" && r.causes.length > 0 && (
            <div className="mt-3">
              <LlistaCauses causes={r.causes} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Violacions({ alt }: { alt: Alternativa }) {
  const v = alt.violacions ?? [];
  const conflictes = v.filter((x) => x.gravetat === "conflicte");
  const pendents = v.filter((x) => x.gravetat !== "conflicte");
  if (!v.length)
    return (
      <div className="px-5 py-4">
        <Avis to="valid" titol="Totes les regles dures es compleixen">
          El validador independent ha revisat finestres, ordre de les activitats, informes, descansos, trasllats, disponibilitat i capacitat dels recursos.
        </Avis>
      </div>
    );
  return (
    <div className="space-y-4 px-5 py-4">
      {conflictes.length > 0 && (
        <Avis to="conflicte" titol={`${conflictes.length} regles no es compleixen`}>
          Aquesta alternativa no es pot validar.
        </Avis>
      )}
      <ul className="divide-y divide-linia text-sm">
        {[...conflictes, ...pendents].map((x, i) => (
          <li key={i} className="flex gap-3 py-2">
            <Codi>{x.regla}</Codi>
            <span className={cx(x.gravetat === "conflicte" ? "text-conflicte" : "text-tinta-2")}>
              {x.participant_id && <span className="font-semibold">{x.participant_id}: </span>}
              {x.missatge}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
