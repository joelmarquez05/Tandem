"use client";

import Link from "next/link";
import { useApi } from "@/lib/api";
import { capitalitza, dataAmbDia, percentatge, plural, sumaDies } from "@/lib/format";
import { SERVEI_COLOR } from "@/lib/etiquetes";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, Alerta, CapacitatGrup, EstatGeneral, ParticipantResum } from "@/types/api";
import { BotoEnllac, Buit, Carregant, ErrorCaixa, Panell } from "@/components/ui";
import { LlistaAlertes } from "@/features/tauler/alertes";
import { ResumVisual } from "@/features/tauler/resum";
import { MapaRutes } from "@/features/tauler/mapa-rutes";

export default function Tauler() {
  const { identitat } = useIdentitat();
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: participants, error } = useApi<ParticipantResum[]>("/api/participants");
  const { data: alertes } = useApi<Alerta[]>("/api/alertes", { refreshInterval: 10000 });
  const avui = estat?.sim_now.slice(0, 10);

  if (error) return <ErrorCaixa error={error} />;
  if (!estat || !participants) return <Carregant text="Carregant l'estat de l'estudi…" />;

  const sensePla = participants.filter((p) => p.pendents_programar > 0).length;
  const critiques = (alertes ?? []).filter((a) => !a.revisada && (a.tipus === "critica" || a.tipus === "conflicte")).length;
  const pendents = (alertes ?? []).filter((a) => !a.revisada).length;

  return (
    <>
      <h1 className="mb-4 text-3xl font-bold tracking-tight">
        {identitat.rol === "seccio" && identitat.seccio ? `Tauler de ${identitat.seccio}` : "Tauler de coordinació"}
      </h1>
      <ResumVisual key={avui} avui={avui!} estat={estat} pendents={pendents} critiques={critiques} sensePla={sensePla}/>
      <div className="dashboard-body">
        <PropersDies avui={avui!} />
        <Panell id="alertes" titol="Prioritats" accio={<span className="tabular text-sm text-tinta-2">{plural(pendents,"pendent","pendents")}</span>}>
          {alertes ? <LlistaAlertes alertes={alertes} limit={3}/> : <Carregant/>}
        </Panell>
        <Ocupacio/>
      </div>
      <Panell
        className="mt-3"
        id="rutes"
        titol="Recorregut de cada participant"
        accio={
          identitat.rol !== "coordinacio" ? null : sensePla > 0 ? (
            <BotoEnllac href="/planificacio" variant="principal" mida="sm">
              Planificar {plural(sensePla, "participant", "participants")}
            </BotoEnllac>
          ) : (
            <span className="text-sm text-tinta-2">Totes les visites tenen cita</span>
          )
        }
      >
        <MapaRutes participants={participants} avui={avui!} />
      </Panell>
    </>
  );
}

function PropersDies({ avui }: { avui: string }) {
  const fins = sumaDies(avui, 13);
  const { data } = useApi<Agenda>(`/api/agenda?desde=${avui}&fins=${fins}`);
  const dies = (data?.dies ?? [])
    .map((d) => ({ d, cites: (data?.cites ?? []).filter((c) => c.inici.startsWith(d)) }))
    .filter((x) => x.cites.length)
    .slice(0, 5);
  return (
    <Panell titol="Properes jornades" accio={<Link href="/agenda" className="text-sm font-semibold text-ruta hover:underline">Obrir l&apos;agenda</Link>}>
      {!data ? (
        <Carregant />
      ) : !dies.length ? (
        <Buit titol="Cap cita en les properes dues setmanes" />
      ) : (
        <ul>
          {dies.map(({ d, cites }) => {
            const participants = new Set(cites.map((c) => c.participant_id));
            const perServei = Object.entries(
              cites.reduce<Record<string, number>>((acc, c) => {
                acc[c.servei ?? "Altres"] = (acc[c.servei ?? "Altres"] ?? 0) + 1;
                return acc;
              }, {}),
            );
            return (
              <li key={d} className="border-t border-linia px-5 py-3 first:border-t-0">
                <Link href={`/agenda?dia=${d}`} className="group block">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold group-hover:text-ruta">{capitalitza(dataAmbDia(d))}</span>
                    <span className="tabular text-sm text-tinta-2">
                      {plural(cites.length, "activitat", "activitats")}, {plural(participants.size, "participant", "participants")}
                    </span>
                  </div>
                  <div className="mt-2 flex h-1.5 overflow-hidden rounded-full">
                    {perServei.map(([s, n]) => (
                      <span key={s} title={`${s}: ${n}`} style={{ width: `${(n / cites.length) * 100}%`, background: SERVEI_COLOR[s] ?? "var(--color-tinta-3)" }} />
                    ))}
                  </div>
                </Link>
              </li>
            );
          })}
          <li className="flex flex-wrap gap-x-4 gap-y-1 border-t border-linia px-5 py-2.5 text-xs text-tinta-2">
            {Object.entries(SERVEI_COLOR).map(([s, c]) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: c }} />
                {s}
              </span>
            ))}
          </li>
        </ul>
      )}
    </Panell>
  );
}

function Ocupacio() {
  const { data } = useApi<{ grups: CapacitatGrup[]; ocupacio: { grup: string; disponible_min: number; reservat_min: number; ocupacio: number | null }[] }>("/api/capacitat");
  const files = (data?.ocupacio ?? []).filter((o) => o.disponible_min > 0).sort((a, b) => (b.ocupacio ?? 0) - (a.ocupacio ?? 0)).slice(0, 6);
  const saturats = (data?.grups ?? []).filter((g) => g.nivell !== "ok");
  return (
    <Panell titol="Ocupació dels recursos" accio={<Link href="/recursos" className="text-sm font-semibold text-ruta hover:underline">Veure els recursos</Link>}>
      {!data ? (
        <Carregant />
      ) : (
        <div className="px-5 py-4">
          {saturats.length > 0 && (
            <p className="mb-3 text-sm font-semibold text-conflicte">
              Risc de saturació: {saturats.map((g) => g.grup).join(", ")}
            </p>
          )}
          <ul className="space-y-2.5">
            {files.map((o) => (
              <li key={o.grup} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-3 text-sm">
                <span className="font-semibold">{o.grup}</span>
                <span className="h-2 overflow-hidden rounded-full bg-paper-2">
                  <span className="block h-full rounded-full bg-ruta" style={{ width: `${Math.min(100, (o.ocupacio ?? 0) * 100)}%` }} />
                </span>
                <span className="tabular text-right text-tinta-2">{percentatge(o.ocupacio)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-tinta-3">Temps reservat sobre el disponible durant les properes 8 setmanes.</p>
        </div>
      )}
    </Panell>
  );
}
