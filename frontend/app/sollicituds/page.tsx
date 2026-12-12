"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boto, Buit, Capcalera, Carregant, ErrorCaixa, Estat, Panell } from "@/components/ui";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { dataCurta, dataHora, hora } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Incidencia, Sollicitud } from "@/types/api";

const TIPUS: Record<Sollicitud["tipus"], string> = {
  canvi: "Vol canviar la cita",
  no_puc_venir: "No pot venir",
  consulta: "Consulta",
};

const ESTAT: Record<Sollicitud["estat"], { text: string; to: "pendent" | "info" | "valid" }> = {
  pendent: { text: "Pendent", to: "pendent" },
  en_gestio: { text: "En gestió", to: "info" },
  resolta: { text: "Resolta", to: "valid" },
};

export default function SollicitudsPage() {
  const router = useRouter();
  const { identitat } = useIdentitat();
  const coord = identitat.rol === "coordinacio";
  const { data, error } = useApi<Sollicitud[]>("/api/sollicituds", { refreshInterval: 5000 });
  const [fent, setFent] = useState<string | null>(null);
  const [errAccio, setErrAccio] = useState<unknown>(null);

  async function gestionar(id: string) {
    setFent(id);
    setErrAccio(null);
    try {
      const inc = await apiSend<Incidencia>("POST", `/api/sollicituds/${id}/gestionar`, { abast: "dia" });
      refrescarTot();
      router.push(`/incidencies/${inc.id}`);
    } catch (e) {
      setErrAccio(e);
      setFent(null);
    }
  }

  const pendents = (data ?? []).filter((s) => s.estat === "pendent");
  const altres = (data ?? []).filter((s) => s.estat !== "pendent");

  return (
    <>
      <Capcalera
        titol="Sol·licituds de canvi"
        subtitol="Peticions que els participants envien des del seu portal. La cita original es manté fins que coordinació valida una alternativa, així ningú es queda sense cita."
      />
      <ErrorCaixa error={errAccio} className="mb-4" />
      {error ? (
        <ErrorCaixa error={error} />
      ) : !data ? (
        <Carregant />
      ) : (
        <div className="space-y-6">
          <Panell titol={`Per gestionar${pendents.length ? ` (${pendents.length})` : ""}`}>
            {pendents.length === 0 ? (
              <Buit titol="No hi ha sol·licituds pendents">Quan un participant demani un canvi des del portal, apareixerà aquí.</Buit>
            ) : (
              <Llista items={pendents} coord={coord} fent={fent} gestionar={gestionar} />
            )}
          </Panell>
          {altres.length > 0 && (
            <Panell titol="Gestionades">
              <Llista items={altres} coord={false} fent={null} gestionar={gestionar} />
            </Panell>
          )}
        </div>
      )}
    </>
  );
}

function Llista({ items, coord, fent, gestionar }: { items: Sollicitud[]; coord: boolean; fent: string | null; gestionar: (id: string) => void }) {
  return (
    <ul className="divide-y divide-linia">
      {items.map((s) => (
        <li key={s.id} className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href={`/participants/${s.participant_id}`} className="font-semibold hover:underline">
                {s.participant_id}
              </Link>
              <span className="text-sm text-tinta-2">{TIPUS[s.tipus]}</span>
              <Estat to={ESTAT[s.estat].to}>{ESTAT[s.estat].text}</Estat>
            </p>
            {s.cita && (
              <p className="text-sm">
                Cita: <span className="font-semibold">{s.cita.activitat_nom ?? s.cita.activity_id}</span>,{" "}
                <span className="tabular">
                  {dataCurta(s.cita.inici)} a les {hora(s.cita.inici)}
                </span>
              </p>
            )}
            {s.motiu && <p className="max-w-prose text-sm text-tinta-2">«{s.motiu}»</p>}
            {s.preferencia && <p className="text-sm text-tinta-2">Preferència: {s.preferencia}</p>}
            <p className="tabular text-xs text-tinta-3">Rebuda el {dataHora(s.creat_at)}</p>
          </div>
          <div className="flex items-center gap-3">
            {s.incident_id && (
              <Link href={`/incidencies/${s.incident_id}`} className="text-sm font-semibold text-ruta hover:underline">
                Veure la incidència
              </Link>
            )}
            {coord && s.estat === "pendent" && (
              <Boto mida="sm" variant="principal" carregant={fent === s.id} disabled={!!fent} onClick={() => gestionar(s.id)}>
                Buscar alternatives
              </Boto>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
