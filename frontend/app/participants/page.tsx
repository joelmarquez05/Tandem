"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Boto, Buit, Capcalera, Carregant, ErrorCaixa, cx } from "@/components/ui";
import { NouParticipant } from "@/features/participants/NouParticipant";
import { TargetaParticipant } from "@/features/participants/Targeta";
import { alertesDe } from "@/features/participants/format";
import s from "@/features/participants/participants.module.css";
import { refrescarTot, useApi } from "@/lib/api";
import { FASE } from "@/lib/etiquetes";
import { plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Alerta, EstatGeneral, Fase, ParticipantResum } from "@/types/api";

type Filtre = "totes" | Fase;

export default function ParticipantsPage() {
  const { identitat } = useIdentitat();
  const { data, error, isLoading } = useApi<ParticipantResum[]>("/api/participants");
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: alertes } = useApi<Alerta[]>("/api/alertes");
  const [filtre, setFiltre] = useState<Filtre>("totes");
  const [creant, setCreant] = useState(false);

  const comptes = useMemo(() => {
    const c: Partial<Record<Fase, number>> = {};
    for (const p of data ?? []) c[p.fase] = (c[p.fase] ?? 0) + 1;
    return c;
  }, [data]);
  const fases = (Object.keys(FASE) as Fase[]).filter((f) => comptes[f]);
  const visibles = (data ?? []).filter((p) => filtre === "totes" || p.fase === filtre);
  const avui = estat?.sim_now.slice(0, 10) ?? null;

  return (
    <>
      <Capcalera
        titol="Participants"
        subtitol={data ? resum(data, alertes) : undefined}
        accions={identitat.rol === "coordinacio" && (
          <Boto variant="principal" disabled={!avui} onClick={() => setCreant(true)}>
            <Plus size={16} aria-hidden="true" />
            Nou participant
          </Boto>
        )}
      />

      {/* Els filtres només ajuden si hi ha participants en més d'una fase */}
      {fases.length > 1 && (
        <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar per fase">
          {(["totes", ...fases] as Filtre[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltre(f)}
              aria-pressed={filtre === f}
              className={cx(
                "rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                filtre === f ? "bg-tinta text-white" : "bg-superficie/70 text-tinta-2 hover:bg-superficie",
              )}
            >
              {f === "totes" ? "Tots" : FASE[f].text}
              <span className="tabular ml-1.5 opacity-70">{f === "totes" ? data?.length : comptes[f]}</span>
            </button>
          ))}
        </div>
      )}

      <ErrorCaixa error={error} className="mb-4" />
      {isLoading && !data ? (
        <Carregant />
      ) : !visibles.length ? (
        <div className="rounded-[15px] bg-superficie">
          <Buit titol={data?.length ? "Cap participant en aquesta fase" : "Aquest assaig encara no té participants"} />
        </div>
      ) : (
        <ul className={s.galeria}>
          {visibles.map((p) => (
            <li key={p.id} className="flex">
              <TargetaParticipant p={p} avui={avui} alertes={alertesDe(p.id, alertes)} />
            </li>
          ))}
        </ul>
      )}

      {creant && avui && (
        <NouParticipant avui={avui} tancar={() => setCreant(false)} onCreat={() => {
          setCreant(false);
          setFiltre("totes");
          void refrescarTot();
        }} />
      )}
    </>
  );
}

function resum(ps: ParticipantResum[], alertes: Alerta[] | undefined): string {
  const parts = [`${plural(ps.length, "participant", "participants")} a l'assaig.`];
  const incompletes = ps.filter((p) => p.pendents_programar > 0).length;
  if (incompletes) parts.push(`${plural(incompletes, "encara no té", "encara no tenen")} l'agenda completa.`);
  else if (ps.length) parts.push("Totes les agendes estan completes.");
  const ambAvisos = ps.filter((p) => alertesDe(p.id, alertes).length).length;
  if (ambAvisos) parts.push(`${plural(ambAvisos, "té avisos", "tenen avisos")} per revisar.`);
  return parts.join(" ");
}
