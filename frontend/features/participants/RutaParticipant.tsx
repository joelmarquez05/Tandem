"use client";

import { cx } from "@/components/ui";
import { ESTAT_VISITA } from "@/lib/etiquetes";
import { dataLlarga, dataNum, diesEntre, mesCurt, parseData, sumaDies } from "@/lib/format";
import type { EstatVisita, Visita } from "@/types/api";

const COLOR: Record<EstatVisita, string> = {
  completada: "var(--color-valid)",
  en_curs: "var(--color-ruta)",
  programada: "var(--color-info)",
  proposada: "var(--color-pendent)",
  parcialment_programada: "var(--color-pendent)",
  pendent: "var(--color-tinta-3)",
};

/** Recorregut del participant: finestres de cada visita com a franges i dies programats com a parades. */
export function RutaParticipant({ visites, avui, onSelect, seleccionada }: { visites: Visita[]; avui: string | null; onSelect?: (id: string) => void; seleccionada?: string | null }) {
  if (!visites.length) return null;
  const inici = sumaDies(visites.reduce((m, v) => (v.finestra.inici < m ? v.finestra.inici : m), visites[0].finestra.inici), -4);
  const fi = sumaDies(visites.reduce((m, v) => (v.finestra.fi > m ? v.finestra.fi : m), visites[0].finestra.fi), 4);
  const total = Math.max(1, diesEntre(inici, fi));
  const pos = (d: string) => `${(diesEntre(inici, d) / total) * 100}%`;
  const amp = (a: string, b: string) => `${(Math.max(1, diesEntre(a, b) + 1) / total) * 100}%`;

  // Marques de mes
  const mesos: { data: string; text: string }[] = [];
  const d0 = parseData(inici);
  const cursor = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1));
  while (cursor.toISOString().slice(0, 10) <= fi) {
    mesos.push({ data: cursor.toISOString().slice(0, 10), text: mesCurt(cursor.getUTCMonth()) });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const avuiDins = avui && avui >= inici && avui <= fi;

  return (
    <div className="relative select-none" role="img" aria-label="Recorregut del participant per les visites del protocol">
      {/* Mesos */}
      <div className="relative h-5 text-xs text-tinta-3">
        {mesos.map((m) => (
          <span key={m.data} className="absolute -translate-x-1/2" style={{ left: pos(m.data) }}>
            {m.text}
          </span>
        ))}
      </div>
      <div className="relative h-[7.5rem]">
        {mesos.map((m) => (
          <span key={m.data} aria-hidden className="absolute bottom-0 top-0 w-px bg-linia" style={{ left: pos(m.data) }} />
        ))}
        {/* Finestres en dos carrils alterns perquè no es trepitgin */}
        {visites.map((v, i) => {
          const color = COLOR[v.estat];
          const sel = seleccionada === v.visit_id;
          return (
            <button
              key={v.visit_id}
              type="button"
              onClick={() => onSelect?.(v.visit_id)}
              title={`${v.nom}: finestra del ${dataNum(v.finestra.inici)} al ${dataNum(v.finestra.fi)}${v.finestra.estimada ? " (estimada)" : ""}`}
              className={cx("absolute flex h-7 items-center justify-center rounded-md border text-xs font-bold transition-[box-shadow]", sel && "ring-2 ring-offset-1")}
              style={{
                left: pos(v.finestra.inici),
                width: amp(v.finestra.inici, v.finestra.fi),
                top: i % 2 === 0 ? "0.5rem" : "2.4rem",
                borderColor: color,
                borderStyle: v.finestra.estimada ? "dashed" : "solid",
                background: `color-mix(in srgb, ${color} 12%, white)`,
                color,
                ["--tw-ring-color" as string]: color,
              }}
            >
              <span className="truncate px-1">{v.visit_id}</span>
            </button>
          );
        })}
        {/* Línia de ruta */}
        <div aria-hidden className="absolute left-0 right-0 top-[5.4rem] h-[3px] rounded bg-ruta-mig" />
        {visites.flatMap((v) =>
          v.dies.map((d) => (
            <span
              key={`${v.visit_id}-${d}`}
              title={`${v.nom}: ${dataLlarga(d)}`}
              className="absolute top-[5.4rem] h-3.5 w-3.5 -translate-x-1/2 -translate-y-[5.5px] rounded-full border-[2.5px] bg-white"
              style={{ left: pos(d), borderColor: COLOR[v.estat], background: v.estat === "completada" ? COLOR[v.estat] : "white" }}
            />
          )),
        )}
        {avuiDins && (
          <div aria-hidden className="absolute bottom-0 top-0 w-0 border-l-2 border-dashed border-conflicte" style={{ left: pos(avui!) }}>
            <span className="absolute bottom-0 left-1 whitespace-nowrap text-xs font-semibold text-conflicte">avui</span>
          </div>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-tinta-2">
        {(["completada", "en_curs", "programada", "parcialment_programada", "pendent"] as EstatVisita[]).map((e) => (
          <li key={e} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm border-2" style={{ borderColor: COLOR[e] }} />
            {ESTAT_VISITA[e].text}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-4 rounded-sm border-2 border-dashed border-tinta-3" />
          Finestra estimada (sense D0 fix)
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded-full border-2 border-tinta-3 bg-white" />
          Dia amb activitats
        </li>
      </ul>
    </div>
  );
}
