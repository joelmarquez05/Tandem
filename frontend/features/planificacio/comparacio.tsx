"use client";

import { Codi, cx, Estat } from "@/components/ui";
import { dataHora, minuts } from "@/lib/format";
import type { Alternativa, Metriques } from "@/types/api";

interface Fila {
  etiqueta: string;
  valor: (m: Metriques) => React.ReactNode;
  /** Valor numèric per marcar la millor alternativa (menor és millor). */
  ordre?: (m: Metriques) => number;
  ajuda?: string;
}

const FILES: Fila[] = [
  { etiqueta: "Participants amb agenda", valor: (m) => `${m.participants_planificats} de ${m.participants_total}`, ordre: (m) => -m.participants_planificats },
  {
    etiqueta: "Activitats obligatòries dins de finestra",
    valor: (m) => `${m.obligatories_dins_finestra} de ${m.obligatories_total}`,
    ordre: (m) => m.obligatories_total - m.obligatories_dins_finestra,
  },
  { etiqueta: "Dies presencials", valor: (m) => m.dies_presencials, ordre: (m) => m.dies_presencials, ajuda: "Suma de dies que cada participant ha de venir" },
  { etiqueta: "Temps d'espera", valor: (m) => minuts(m.espera_min), ordre: (m) => m.espera_min, ajuda: "Temps entre activitats d'un mateix dia" },
  { etiqueta: "Desviació del D0 preferit", valor: (m) => `${m.desviacio_d0_dies} dies`, ordre: (m) => m.desviacio_d0_dies },
  { etiqueta: "Cites confirmades afectades", valor: (m) => m.cites_confirmades_canviades, ordre: (m) => m.cites_confirmades_canviades },
  { etiqueta: "Cites que es mouen", valor: (m) => m.cites_mogudes, ordre: (m) => m.cites_mogudes },
  { etiqueta: "Cites noves", valor: (m) => m.cites_noves },
  {
    etiqueta: "Altres participants afectats",
    valor: (m) => (m.altres_participants_afectats?.length ? m.altres_participants_afectats.join(", ") : "Cap"),
    ordre: (m) => m.altres_participants_afectats?.length ?? 0,
  },
  { etiqueta: "Recursos amb canvis", valor: (m) => m.recursos_afectats.length, ordre: (m) => m.recursos_afectats.length },
  { etiqueta: "Primera cita", valor: (m) => (m.primera_cita ? dataHora(m.primera_cita) : "—") },
  { etiqueta: "Temps de càlcul", valor: (m) => `${m.temps_calcul_s.toLocaleString("ca-ES")} s` },
];

export function motiuRecomanada(tipus: "planificacio" | "reprogramacio"): string {
  return tipus === "reprogramacio"
    ? "Afecta menys cites confirmades i, a igualtat, demana menys dies presencials."
    : "Demana menys dies presencials i, a igualtat, menys espera.";
}

export function Comparacio({
  alternatives,
  seleccionada,
  triar,
  recomanada,
}: {
  alternatives: Alternativa[];
  seleccionada: string | null;
  triar: (id: string) => void;
  recomanada: string | null;
}) {
  const valides = alternatives.filter((a) => a.estat !== "inviable");
  const millor = (f: Fila): number | null => {
    if (!f.ordre || valides.length < 2) return null;
    const vals = valides.map((a) => f.ordre!(a.metriques));
    const min = Math.min(...vals);
    return vals.every((v) => v === min) ? null : min;
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b border-linia align-bottom">
            <th className="w-64 px-5 py-3 text-left font-normal text-tinta-2">Indicador</th>
            {alternatives.map((a) => {
              const sel = seleccionada === a.id;
              return (
                <th key={a.id} className={cx("px-4 py-3 text-left font-normal", sel && "bg-ruta-clar/60")}>
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input type="radio" name="alternativa" checked={sel} onChange={() => triar(a.id)} className="mt-1 h-4 w-4 accent-[var(--color-ruta)]" />
                    <span>
                      <span className="block font-semibold text-tinta">{a.nom}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {a.id === recomanada && <Estat to="ruta">Recomanada</Estat>}
                        {a.estat === "parcial" && <Estat to="pendent">Parcial</Estat>}
                        {a.estat === "inviable" && <Estat to="conflicte">Sense agenda</Estat>}
                      </span>
                    </span>
                  </label>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {FILES.map((f) => {
            const best = millor(f);
            return (
              <tr key={f.etiqueta} className="border-b border-linia last:border-0">
                <th scope="row" className="px-5 py-2 text-left font-normal text-tinta-2">
                  {f.etiqueta}
                  {f.ajuda && <span className="block text-xs text-tinta-3">{f.ajuda}</span>}
                </th>
                {alternatives.map((a) => {
                  const esMillor = best !== null && a.estat !== "inviable" && f.ordre!(a.metriques) === best;
                  return (
                    <td key={a.id} className={cx("tabular px-4 py-2", seleccionada === a.id && "bg-ruta-clar/60", esMillor && "font-bold text-valid")}>
                      {a.estat === "inviable" && f.ordre ? <span className="text-tinta-3">—</span> : f.valor(a.metriques)}
                      {esMillor && <span className="sr-only"> (millor valor)</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-5 py-2.5 text-xs text-tinta-3">
        En verd, el millor valor de cada indicador. Les regles dures (<Codi>R01</Codi>–<Codi>R12</Codi>) es compleixen en totes les alternatives amb agenda.
      </p>
    </div>
  );
}
