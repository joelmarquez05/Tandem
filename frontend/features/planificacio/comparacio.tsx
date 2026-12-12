"use client";

import { Codi, cx, Estat } from "@/components/ui";
import { dataHora, hores, minuts } from "@/lib/format";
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

/* --- Tria visual: les alternatives com a targetes amb 3 indicadors clau ----------------------- */
interface Clau {
  etiqueta: string;
  valor: (m: Metriques) => React.ReactNode;
  ordre: (m: Metriques) => number;
}

const CLAUS: Record<"planificacio" | "reprogramacio", Clau[]> = {
  planificacio: [
    { etiqueta: "Dies presencials", valor: (m) => m.dies_presencials, ordre: (m) => m.dies_presencials },
    { etiqueta: "Espera", valor: (m) => hores(m.espera_min), ordre: (m) => m.espera_min },
    { etiqueta: "Desviació del D0", valor: (m) => `${m.desviacio_d0_dies} d`, ordre: (m) => m.desviacio_d0_dies },
  ],
  reprogramacio: [
    { etiqueta: "Confirmades que es mouen", valor: (m) => m.cites_confirmades_canviades, ordre: (m) => m.cites_confirmades_canviades },
    { etiqueta: "Cites que es mouen", valor: (m) => m.cites_mogudes, ordre: (m) => m.cites_mogudes },
    { etiqueta: "Dies presencials", valor: (m) => m.dies_presencials, ordre: (m) => m.dies_presencials },
  ],
};

export function TriaAlternatives({
  alternatives,
  tipus,
  seleccionada,
  triar,
  recomanada,
}: {
  alternatives: Alternativa[];
  tipus: "planificacio" | "reprogramacio";
  seleccionada: string | null;
  triar: (id: string) => void;
  recomanada: string | null;
}) {
  const valides = alternatives.filter((a) => a.estat !== "inviable");
  const claus = CLAUS[tipus];
  const millor = claus.map((c) => {
    if (valides.length < 2) return null;
    const vals = valides.map((a) => c.ordre(a.metriques));
    const min = Math.min(...vals);
    return vals.every((v) => v === min) ? null : min;
  });
  return (
    <fieldset>
      <legend className="sr-only">Alternatives</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13.5rem,1fr))] gap-3">
        {alternatives.map((a) => {
          const sel = seleccionada === a.id;
          const inviable = a.estat === "inviable";
          return (
            <label
              key={a.id}
              className={cx(
                "relative flex cursor-pointer flex-col rounded-[15px] border-2 bg-superficie p-4 transition-colors",
                sel ? "border-ruta shadow-[0_6px_24px_rgba(75,92,224,0.16)]" : "border-transparent outline outline-1 outline-linia hover:outline-linia-forta",
                inviable && "opacity-70",
              )}
            >
              <input type="radio" name="alternativa" checked={sel} onChange={() => triar(a.id)} className="sr-only" />
              <span className="flex items-start justify-between gap-2">
                <span className="font-bold leading-snug tracking-tight">{a.nom}</span>
                <span aria-hidden="true" className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", sel ? "border-ruta bg-ruta" : "border-linia-forta")}>
                  {sel && <span className="h-2 w-2 rounded-full bg-white" />}
                </span>
              </span>
              <span className="mt-1.5 flex min-h-6 flex-wrap gap-1.5">
                {a.id === recomanada && <Estat to="ruta">Recomanada</Estat>}
                {a.estat === "parcial" && <Estat to="pendent">Parcial</Estat>}
                {inviable && <Estat to="conflicte">Sense agenda</Estat>}
              </span>
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-linia pt-3">
                {claus.map((c, i) => {
                  const best = !inviable && millor[i] !== null && c.ordre(a.metriques) === millor[i];
                  return (
                    <div key={c.etiqueta} className="min-w-0">
                      <dt className="text-[0.72rem] leading-tight text-tinta-2">{c.etiqueta}</dt>
                      <dd className={cx("tabular mt-1 text-xl font-semibold tracking-tight", best && "text-valid")}>
                        {inviable ? <span className="text-tinta-3">—</span> : c.valor(a.metriques)}
                        {best && <span className="sr-only"> (millor valor)</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {!inviable && a.metriques.participants_planificats < a.metriques.participants_total && (
                <span className="mt-2 text-xs font-semibold text-pendent">
                  {a.metriques.participants_planificats} de {a.metriques.participants_total} participants amb agenda
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
