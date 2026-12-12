"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Buit, Capcalera, Carregant, Codi, ErrorCaixa, Estat, Panell, cx } from "@/components/ui";
import { useApi } from "@/lib/api";
import { FASE } from "@/lib/etiquetes";
import { dataCurta, dataNum, hora } from "@/lib/format";
import type { Fase, ParticipantResum } from "@/types/api";

type Filtre = "totes" | Fase;

export default function ParticipantsPage() {
  const { data, error, isLoading } = useApi<ParticipantResum[]>("/api/participants");
  const [filtre, setFiltre] = useState<Filtre>("totes");

  const comptes = useMemo(() => {
    const c: Partial<Record<Fase, number>> = {};
    for (const p of data ?? []) c[p.fase] = (c[p.fase] ?? 0) + 1;
    return c;
  }, [data]);
  const files = (data ?? []).filter((p) => filtre === "totes" || p.fase === filtre);
  const opcions: Filtre[] = ["totes", ...(Object.keys(FASE) as Fase[]).filter((f) => comptes[f])];

  return (
    <>
      <Capcalera
        titol="Participants"
        subtitol="On és cada participant dins del protocol i què li falta per programar."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar per fase">
        {opcions.map((f) => (
          <button
            key={f}
            onClick={() => setFiltre(f)}
            aria-pressed={filtre === f}
            className={cx(
              "rounded-full border px-3 py-1 text-sm font-semibold",
              filtre === f ? "border-ruta bg-ruta text-white" : "border-linia-forta bg-superficie text-tinta-2 hover:border-tinta-3",
            )}
          >
            {f === "totes" ? "Totes les fases" : FASE[f].text}
            <span className="tabular ml-1.5 opacity-75">{f === "totes" ? (data?.length ?? 0) : comptes[f]}</span>
          </button>
        ))}
      </div>
      <ErrorCaixa error={error} className="mb-4" />
      <Panell>
        {isLoading && !data ? (
          <Carregant />
        ) : !files.length ? (
          <Buit titol="Cap participant en aquesta fase" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="border-b border-linia text-left text-tinta-2">
                  <th className="px-5 py-2.5 font-semibold">Participant</th>
                  <th className="px-3 py-2.5 font-semibold">Fase</th>
                  <th className="px-3 py-2.5 font-semibold">Visita actual</th>
                  <th className="px-3 py-2.5 font-semibold">D0</th>
                  <th className="px-3 py-2.5 font-semibold">Activitats programades</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Dies presencials</th>
                  <th className="px-5 py-2.5 font-semibold">Propera cita</th>
                </tr>
              </thead>
              <tbody>
                {files.map((p) => {
                  const prog = p.activitats_total - p.pendents_programar;
                  const visita = p.visites.find((v) => v.visit_id === p.visita_actual);
                  return (
                    <tr key={p.id} className="border-b border-linia last:border-0 hover:bg-paper">
                      <td className="px-5 py-3">
                        <Link href={`/participants/${p.id}`} className="font-bold text-ruta hover:underline">
                          {p.id}
                        </Link>
                      </td>
                      <td className="px-3 py-3">
                        <Estat to={FASE[p.fase].to}>{FASE[p.fase].text}</Estat>
                      </td>
                      <td className="px-3 py-3">{visita ? visita.nom : <span className="text-tinta-3">Cap</span>}</td>
                      <td className="tabular px-3 py-3">
                        {p.d0 ? (
                          dataNum(p.d0)
                        ) : (
                          <span className="text-tinta-2" title="Encara no hi ha administració basal programada">
                            preferit {dataNum(p.d0_preferit, false)} <span className="text-xs text-tinta-3">(estimat)</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Progres fet={prog} total={p.activitats_total} />
                      </td>
                      <td className="tabular px-3 py-3 text-right">{p.dies_presencials || "—"}</td>
                      <td className="px-5 py-3">
                        {p.propera_cita ? (
                          <span>
                            <span className="tabular font-semibold">
                              {dataCurta(p.propera_cita.inici)} {hora(p.propera_cita.inici)}
                            </span>{" "}
                            <span className="text-tinta-2">
                              <Codi>{p.propera_cita.activity_id}</Codi> {p.propera_cita.visit_id}
                            </span>
                          </span>
                        ) : (
                          <span className="text-tinta-3">Sense cites</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panell>
    </>
  );
}

function Progres({ fet, total }: { fet: number; total: number }) {
  const pct = total ? fet / total : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-paper-2" aria-hidden>
        <div className={cx("h-full rounded-full", pct >= 1 ? "bg-valid" : "bg-ruta")} style={{ width: `${pct * 100}%` }} />
      </div>
      <span className="tabular text-tinta-2">
        {fet} de {total}
        {total - fet > 0 && <span className="ml-2 font-semibold text-pendent">{total - fet} pendents</span>}
      </span>
    </div>
  );
}
