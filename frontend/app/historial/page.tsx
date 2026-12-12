"use client";

import { useMemo, useState } from "react";
import { useApi } from "@/lib/api";
import { capitalitza, dataAmbDia, hora } from "@/lib/format";
import type { EntradaHistorial } from "@/types/api";
import { Buit, Capcalera, Carregant, controlCls, Estat, Panell } from "@/components/ui";

const VALIDACIO = {
  no_requerida: null,
  pendent: { text: "Pendent de validar", to: "pendent" as const },
  validada: { text: "Validada", to: "valid" as const },
  rebutjada: { text: "Rebutjada", to: "conflicte" as const },
};

export default function PaginaHistorial() {
  const { data } = useApi<EntradaHistorial[]>("/api/historial?limit=500");
  const [cerca, setCerca] = useState("");
  const [accio, setAccio] = useState("");
  const accions = useMemo(() => [...new Set((data ?? []).map((h) => h.accio))].sort(), [data]);
  const items = (data ?? []).filter(
    (h) => (!accio || h.accio === accio) && (!cerca || `${h.descripcio} ${h.entitat} ${h.actor} ${h.motiu}`.toLowerCase().includes(cerca.toLowerCase())),
  );
  const perDia = items.reduce<Record<string, EntradaHistorial[]>>((acc, h) => {
    (acc[h.at.slice(0, 10)] ??= []).push(h);
    return acc;
  }, {});

  return (
    <>
      <Capcalera
        titol="Historial de canvis"
        subtitol="Cada canvi de planificació, incidència i validació queda registrat amb qui l'ha fet, quan i per què. Les dates són les de la simulació."
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-full max-w-sm">
          <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca per participant, recurs o motiu" className={controlCls} aria-label="Cerca" />
        </div>
        <div className="w-56">
        <select value={accio} onChange={(e) => setAccio(e.target.value)} className={controlCls} aria-label="Tipus d'acció">
          <option value="">Totes les accions</option>
          {accions.map((a) => (
            <option key={a} value={a}>
              {capitalitza(a.replaceAll("_", " "))}
            </option>
          ))}
        </select>
        </div>
      </div>
      <Panell>
        {!data ? (
          <Carregant />
        ) : !items.length ? (
          <Buit titol="Cap canvi registrat">Quan es validi una planificació o es gestioni una incidència, apareixerà aquí.</Buit>
        ) : (
          Object.entries(perDia).map(([dia, hs]) => (
            <div key={dia}>
              <p className="border-t border-linia bg-paper px-5 py-1.5 text-xs font-semibold text-tinta-2 first:border-t-0">{capitalitza(dataAmbDia(dia, true))}</p>
              <ol>
                {hs.map((h) => {
                  const v = VALIDACIO[h.validacio];
                  return (
                    <li key={h.id} className="grid grid-cols-[3.5rem_1fr] gap-4 border-t border-linia px-5 py-3 sm:grid-cols-[3.5rem_1fr_auto]">
                      <span className="tabular pt-0.5 text-sm text-tinta-3">{hora(h.at)}</span>
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-semibold">{h.actor}</span> <span className="text-tinta-2">({h.rol})</span>
                        </p>
                        <p className="mt-0.5 text-sm">{h.descripcio}</p>
                        {h.motiu && <p className="mt-1 text-sm text-tinta-2">Motiu: {h.motiu}</p>}
                        <p className="mt-1 text-xs text-tinta-3">{h.entitat}</p>
                      </div>
                      {v && (
                        <span className="col-start-2 sm:col-start-auto">
                          <Estat to={v.to}>{v.text}</Estat>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))
        )}
      </Panell>
    </>
  );
}
