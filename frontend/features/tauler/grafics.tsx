"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Carregant, Panell, cx } from "@/components/ui";
import { useApi } from "@/lib/api";
import { capitalitza, mesCurt, mesLlarg, plural } from "@/lib/format";
import type { ParticipantResum } from "@/types/api";

interface MesCarrega {
  mes: string;
  programat_min: number;
  pendent_min: number;
  oferta_min: number;
  ratio: number | null;
}

interface CapacitatResposta {
  mensual?: Record<string, MesCarrega[]>;
}

const ETIQUETA_GRUP: Record<string, string> = {
  TOTS: "Tots",
  NEU: "Neurologia",
  ENF: "Infermeria",
  NPS: "Neuropsicologia",
  RM: "RM",
  PET: "PET",
};

function horesCurtes(min: number): string {
  const h = min / 60;
  if (h === 0) return "0 h";
  if (h < 10) return `${h.toLocaleString("ca-ES", { maximumFractionDigits: 1 })} h`;
  return `${Math.round(h)} h`;
}

function etiquetaMes(ym: string, llarg = false): string {
  const m = Number(ym.slice(5, 7)) - 1;
  return llarg ? capitalitza(mesLlarg(m)) : mesCurt(m);
}

export function GraficsTauler({ participants }: { participants: ParticipantResum[] }) {
  return (
    <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[1.58fr_1fr]">
      <CarregaMensual />
      <DonutEstat participants={participants} />
    </div>
  );
}

/** Gràfic de barres mensual: càrrega programada + pendent vs. capacitat lliure del protocol. */
function CarregaMensual() {
  const { data } = useApi<CapacitatResposta>("/api/capacitat");
  const [grup, setGrup] = useState<string>("TOTS");
  const [mesHover, setMesHover] = useState<string | null>(null);

  const grups = useMemo(() => {
    const keys = Object.keys(data?.mensual ?? {});
    return keys.length ? keys : ["TOTS"];
  }, [data]);

  const grupActiu = grups.includes(grup) ? grup : "TOTS";
  const serie = useMemo(() => data?.mensual?.[grupActiu] ?? [], [data, grupActiu]);

  const { maxMin, ticks, pic, totalProg, totalPend } = useMemo(() => {
    const totals = serie.map((r) => r.programat_min + r.pendent_min);
    const rawMax = Math.max(60, ...totals);
    const rawHours = rawMax / 60;
    const stepH = rawHours <= 12 ? 3 : rawHours <= 24 ? 6 : rawHours <= 60 ? 15 : rawHours <= 120 ? 30 : 50;
    const topH = Math.ceil(rawHours / stepH) * stepH;
    const ts = [0, 1, 2, 3, 4].map((i) => Math.round((topH * i) / 4));
    const picRow = serie.reduce<MesCarrega | null>(
      (best, cur) => (!best || cur.programat_min + cur.pendent_min > best.programat_min + best.pendent_min ? cur : best),
      null,
    );
    return {
      maxMin: topH * 60,
      ticks: ts,
      pic: picRow,
      totalProg: serie.reduce((a, r) => a + r.programat_min, 0),
      totalPend: serie.reduce((a, r) => a + r.pendent_min, 0),
    };
  }, [serie]);

  const hoverRow = serie.find((r) => r.mes === mesHover) ?? null;

  return (
    <Panell
      titol="Càrrega mensual prevista i programada"
      accio={
        <Link href="/capacitat" className="text-sm font-semibold text-ruta hover:underline">
          Anàlisi de capacitat
        </Link>
      }
    >
      {!data ? (
        <Carregant />
      ) : !serie.length ? (
        <p className="px-5 py-10 text-sm text-tinta-2">Encara no hi ha dades mensuals disponibles.</p>
      ) : (
        <div className="px-5 py-4">
          {/* Selector de servei / grup */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar per grup de recursos">
              {grups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrup(g)}
                  aria-pressed={grupActiu === g}
                  className={cx(
                    "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                    grupActiu === g
                      ? "bg-tinta text-white"
                      : "bg-paper-2/80 text-tinta-2 hover:bg-paper-2 hover:text-tinta",
                  )}
                >
                  {ETIQUETA_GRUP[g] ?? g}
                </button>
              ))}
            </div>
            {pic && pic.programat_min + pic.pendent_min > 0 && (
              <span className="tabular text-xs text-tinta-2">
                Pic previst: <strong className="font-bold text-tinta">{etiquetaMes(pic.mes, true)}</strong> (
                {horesCurtes(pic.programat_min + pic.pendent_min)})
              </span>
            )}
          </div>

          {/* Àrea del gràfic de barres */}
          <div className="relative" onMouseLeave={() => setMesHover(null)}>
            <div className="grid grid-cols-[2.75rem_1fr] gap-3">
              {/* Eix Y */}
              <div className="flex h-52 flex-col-reverse justify-between pb-6 text-right text-[11px] font-medium text-tinta-3 tabular">
                {ticks.map((h) => (
                  <span key={h}>{h} h</span>
                ))}
              </div>

              {/* Columnes mensuals */}
              <div className="relative flex h-52 flex-col">
                {/* Línies horitzontals de referència */}
                <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col-reverse justify-between" aria-hidden="true">
                  {ticks.map((h) => (
                    <span key={h} className="block border-t border-dashed border-linia/90 first:border-solid first:border-linia-forta/60" />
                  ))}
                </div>

                {/* Barres */}
                <div className="relative z-10 grid flex-1 items-end gap-2 pb-6 sm:gap-3" style={{ gridTemplateColumns: `repeat(${serie.length}, minmax(0, 1fr))` }}>
                  {serie.map((row) => {
                    const tot = row.programat_min + row.pendent_min;
                    const totPct = maxMin > 0 ? Math.min(100, (tot / maxMin) * 100) : 0;
                    const progPctOfBar = tot > 0 ? (row.programat_min / tot) * 100 : 0;
                    const pendPctOfBar = tot > 0 ? (row.pendent_min / tot) * 100 : 0;
                    const pctCap = row.ratio != null ? Math.round(row.ratio * 100) : null;
                    const risc = pctCap != null && pctCap >= 70;
                    const actiu = mesHover === row.mes;

                    return (
                      <div
                        key={row.mes}
                        onMouseEnter={() => setMesHover(row.mes)}
                        className="group relative flex h-full flex-col items-center justify-end"
                      >
                        {/* Etiqueta de càrrega a sobre la barra */}
                        <span
                          className={cx(
                            "tabular mb-1.5 text-[11px] font-bold transition-colors",
                            risc ? "text-conflicte" : actiu ? "text-ruta" : "text-tinta-2",
                          )}
                        >
                          {tot > 0 ? horesCurtes(tot) : "—"}
                        </span>

                        {/* Barra apilada */}
                        <div className="flex h-[calc(100%-1.5rem)] w-full max-w-[44px] items-end justify-center">
                          <div
                            className={cx(
                              "flex w-full flex-col-reverse overflow-hidden rounded-t-[8px] transition-all duration-300",
                              actiu && "ring-2 ring-ruta/45 shadow-sm",
                            )}
                            style={{ height: tot > 0 ? `${Math.max(4, totPct)}%` : "0%" }}
                          >
                            {row.programat_min > 0 && (
                              <span
                                className="block w-full bg-ruta transition-all duration-300"
                                style={{ height: `${progPctOfBar}%` }}
                              />
                            )}
                            {row.pendent_min > 0 && (
                              <span
                                className="block w-full transition-all duration-300"
                                style={{
                                  height: `${pendPctOfBar}%`,
                                  background:
                                    "repeating-linear-gradient(135deg, #bc70d3 0 6px, #c986de 6px 12px)",
                                }}
                              />
                            )}
                          </div>
                        </div>

                        {/* Mes a l'eix X */}
                        <span className={cx("absolute -bottom-6 text-xs font-semibold", actiu ? "text-tinta" : "text-tinta-2")}>
                          {etiquetaMes(row.mes)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Franja informativa al passar el ratolí (o resum global) */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[11px] bg-paper-2/65 px-3.5 py-2.5 text-xs">
              {hoverRow ? (
                <>
                  <span className="font-bold text-tinta">
                    {etiquetaMes(hoverRow.mes, true)} {hoverRow.mes.slice(0, 4)}
                  </span>
                  <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-tinta-2">
                    <span>
                      Programat: <strong className="font-bold text-ruta-fosc">{horesCurtes(hoverRow.programat_min)}</strong>
                    </span>
                    <span>
                      Pendent: <strong className="font-bold text-tinta">{horesCurtes(hoverRow.pendent_min)}</strong>
                    </span>
                    <span>
                      Capacitat: <strong className="font-bold text-tinta">{horesCurtes(hoverRow.oferta_min)}</strong>
                      {hoverRow.ratio != null && (
                        <span className={cx("ml-1 font-bold", hoverRow.ratio >= 0.7 ? "text-conflicte" : "text-tinta-3")}>
                          ({Math.round(hoverRow.ratio * 100)} %)
                        </span>
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-tinta-2">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="h-2.5 w-2.5 rounded-[3px] bg-ruta" />
                      Programades ({horesCurtes(totalProg)})
                    </span>
                    <span className="flex items-center gap-1.5 font-medium">
                      <span
                        className="h-2.5 w-2.5 rounded-[3px]"
                        style={{ background: "repeating-linear-gradient(135deg, #bc70d3 0 3px, #c986de 3px 6px)" }}
                      />
                      Pendents de programar ({horesCurtes(totalPend)})
                    </span>
                  </div>
                  <span className="text-tinta-3">Passa el ratolí per cada mes per veure el detall</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Panell>
  );
}

interface SegmentDonut {
  id: string;
  label: string;
  count: number;
  color: string;
}

/** Gràfic donut d'estat global de l'assaig (inspirat en el tauler real de Sant Pau). */
function DonutEstat({ participants }: { participants: ParticipantResum[] }) {
  const [mode, setMode] = useState<"visites" | "activitats">("visites");
  const [actiu, setActiu] = useState<string | null>(null);

  const { segments, total, percentComplet, etiquetaCentre } = useMemo(() => {
    if (mode === "visites") {
      const totes = participants.flatMap((p) => p.visites);
      const comp = totes.filter((v) => v.estat === "completada").length;
      const curs = totes.filter((v) => v.estat === "en_curs").length;
      const prog = totes.filter((v) => v.estat === "programada").length;
      const parc = totes.filter((v) => v.estat === "parcialment_programada" || v.estat === "proposada").length;
      const pend = totes.filter((v) => v.estat === "pendent").length;
      const segs: SegmentDonut[] = [
        { id: "completada", label: "Completades", count: comp, color: "var(--color-valid)" },
        { id: "en_curs", label: "En curs", count: curs, color: "var(--color-turquesa)" },
        { id: "programada", label: "Programades", count: prog, color: "var(--color-ruta)" },
        { id: "parcial", label: "Parcials", count: parc, color: "var(--color-pendent)" },
        { id: "pendent", label: "Pendents", count: pend, color: "#d5d0d7" },
      ];
      const tot = totes.length;
      const cob = comp + curs + prog;
      return {
        segments: segs,
        total: tot,
        percentComplet: tot > 0 ? Math.round((cob / tot) * 100) : 0,
        etiquetaCentre: `${cob} de ${tot} ${plural(tot, "visita", "visites").split(" ")[1]}`,
      };
    }

    const totalAct = participants.reduce((a, p) => a + p.activitats_total, 0);
    const pendAct = participants.reduce((a, p) => a + p.pendents_programar, 0);
    const compAct = participants.reduce(
      (a, p) => a + p.visites.filter((v) => v.estat === "completada").reduce((s, v) => s + v.total, 0),
      0,
    );
    const progAct = Math.max(0, totalAct - pendAct - compAct);
    const cobertes = compAct + progAct;
    const segs: SegmentDonut[] = [
      { id: "completades", label: "Completades", count: compAct, color: "var(--color-valid)" },
      { id: "programades", label: "Programades", count: progAct, color: "var(--color-ruta)" },
      { id: "pendents", label: "Pendents de cita", count: pendAct, color: "#d5d0d7" },
    ];
    return {
      segments: segs,
      total: totalAct,
      percentComplet: totalAct > 0 ? Math.round((cobertes / totalAct) * 100) : 0,
      etiquetaCentre: `${cobertes} de ${totalAct} activitats`,
    };
  }, [participants, mode]);

  // Geometria del donut SVG
  const r = 74;
  const C = 2 * Math.PI * r;
  const segmentsVisibles = segments.filter((s) => s.count > 0);
  const arcs = segmentsVisibles.reduce<{ seg: SegmentDonut; len: number; offset: number }[]>((acc, seg) => {
    const len = total > 0 ? (seg.count / total) * C : 0;
    const prev = acc.at(-1);
    const offset = prev ? prev.offset + prev.len : 0;
    acc.push({ seg, len, offset });
    return acc;
  }, []);

  const segActiu = segments.find((s) => s.id === actiu) ?? null;
  const valorCentre = segActiu
    ? `${total > 0 ? Math.round((segActiu.count / total) * 100) : 0} %`
    : `${percentComplet} %`;
  const subCentre = segActiu ? `${segActiu.count} ${segActiu.label.toLowerCase()}` : etiquetaCentre;

  return (
    <Panell
      className="flex flex-col"
      titol="Estat de l'assaig"
      accio={
        <div className="inline-flex rounded-full bg-paper-2 p-0.5 text-xs font-semibold" role="group" aria-label="Tipus de resum">
          <button
            type="button"
            onClick={() => {
              setMode("visites");
              setActiu(null);
            }}
            aria-pressed={mode === "visites"}
            className={cx(
              "rounded-full px-2.5 py-1 transition-colors",
              mode === "visites" ? "bg-superficie text-tinta shadow-xs" : "text-tinta-2 hover:text-tinta",
            )}
          >
            Visites
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("activitats");
              setActiu(null);
            }}
            aria-pressed={mode === "activitats"}
            className={cx(
              "rounded-full px-2.5 py-1 transition-colors",
              mode === "activitats" ? "bg-superficie text-tinta shadow-xs" : "text-tinta-2 hover:text-tinta",
            )}
          >
            Activitats
          </button>
        </div>
      }
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-6 sm:flex-row lg:flex-col xl:flex-row">
        {/* Donut SVG */}
        <div className="relative grid h-48 w-48 shrink-0 place-items-center" onMouseLeave={() => setActiu(null)}>
          <svg viewBox="0 0 188 188" className="h-full w-full -rotate-90" role="img" aria-label={`Estat de l'assaig: ${percentComplet} %`}>
            <circle cx="94" cy="94" r={r} fill="none" stroke="var(--color-paper-2)" strokeWidth="22" />
            {arcs.map(({ seg, len, offset }) => {
              const gap = segmentsVisibles.length > 1 ? Math.min(3, len * 0.25) : 0;
              const isHover = actiu === seg.id;
              return (
                <circle
                  key={seg.id}
                  cx="94"
                  cy="94"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHover ? 26 : 22}
                  strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
                  strokeDashoffset={-offset}
                  className="cursor-pointer transition-all duration-300"
                  onMouseEnter={() => setActiu(seg.id)}
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
            <strong className="tabular text-3xl font-bold tracking-tight text-tinta">{valorCentre}</strong>
            <span className="mt-1 text-xs font-medium leading-tight text-tinta-2">{subCentre}</span>
          </div>
        </div>

        {/* Llegenda amb xifres */}
        <ul className="w-full min-w-0 flex-1 space-y-2 text-sm">
          {segments.map((s) => {
            const pct = total > 0 ? Math.round((s.count / total) * 100) : 0;
            const isHover = actiu === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onMouseEnter={() => setActiu(s.id)}
                  onMouseLeave={() => setActiu(null)}
                  className={cx(
                    "flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-left transition-colors",
                    isHover ? "bg-paper-2/90" : "hover:bg-paper-2/50",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="truncate font-medium text-tinta">{s.label}</span>
                  </span>
                  <span className="tabular shrink-0 text-xs">
                    <strong className="font-bold text-tinta">{s.count}</strong>
                    <span className="ml-1.5 text-tinta-3">{pct} %</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Panell>
  );
}
