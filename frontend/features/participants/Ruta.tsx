"use client";

import { ESTAT_VISITA } from "@/lib/etiquetes";
import { dataNum, diesEntre } from "@/lib/format";
import type { Visita } from "@/types/api";
import { rangDies } from "./format";
import s from "./participants.module.css";

/** Dia que representa cada visita: el primer dia programat o, si no en té, l'inici de la finestra. */
function referencia(v: Visita): string {
  return v.dies[0] ?? v.finestra.inici;
}

/** On cau avui sobre la via, de 0 (primera visita) a 1 (darrera). */
function posicioAvui(visites: Visita[], avui: string): number {
  const refs = visites.map(referencia);
  const n = refs.length;
  if (n < 2 || avui <= refs[0]) return 0;
  if (avui >= refs[n - 1]) return 1;
  for (let i = 0; i < n - 1; i++) {
    if (avui < refs[i + 1]) {
      const tram = Math.max(1, diesEntre(refs[i], refs[i + 1]));
      return (i + diesEntre(refs[i], avui) / tram) / (n - 1);
    }
  }
  return 1;
}

/** Recorregut del participant com una línia amb una parada per visita. */
export function RutaVisites({
  visites,
  actual,
  avui,
  oberta,
  onSelect,
}: {
  visites: Visita[];
  actual: string | null;
  avui: string | null;
  oberta: (id: string) => boolean;
  onSelect: (id: string) => void;
}) {
  const n = visites.length;
  if (!n) return null;
  const pos = avui ? posicioAvui(visites, avui) : null;
  const esquerra = (x: number) => `calc(100% / ${n} / 2 + (100% - 100% / ${n}) * ${x})`;
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div className={s.ruta} style={{ "--n": n } as React.CSSProperties}>
        <div className={s.via} aria-hidden>
          <div className={s.viaFeta} style={{ width: `${(pos ?? 0) * 100}%` }} />
        </div>
        {pos != null && (
          <span className={s.avui} style={{ left: esquerra(pos) }} aria-hidden>
            Avui
          </span>
        )}
        <ol className={s.estacions} aria-label="Visites del protocol">
          {visites.map((v) => (
            <li key={v.visit_id}>
              <button
                type="button"
                className={s.estacio}
                aria-pressed={oberta(v.visit_id)}
                onClick={() => onSelect(v.visit_id)}
                title={`Finestra del ${dataNum(v.finestra.inici)} al ${dataNum(v.finestra.fi)}${v.finestra.estimada ? " (estimada)" : ""}`}
              >
                <span className={s.bola} data-estat={v.estat} data-actual={v.visit_id === actual || undefined} aria-hidden>
                  {v.visit_id}
                </span>
                <span className={s.nomEstacio}>{v.nom}</span>
                <span className={s.dataEstacio}>{rangDies(v.dies) ?? "Sense data"}</span>
                <span className="sr-only">, {ESTAT_VISITA[v.estat].text.toLowerCase()}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Llegenda mínima dels colors de les parades. */
export function LlegendaRuta() {
  const items: { estat: Visita["estat"]; text: string }[] = [
    { estat: "completada", text: "Feta" },
    { estat: "programada", text: "Amb cita" },
    { estat: "parcialment_programada", text: "Incompleta" },
    { estat: "pendent", text: "Sense cita" },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-tinta-2">
      {items.map((i) => (
        <li key={i.estat} className="flex items-center gap-1.5">
          <span className={`${s.bola} ${s.bolaLlegenda}`} data-estat={i.estat} aria-hidden />
          {i.text}
        </li>
      ))}
    </ul>
  );
}
