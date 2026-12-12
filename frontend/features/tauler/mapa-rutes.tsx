"use client";

import Link from "next/link";
import { FotoParticipant } from "@/components/imatges";
import { useMemo } from "react";
import { dataNum, diesEntre, mesCurt, parseData, sumaDies } from "@/lib/format";
import { ESTAT_VISITA, FASE } from "@/lib/etiquetes";
import type { EstatVisita, ParticipantResum } from "@/types/api";
import { cx, Estat } from "@/components/ui";

// Color de la franja de cada visita segons el seu estat
const BANDA: Record<EstatVisita, string> = {
  pendent: "bg-paper-2 border-linia-forta border-dashed",
  parcialment_programada: "bg-pendent-clar border-pendent/50",
  proposada: "bg-pendent-clar border-pendent/50",
  programada: "bg-ruta-clar border-ruta-mig",
  en_curs: "bg-ruta-clar border-ruta",
  completada: "bg-valid-clar border-valid/50",
};
const PARADA: Record<EstatVisita, string> = {
  pendent: "bg-superficie border-tinta-3",
  parcialment_programada: "bg-superficie border-pendent",
  proposada: "bg-superficie border-pendent",
  programada: "bg-superficie border-ruta",
  en_curs: "bg-ruta border-ruta",
  completada: "bg-valid border-valid",
};

/**
 * Mapa de rutes: cada participant és una línia sobre el calendari de l'estudi.
 * Les franges són les finestres de cada visita del protocol i els punts, els dies amb cites.
 */
export function MapaRutes({ participants, avui }: { participants: ParticipantResum[]; avui: string }) {
  const { inici, total, mesos } = useMemo(() => {
    const starts = participants.flatMap((p) => p.visites.map((v) => v.finestra.inici));
    const ends = participants.flatMap((p) => p.visites.map((v) => v.finestra.fi));
    let a = starts.sort()[0] ?? avui;
    let b = ends.sort().at(-1) ?? avui;
    if (avui < a) a = avui;
    if (avui > b) b = avui;
    // Comença el primer dia del mes per llegir bé l'eix
    a = `${a.slice(0, 7)}-01`;
    const tot = diesEntre(a, b) + 1;
    const ms: { x: number; text: string; any?: number }[] = [];
    let d = a;
    while (d <= b) {
      const dt = parseData(d);
      ms.push({ x: diesEntre(a, d) / tot, text: mesCurt(dt.getUTCMonth()), any: dt.getUTCMonth() === 0 ? dt.getUTCFullYear() : undefined });
      dt.setUTCMonth(dt.getUTCMonth() + 1);
      d = dt.toISOString().slice(0, 10);
    }
    return { inici: a, total: tot, mesos: ms };
  }, [participants, avui]);

  const x = (d: string) => `${(diesEntre(inici, d) / total) * 100}%`;
  const w = (a: string, b: string) => `${((diesEntre(a, b) + 1) / total) * 100}%`;
  const avuiX = x(avui);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[860px]">
        {/* Eix de mesos */}
        <div className="grid grid-cols-[13rem_1fr_6.5rem] items-end gap-4 px-5">
          <span />
          <div className="relative h-7">
            {mesos.map((m) => (
              <span key={m.x} className="absolute bottom-1 text-xs text-tinta-3" style={{ left: `${m.x * 100}%` }}>
                <span className="absolute bottom-[-6px] left-0 h-2 border-l border-linia-forta" />
                <span className="pl-1.5">
                  {m.text}
                  {m.any && <span className="ml-1 font-semibold text-tinta-2">{m.any}</span>}
                </span>
              </span>
            ))}
            <span className="absolute -top-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-ruta px-2 py-0.5 text-xs font-semibold text-white" style={{ left: avuiX }}>
              Avui
            </span>
          </div>
          <span className="pb-1 text-right text-xs text-tinta-3">Programades</span>
        </div>

        <ol className="traca relative mt-1">
          {/* Línia d'avui travessant totes les rutes */}
          <div className="pointer-events-none absolute inset-y-0 grid w-full grid-cols-[13rem_1fr_6.5rem] gap-4 px-5" aria-hidden>
            <span />
            <div className="relative">
              <span className="absolute inset-y-0 border-l-2 border-ruta/60" style={{ left: avuiX }} />
            </div>
          </div>
          {participants.map((p) => {
            const first = p.visites[0]?.finestra.inici ?? avui;
            const last = p.visites.at(-1)?.finestra.fi ?? avui;
            const prog = p.activitats_total - p.pendents_programar;
            return (
              <li key={p.id}>
                <Link
                  href={`/participants/${p.id}`}
                  className="group grid grid-cols-[13rem_1fr_6.5rem] items-center gap-4 border-t border-linia px-5 py-2.5 hover:bg-paper/70 focus-visible:bg-paper"
                  aria-label={`${p.id}, ${FASE[p.fase].text}, ${prog} de ${p.activitats_total} activitats programades`}
                >
                  <span className="flex items-center gap-3">
                    <FotoParticipant id={p.id} mida="sm" />
                    <span className="flex flex-col">
                    <span className="tabular font-bold group-hover:text-ruta">{p.id}</span>
                    <span className="text-xs text-tinta-2">
                      {FASE[p.fase].text}
                      {p.d0 ? <span className="text-tinta-3">, D0 {dataNum(p.d0, false)}</span> : <span className="text-tinta-3">, sense D0</span>}
                    </span>
                    </span>
                  </span>
                  <span className="relative h-8">
                    {/* Recorregut complet del participant */}
                    <span className="absolute top-1/2 h-[2px] -translate-y-1/2 rounded bg-ruta-mig" style={{ left: x(first), width: w(first, last) }} />
                    {p.visites.map((v) => (
                      <span
                        key={v.visit_id}
                        title={`${v.nom}: finestra ${dataNum(v.finestra.inici, false)}–${dataNum(v.finestra.fi, false)}${v.finestra.estimada ? " (estimada)" : ""} · ${ESTAT_VISITA[v.estat].text}`}
                        className={cx("absolute top-1/2 h-4 -translate-y-1/2 rounded-[4px] border", BANDA[v.estat])}
                        style={{ left: x(v.finestra.inici), width: w(v.finestra.inici, v.finestra.fi) }}
                      />
                    ))}
                    {p.visites.flatMap((v) =>
                      v.dies.map((d) => (
                        <span
                          key={`${v.visit_id}-${d}`}
                          title={`${v.nom} · ${dataNum(d)}`}
                          className={cx("absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2", PARADA[v.estat])}
                          style={{ left: x(sumaDies(d, 0)) }}
                        />
                      )),
                    )}
                    {/* Codi de cada visita sota la seva franja */}
                    {p.visites.map((v) => (
                      <span key={`l-${v.visit_id}`} className="absolute -bottom-2 hidden -translate-x-1/2 text-[0.68rem] font-semibold text-tinta-3 group-hover:block" style={{ left: x(v.finestra.inici) }}>
                        {v.visit_id}
                      </span>
                    ))}
                  </span>
                  <span className="tabular text-right text-sm">
                    <span className="font-semibold">{prog}</span>
                    <span className="text-tinta-3"> / {p.activitats_total}</span>
                    {p.pendents_programar > 0 && <span className="block text-xs text-pendent">{p.pendents_programar} sense cita</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <Llegenda />
      </div>
    </div>
  );
}

function Llegenda() {
  const items: EstatVisita[] = ["pendent", "parcialment_programada", "programada", "en_curs", "completada"];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-linia px-5 py-3 text-xs text-tinta-2">
      <span className="font-semibold text-tinta">Finestres de visita</span>
      {items.map((e) => (
        <span key={e} className="flex items-center gap-1.5">
          <span className={cx("inline-block h-3 w-6 rounded-[3px] border", BANDA[e])} />
          {ESTAT_VISITA[e].text}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-ruta bg-superficie" /> Dia amb cites
      </span>
    </div>
  );
}

export function FranjaFases({ participants }: { participants: ParticipantResum[] }) {
  const ordre = ["seleccio", "pendent_elegibilitat", "actiu", "finalitzat", "retirat"] as const;
  const colors: Record<string, string> = {
    seleccio: "bg-info",
    pendent_elegibilitat: "bg-pendent",
    actiu: "bg-valid",
    finalitzat: "bg-tinta-3",
    retirat: "bg-conflicte",
  };
  const n = participants.length || 1;
  const comptes = ordre.map((f) => ({ f, c: participants.filter((p) => p.fase === f).length })).filter((x) => x.c);
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-paper-2" role="img" aria-label={comptes.map((x) => `${x.c} ${FASE[x.f].text.toLowerCase()}`).join(", ")}>
        {comptes.map((x) => (
          <span key={x.f} className={colors[x.f]} style={{ width: `${(x.c / n) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {comptes.map((x) => (
          <li key={x.f} className="flex items-center gap-2">
            <Estat to={FASE[x.f].to}>{FASE[x.f].text}</Estat>
            <span className="tabular font-semibold">{x.c}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
