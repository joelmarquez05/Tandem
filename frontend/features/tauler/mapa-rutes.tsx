"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FotoParticipant } from "@/components/imatges";
import { cx, Estat } from "@/components/ui";
import { ESTAT_VISITA, FASE } from "@/lib/etiquetes";
import { dataNum, diesEntre, mesCurt, parseData } from "@/lib/format";
import type { EstatVisita, ParticipantResum, Visita } from "@/types/api";

type Filtre = "tots" | "pendents" | "programats";

interface HoverVisita {
  pid: string;
  rowIndex: number;
  visita: Visita;
  centerPct: number;
}

const BANDA: Record<EstatVisita, string> = {
  pendent: "bg-paper-2/90 border-linia-forta/90 border-dashed text-tinta-2",
  parcialment_programada: "bg-pendent-clar border-pendent/60 text-pendent",
  proposada: "bg-pendent-clar border-pendent/60 text-pendent",
  programada: "bg-ruta-clar border-ruta/55 text-ruta-fosc",
  en_curs: "bg-ruta border-ruta text-white",
  completada: "bg-valid-clar border-valid/55 text-valid",
};

const PARADA: Record<EstatVisita, string> = {
  pendent: "bg-superficie border-tinta-3",
  parcialment_programada: "bg-pendent border-superficie",
  proposada: "bg-pendent border-superficie",
  programada: "bg-ruta border-superficie",
  en_curs: "bg-tinta border-superficie",
  completada: "bg-valid border-superficie",
};

/**
 * Mapa de rutes: cada participant és una línia sobre el calendari de l'estudi.
 * Les franges són les finestres de cada visita del protocol i els punts, els dies amb cites.
 */
export function MapaRutes({ participants, avui }: { participants: ParticipantResum[]; avui: string }) {
  const [filtre, setFiltre] = useState<Filtre>("tots");
  const [hover, setHover] = useState<HoverVisita | null>(null);

  const { inici, total, mesos } = useMemo(() => {
    const starts = participants.flatMap((p) => p.visites.map((v) => v.finestra.inici));
    const ends = participants.flatMap((p) => p.visites.map((v) => v.finestra.fi));
    let a = starts.sort()[0] ?? avui;
    let b = ends.sort().at(-1) ?? avui;
    if (avui < a) a = avui;
    if (avui > b) b = avui;
    // Comença el primer dia del mes i afegeix uns dies de marge al final
    a = `${a.slice(0, 7)}-01`;
    const tot = Math.max(1, diesEntre(a, b) + 6);
    const ms: { x: number; text: string; any?: number }[] = [];
    let d = a;
    while (d <= b) {
      const dt = parseData(d);
      ms.push({
        x: diesEntre(a, d) / tot,
        text: mesCurt(dt.getUTCMonth()),
        any: dt.getUTCMonth() === 0 ? dt.getUTCFullYear() : undefined,
      });
      dt.setUTCMonth(dt.getUTCMonth() + 1);
      d = dt.toISOString().slice(0, 10);
    }
    return { inici: a, total: tot, mesos: ms };
  }, [participants, avui]);

  const stats = useMemo(() => {
    const pendents = participants.filter((p) => p.pendents_programar > 0).length;
    const programats = participants.length - pendents;
    const totalAct = participants.reduce((acc, p) => acc + p.activitats_total, 0);
    const progAct = participants.reduce((acc, p) => acc + (p.activitats_total - p.pendents_programar), 0);
    const pct = totalAct > 0 ? Math.round((progAct / totalAct) * 100) : 0;
    return { pendents, programats, totalAct, progAct, pct };
  }, [participants]);

  const visibles = useMemo(() => {
    if (filtre === "pendents") return participants.filter((p) => p.pendents_programar > 0);
    if (filtre === "programats") return participants.filter((p) => p.pendents_programar === 0);
    return participants;
  }, [participants, filtre]);

  const pctNum = (d: string) => (diesEntre(inici, d) / total) * 100;
  const x = (d: string) => `${pctNum(d)}%`;
  const wPct = (a: string, b: string) => ((diesEntre(a, b) + 1) / total) * 100;
  const avuiPct = pctNum(avui);

  return (
    <div>
      {/* Barra de resum i filtres */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linia bg-paper-2/35 px-5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar participants">
          {(
            [
              { id: "tots", label: "Tots", compte: participants.length },
              { id: "pendents", label: "Pendents de cita", compte: stats.pendents },
              { id: "programats", label: "Complets", compte: stats.programats },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFiltre(opt.id)}
              aria-pressed={filtre === opt.id}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors",
                filtre === opt.id
                  ? "bg-tinta text-white"
                  : "bg-superficie text-tinta-2 ring-1 ring-linia hover:text-tinta",
              )}
            >
              {opt.label}
              <span className={cx("tabular", filtre === opt.id ? "text-white/75" : "text-tinta-3")}>{opt.compte}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="tabular font-medium text-tinta-2">
            Progrés de programació: <strong className="font-bold text-tinta">{stats.progAct}</strong> / {stats.totalAct} ({stats.pct} %)
          </span>
          <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-linia sm:inline-block" aria-hidden="true">
            <span
              className={cx("block h-full rounded-full transition-all", stats.pct === 100 ? "bg-valid" : "bg-ruta")}
              style={{ width: `${stats.pct}%` }}
            />
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[880px]">
          {/* Eix de mesos i indicador d'avui en dos nivells (sense solapar-se) */}
          <div className="grid grid-cols-[13.5rem_1fr_7.5rem] items-end gap-4 border-b border-linia bg-superficie px-5 pt-2">
            <span className="pb-2 text-xs font-semibold text-tinta-3">Participant</span>
            <div className="relative h-11">
              <span
                className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-ruta px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
                style={{ left: `clamp(2.5rem, ${avuiPct}%, calc(100% - 2.5rem))` }}
              >
                Avui · {dataNum(avui, false)}
              </span>
              {mesos.map((m) => (
                <span key={m.x} className="absolute bottom-1.5 text-xs text-tinta-3" style={{ left: `${m.x * 100}%` }}>
                  <span className="absolute bottom-[-7px] left-0 h-2 border-l border-linia-forta" />
                  <span className="pl-1.5">
                    {m.text}
                    {m.any && <span className="ml-1 font-semibold text-tinta-2">{m.any}</span>}
                  </span>
                </span>
              ))}
            </div>
            <span className="pb-2 text-right text-xs font-semibold text-tinta-3">Programades</span>
          </div>

          {visibles.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-tinta-2">Cap participant coincideix amb aquest filtre.</p>
          ) : (
            <ol className="relative" onMouseLeave={() => setHover(null)}>
              {/* Guies verticals de mes i línia d'avui */}
              <div className="pointer-events-none absolute inset-y-0 grid w-full grid-cols-[13.5rem_1fr_7.5rem] gap-4 px-5" aria-hidden="true">
                <span />
                <div className="relative">
                  {mesos.map((m) => (
                    <span key={`g-${m.x}`} className="absolute inset-y-0 border-l border-linia/60" style={{ left: `${m.x * 100}%` }} />
                  ))}
                  <span className="absolute inset-y-0 border-l-2 border-ruta/55" style={{ left: `${avuiPct}%` }} />
                </div>
              </div>

              {visibles.map((p, rowIndex) => {
                const first = p.visites[0]?.finestra.inici ?? avui;
                const last = p.visites.at(-1)?.finestra.fi ?? avui;
                const prog = p.activitats_total - p.pendents_programar;
                const ratio = p.activitats_total > 0 ? Math.round((prog / p.activitats_total) * 100) : 0;
                const completa = p.pendents_programar === 0;

                return (
                  <li key={p.id} className={cx("relative border-t border-linia first:border-t-0", rowIndex % 2 === 1 && "bg-paper-2/20")}>
                    <Link
                      href={`/participants/${p.id}`}
                      className="group grid grid-cols-[13.5rem_1fr_7.5rem] items-center gap-4 px-5 py-2.5 transition-colors hover:bg-ruta-clar/30 focus-visible:bg-ruta-clar/30"
                      aria-label={`${p.id}, ${FASE[p.fase].text}, ${prog} de ${p.activitats_total} activitats programades`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <FotoParticipant id={p.id} mida="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="tabular font-bold text-tinta group-hover:text-ruta">{p.id}</span>
                            {p.d0 && (
                              <span className="tabular rounded bg-ruta-clar px-1.5 py-0.2 text-[10.5px] font-bold text-ruta-fosc">
                                D0 {dataNum(p.d0, false)}
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-xs text-tinta-2">
                            {FASE[p.fase].text}
                            {!p.d0 && <span className="text-tinta-3"> · sense D0</span>}
                          </span>
                        </span>
                      </span>

                      <span className="relative h-10">
                        {/* Línia del recorregut */}
                        <span
                          className="absolute top-1/2 h-[2px] -translate-y-1/2 rounded bg-ruta-mig/75"
                          style={{ left: x(first), width: `${wPct(first, last)}%` }}
                        />

                        {/* Franges de cada visita amb etiqueta visible a dins */}
                        {p.visites.map((v) => {
                          const leftPct = pctNum(v.finestra.inici);
                          const widthPct = wPct(v.finestra.inici, v.finestra.fi);
                          const innerRatio = v.total > 0 ? Math.min(100, Math.round((v.programats / v.total) * 100)) : 0;
                          const isHovered = hover?.pid === p.id && hover.visita.visit_id === v.visit_id;

                          return (
                            <span
                              key={v.visit_id}
                              onMouseEnter={() =>
                                setHover({
                                  pid: p.id,
                                  rowIndex,
                                  visita: v,
                                  centerPct: leftPct + widthPct / 2,
                                })
                              }
                              className={cx(
                                "absolute top-1/2 flex h-[24px] -translate-y-1/2 items-center justify-center overflow-hidden rounded-[7px] border text-[10.5px] font-bold tracking-tight transition-all",
                                BANDA[v.estat],
                                isHovered && "z-20 scale-[1.04] ring-2 ring-ruta/45 shadow-sm",
                              )}
                              style={{
                                left: `calc(${leftPct}% + 1px)`,
                                width: `max(18px, calc(${widthPct}% - 2px))`,
                              }}
                            >
                              {v.estat === "parcialment_programada" && innerRatio > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-pendent/20"
                                  style={{ width: `${innerRatio}%` }}
                                />
                              )}
                              <span className="relative z-10 truncate px-1">{v.visit_id}</span>
                            </span>
                          );
                        })}

                        {/* Punts dels dies amb cites sobre la vora inferior de la franja */}
                        {p.visites.flatMap((v) =>
                          v.dies.map((d) => (
                            <span
                              key={`${v.visit_id}-${d}`}
                              className={cx(
                                "pointer-events-none absolute top-[calc(50%+11px)] z-10 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border",
                                PARADA[v.estat],
                              )}
                              style={{ left: x(d) }}
                            />
                          )),
                        )}

                        {/* Indicador de D0 confirmat */}
                        {p.d0 && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-[calc(50%-13px)] z-10 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-ruta ring-2 ring-superficie"
                            style={{ left: x(p.d0) }}
                          />
                        )}

                        {/* Tooltip interactiu en passar per sobre d'una visita */}
                        {hover && hover.pid === p.id && (
                          <div
                            role="tooltip"
                            className={cx(
                              "pointer-events-none absolute z-30 w-60 rounded-[12px] border border-linia bg-superficie p-3 text-left shadow-xl",
                              hover.rowIndex < 2 ? "top-[calc(100%+4px)]" : "bottom-[calc(100%+4px)]",
                              hover.centerPct > 72 ? "-translate-x-full" : hover.centerPct < 22 ? "translate-x-0" : "-translate-x-1/2",
                            )}
                            style={{ left: `${hover.centerPct}%` }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong className="text-xs font-bold text-tinta">
                                {hover.visita.visit_id} · {hover.visita.nom}
                              </strong>
                              <Estat to={ESTAT_VISITA[hover.visita.estat].to} className="text-[10.5px]">
                                {ESTAT_VISITA[hover.visita.estat].text}
                              </Estat>
                            </div>
                            <p className="tabular mt-1.5 text-[11.5px] text-tinta-2">
                              Finestra: {dataNum(hover.visita.finestra.inici, false)} – {dataNum(hover.visita.finestra.fi, false)}
                              {hover.visita.finestra.estimada ? " (estimada)" : ""}
                            </p>
                            <p className="tabular mt-1 text-[11.5px] font-semibold text-tinta">
                              {hover.visita.programats} de {hover.visita.total} activitats programades
                            </p>
                            {hover.visita.dies.length > 0 && (
                              <p className="tabular mt-1 text-[11px] text-ruta-fosc">
                                Cites: {hover.visita.dies.map((d) => dataNum(d, false)).join(", ")}
                              </p>
                            )}
                          </div>
                        )}
                      </span>

                      <span className="tabular text-right">
                        <span className="flex items-baseline justify-end gap-1 text-sm">
                          <span className={cx("font-bold", completa ? "text-valid" : "text-tinta")}>{prog}</span>
                          <span className="text-xs text-tinta-3">/ {p.activitats_total}</span>
                        </span>
                        <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
                          <span
                            className={cx(
                              "block h-full rounded-full transition-all",
                              completa ? "bg-valid" : prog > 0 ? "bg-pendent" : "bg-transparent",
                            )}
                            style={{ width: `${ratio}%` }}
                          />
                        </span>
                        <span className={cx("mt-1 block text-[11px] font-medium", completa ? "text-valid" : "text-pendent")}>
                          {completa ? "Agenda completa" : `${p.pendents_programar} sense cita`}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <Llegenda />
        </div>
      </div>
    </div>
  );
}

function Llegenda() {
  const items: EstatVisita[] = ["pendent", "parcialment_programada", "programada", "en_curs", "completada"];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-linia bg-paper-2/25 px-5 py-3 text-xs text-tinta-2">
      <span className="font-semibold text-tinta">Finestres de visita</span>
      {items.map((e) => (
        <span key={e} className="flex items-center gap-1.5">
          <span className={cx("inline-block h-3.5 w-6 rounded-[4px] border", BANDA[e])} />
          {ESTAT_VISITA[e].text}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2 w-2 rounded-full bg-ruta" /> Dia amb cites
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2 w-2 rotate-45 bg-ruta" /> Dia D0 confirmat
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
