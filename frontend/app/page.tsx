"use client";

import Link from "next/link";
import { useApi } from "@/lib/api";
import { capitalitza, dataAmbDia, hora, percentatge, plural, sumaDies } from "@/lib/format";
import { SERVEI_COLOR } from "@/lib/etiquetes";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, Alerta, CapacitatGrup, EstatGeneral, ParticipantResum } from "@/types/api";
import { FotoParticipant } from "@/components/imatges";
import { Buit, Carregant, ErrorCaixa, Panell } from "@/components/ui";
import { quan } from "@/features/participants/format";
import { LlistaAlertes } from "@/features/tauler/alertes";
import { GraficsTauler } from "@/features/tauler/grafics";
import { ResumVisual } from "@/features/tauler/resum";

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
          {alertes ? <LlistaAlertes alertes={alertes} limit={2}/> : <Carregant/>}
        </Panell>
        <Ocupacio/>
      </div>
      <GraficsTauler participants={participants} />
    </>
  );
}

function PropersDies({ avui }: { avui: string }) {
  const fins = sumaDies(avui, 13);
  const { data } = useApi<Agenda>(`/api/agenda?desde=${avui}&fins=${fins}`);
  const dies = (data?.dies ?? [])
    .map((d) => ({
      d,
      cites: (data?.cites ?? [])
        .filter((c) => c.inici.startsWith(d))
        .sort((a, b) => a.inici.localeCompare(b.inici)),
    }))
    .filter((x) => x.cites.length)
    .slice(0, 4);

  return (
    <Panell className="flex flex-col" titol="Properes jornades" accio={<Link href="/agenda" className="text-sm font-semibold text-ruta hover:underline">Obrir l&apos;agenda</Link>}>
      {!data ? (
        <Carregant />
      ) : !dies.length ? (
        <Buit titol="Cap cita en les properes dues setmanes" />
      ) : (
        <div className="flex flex-1 flex-col justify-between">
          <ul>
            {dies.map(({ d, cites }) => {
              const pids = Array.from(new Set(cites.map((c) => c.participant_id)));
              const mostrades = cites.slice(0, 2);
              const restants = cites.length - mostrades.length;
              const perServei = Object.entries(
                cites.reduce<Record<string, number>>((acc, c) => {
                  acc[c.servei ?? "Altres"] = (acc[c.servei ?? "Altres"] ?? 0) + 1;
                  return acc;
                }, {}),
              );
              const quanText = quan(avui, d);

              return (
                <li key={d} className="border-t border-linia px-5 py-3.5 first:border-t-0">
                  <Link href={`/agenda?dia=${d}`} className="group block">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-semibold text-tinta group-hover:text-ruta">{capitalitza(dataAmbDia(d))}</span>
                        <span className="ml-2 inline-block rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-semibold text-tinta-2">
                          {quanText}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="flex -space-x-1.5" aria-hidden="true">
                          {pids.slice(0, 3).map((pid) => (
                            <FotoParticipant key={pid} id={pid} mida="xs" className="ring-2 ring-superficie" />
                          ))}
                          {pids.length > 3 && (
                            <span className="grid h-6 w-6 place-items-center rounded-full bg-paper-2 text-[10px] font-bold text-tinta-2 ring-2 ring-superficie">
                              +{pids.length - 3}
                            </span>
                          )}
                        </span>
                        <span className="tabular text-xs font-semibold text-tinta-2">
                          {pids.length === 1 ? pids[0] : plural(pids.length, "participant", "participants")}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5">
                      {mostrades.map((c) => (
                        <div key={c.id} className="flex items-center gap-2 rounded-[9px] bg-paper-2/65 px-2.5 py-1.5 text-xs">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: SERVEI_COLOR[c.servei ?? ""] ?? "var(--color-tinta-3)" }}
                          />
                          <span className="tabular shrink-0 font-semibold text-tinta-2">
                            {hora(c.inici)}–{hora(c.fi)}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-semibold text-tinta">
                            {c.activitat_nom ?? c.activity_id}
                          </span>
                          {pids.length > 1 ? (
                            <span className="shrink-0 rounded bg-superficie px-1.5 py-0.5 text-[11px] font-bold text-tinta-2">
                              {c.participant_id}
                            </span>
                          ) : (
                            c.visita_nom && (
                              <span className="shrink-0 text-[11px] text-tinta-3">{c.visita_nom}</span>
                            )
                          )}
                        </div>
                      ))}
                    </div>

                    {restants > 0 && (
                      <div className="mt-2 flex items-center gap-2.5">
                        <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                          {perServei.map(([s, n]) => (
                            <span
                              key={s}
                              title={`${s}: ${n}`}
                              style={{ width: `${(n / cites.length) * 100}%`, background: SERVEI_COLOR[s] ?? "var(--color-tinta-3)" }}
                            />
                          ))}
                        </div>
                        <span className="tabular shrink-0 text-[11px] font-semibold text-tinta-2">
                          +{plural(restants, "activitat", "activitats")}
                        </span>
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-linia px-5 py-2.5 text-xs text-tinta-2">
            {Object.entries(SERVEI_COLOR).map(([s, c]) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: c }} />
                {s}
              </span>
            ))}
          </div>
        </div>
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
