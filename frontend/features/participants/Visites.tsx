"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Estat, cx } from "@/components/ui";
import { ESTAT_PROC, ESTAT_VISITA, SERVEI_COLOR } from "@/lib/etiquetes";
import { capitalitza, dataCurta, dataNum, hora, minuts, plural } from "@/lib/format";
import type { ParticipantDetall, Procediment, Visita } from "@/types/api";
import { llistaDies } from "./format";
import s from "./participants.module.css";

/** Visites del participant com un acordió: cada visita s'obre per veure'n els procediments. */
export function LlistaVisites({
  p,
  oberta,
  alternar,
  potRegistre,
}: {
  p: ParticipantDetall;
  oberta: (id: string) => boolean;
  alternar: (id: string) => void;
  potRegistre: boolean;
}) {
  return (
    <ul className="overflow-hidden rounded-[15px] bg-superficie">
      {p.visites.map((v) => {
        const obert = oberta(v.visit_id);
        const actual = v.visit_id === p.visita_actual;
        return (
          <li key={v.visit_id} id={`visita-${v.visit_id}`} className="scroll-mt-28 border-t border-linia first:border-t-0">
            <button
              type="button"
              aria-expanded={obert}
              onClick={() => alternar(v.visit_id)}
              className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-paper/40"
            >
              <span className={cx(s.bola, s.bolaPetita)} data-estat={v.estat} data-actual={actual || undefined} aria-hidden>
                {v.visit_id}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold tracking-[-0.015em]">{v.nom}</span>
                  <Estat to={ESTAT_VISITA[v.estat].to}>{ESTAT_VISITA[v.estat].text}</Estat>
                  {actual && <span className="text-xs font-semibold text-ruta">Visita actual</span>}
                </span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm">
                  <span className={v.dies.length ? "text-tinta" : "text-tinta-3"}>{v.dies.length ? capitalitza(llistaDies(v.dies)) : "Encara sense data"}</span>
                  <span className="tabular text-tinta-3">
                    Finestra {dataNum(v.finestra.inici, false)}–{dataNum(v.finestra.fi, false)}
                    {v.finestra.estimada && ", estimada"}
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-3 text-sm text-tinta-2">
                <span className="tabular hidden sm:inline">
                  {v.programats} de {v.total} amb cita
                </span>
                <ChevronDown size={18} aria-hidden className={cx("transition-transform", obert && "rotate-180")} />
              </span>
            </button>
            {obert && <Procediments v={v} pid={p.id} retards={p.retards_informe} potRegistre={potRegistre} />}
          </li>
        );
      })}
    </ul>
  );
}

function Procediments({ v, pid, retards, potRegistre }: { v: Visita; pid: string; retards: Record<string, number>; potRegistre: boolean }) {
  const procs = v.procediments ?? [];
  return (
    <div className="aparicio border-t border-linia bg-paper/30 px-5 pb-4 pt-1 sm:pl-[4.6rem]">
      {!procs.length ? (
        <p className="py-3 text-sm text-tinta-2">Aquesta visita no té procediments.</p>
      ) : (
        <ul className="divide-y divide-linia">
          {procs.map((pr) => (
            <FilaProc key={pr.activity_id} pr={pr} retard={retards[pr.activity_id]} />
          ))}
        </ul>
      )}
      {potRegistre && (
        <Link href={`/visita/${pid}/${v.visit_id}`} className="mt-2 inline-flex text-sm font-semibold text-ruta hover:underline">
          Obrir el registre d&apos;aquesta visita
        </Link>
      )}
    </div>
  );
}

function FilaProc({ pr, retard }: { pr: Procediment; retard?: number }) {
  const b = pr.booking;
  const r = pr.resultat;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1.5 py-2.5 text-sm sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_7.5rem]">
      <span className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden className="mt-1 h-4 w-1 shrink-0 rounded-full" style={{ background: SERVEI_COLOR[pr.servei] ?? "var(--color-tinta-3)" }} />
        <span className="min-w-0">
          <span className="block font-semibold">
            {pr.nom}
            {pr.condicional && <span className="ml-2 text-xs font-normal text-tinta-3">opcional, activat</span>}
          </span>
          <span className="block text-xs text-tinta-2">
            {pr.servei}, {minuts(pr.durada_min)}
          </span>
        </span>
      </span>
      <span className="order-3 col-span-2 min-w-0 pl-3.5 sm:order-none sm:col-span-1 sm:pl-0">
        {b ? (
          <span className="tabular block">
            {capitalitza(dataCurta(b.inici))}, {hora(b.inici)}–{hora(b.fi)}
            <span className="ml-2 text-xs text-tinta-3">{b.recursos.join(", ")}</span>
          </span>
        ) : (
          <span className="block text-tinta-3">Sense data</span>
        )}
        {r &&
          (r.estat === "disponible" ? (
            <span className="block text-xs font-semibold text-valid">{r.nom}: disponible</span>
          ) : (
            <span className="block text-xs text-tinta-2">
              {r.nom}: a partir del {dataNum(r.disponible_at, false)}, {hora(r.disponible_at)}
            </span>
          ))}
        {retard ? <span className="block text-xs font-semibold text-pendent">L&apos;informe arribarà {plural(retard, "dia", "dies")} més tard</span> : null}
      </span>
      <span className="order-2 justify-self-end sm:order-none">
        <Estat to={ESTAT_PROC[pr.estat].to}>{ESTAT_PROC[pr.estat].text}</Estat>
      </span>
    </li>
  );
}
