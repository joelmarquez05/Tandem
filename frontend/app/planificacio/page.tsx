"use client";

import { useMemo } from "react";
import { Buit, Carregant, ErrorCaixa } from "@/components/ui";
import { PlanificarAgendes } from "@/features/planificacio/agendes";
import { CalDecidir, pendentsDeDecidir } from "@/features/planificacio/decidir";
import { BotoNovaIncidencia, FetRecentment, fetRecentment, Imprevistos, IncidenciesSeccio } from "@/features/planificacio/imprevistos";
import { useApi } from "@/lib/api";
import { useIdentitat } from "@/lib/rol";
import type { Escenari, EstatGeneral, Incidencia, ParticipantResum, Proposta, Recurs, Sollicitud } from "@/types/api";

export default function PlanificacioPage() {
  const { identitat } = useIdentitat();
  if (identitat.rol === "coordinacio") return <Coordinacio />;
  if (identitat.rol === "seccio") return <Seccio seccio={identitat.seccio ?? ""} />;
  return (
    <Buit titol="Aquesta pàgina és de coordinació i de les seccions">
      Si detectes un imprevist, comunica&apos;l a coordinació.
    </Buit>
  );
}

function Capcalera({ children }: { children: React.ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-3xl font-bold tracking-tight">Planificació</h1>
      <p className="mt-1 max-w-2xl text-tinta-2">{children}</p>
    </header>
  );
}

function Coordinacio() {
  const { data: estat, error } = useApi<EstatGeneral>("/api/estat");
  const { data: participants } = useApi<ParticipantResum[]>("/api/participants");
  const { data: propostes } = useApi<Proposta[]>("/api/propostes", { refreshInterval: 4000 });
  const { data: incidencies } = useApi<Incidencia[]>("/api/incidencies", { refreshInterval: 5000 });
  const { data: sollicituds } = useApi<Sollicitud[]>("/api/sollicituds", { refreshInterval: 5000 });
  const { data: escenaris } = useApi<Escenari[]>("/api/escenaris");

  const decidir = useMemo(() => (propostes && incidencies && sollicituds ? pendentsDeDecidir(incidencies, propostes, sollicituds) : null), [propostes, incidencies, sollicituds]);
  const fet = useMemo(() => (propostes && incidencies ? fetRecentment(incidencies, propostes) : []), [propostes, incidencies]);

  if (error) return <ErrorCaixa error={error} />;

  return (
    <>
      <Capcalera>Tot el que canvia l&apos;agenda passa per aquí: imprevistos, peticions dels participants i noves planificacions. Res no s&apos;aplica fins que ho valides.</Capcalera>
      <div className="space-y-10">
        {decidir ? <CalDecidir items={decidir} /> : <Carregant />}
        {participants && estat && <PlanificarAgendes participants={participants} estrategies={estat.estrategies} />}
        {escenaris && estat && <Imprevistos escenaris={escenaris} estat={estat} />}
        <FetRecentment items={fet} />
      </div>
    </>
  );
}

function Seccio({ seccio }: { seccio: string }) {
  const { data: recursos } = useApi<Recurs[]>("/api/recursos");
  const { data: incidencies, error } = useApi<Incidencia[]>("/api/incidencies", { refreshInterval: 5000 });
  const meus = useMemo(() => new Set((recursos ?? []).filter((r) => r.seccio === seccio).map((r) => r.id)), [recursos, seccio]);

  if (error) return <ErrorCaixa error={error} />;
  return (
    <>
      <Capcalera>
        Si un recurs de {seccio} no estarà disponible, comunica-ho aquí. Coordinació veurà les cites afectades i decidirà com reprogramar-les.
      </Capcalera>
      <div className="mb-8">
        <BotoNovaIncidencia text="Comunicar una absència" variant="principal" />
      </div>
      {!incidencies || !recursos ? <Carregant /> : <IncidenciesSeccio incidencies={incidencies} recursos={meus} />}
    </>
  );
}
