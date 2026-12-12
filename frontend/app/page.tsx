"use client";

import Link from "next/link";
import { useState } from "react";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { capitalitza, dataAmbDia, percentatge, plural, sumaDies } from "@/lib/format";
import { SERVEI_COLOR } from "@/lib/etiquetes";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, Alerta, CapacitatGrup, EstatGeneral, ParticipantResum } from "@/types/api";
import { avisar, Boto, BotoEnllac, Buit, Carregant, ErrorCaixa, Panell } from "@/components/ui";
import { LlistaAlertes } from "@/features/tauler/alertes";
import { ResumVisual } from "@/features/tauler/resum";
import { FranjaFases, MapaRutes } from "@/features/tauler/mapa-rutes";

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
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Tauler de coordinació</h1>
        <span className="text-sm text-tinta-2">{estat.protocol.nom} · Dades sintètiques · Protocol v{estat.protocol.versio}</span>
      </header>
      <ResumVisual key={avui} avui={avui!} estat={estat} pendents={pendents} critiques={critiques} sensePla={sensePla}/>
      <div className="dashboard-body">
        <PropersDies avui={avui!} />
        <Panell id="alertes" titol="Prioritats" accio={<span className="tabular text-sm text-tinta-2">{plural(pendents,"pendent","pendents")}</span>}>
          {alertes ? <LlistaAlertes alertes={alertes} limit={3}/> : <Carregant/>}
        </Panell>
        <Ocupacio/>
      </div>
      <div className="mb-4 mt-6 grid items-center gap-4 lg:grid-cols-[1fr_21rem]">
        <p className="text-tinta-2">{frase(participants,sensePla,pendents,critiques)}</p>
        <FranjaFases participants={participants}/>
      </div>

      <Panell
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

      <Simulacio estat={estat} />
    </>
  );
}

function frase(ps: ParticipantResum[], sensePla: number, pendents: number, critiques: number): string {
  const actius = ps.filter((p) => p.fase === "actiu").length;
  const seleccio = ps.filter((p) => p.fase === "seleccio" || p.fase === "pendent_elegibilitat").length;
  const parts = [`${plural(ps.length, "participant", "participants")}: ${seleccio} en selecció i ${actius} en tractament.`];
  if (sensePla) parts.push(`${plural(sensePla, "participant encara no té", "participants encara no tenen")} l'agenda completa.`);
  if (critiques) parts.push(`${plural(critiques, "problema necessita", "problemes necessiten")} una decisió.`);
  else if (pendents) parts.push(`${plural(pendents, "tasca pendent", "tasques pendents")}, cap de crítica.`);
  else parts.push("No hi ha res pendent.");
  return parts.join(" ");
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
    <Panell titol="Ocupació dels recursos" accio={<Link href="/capacitat" className="text-sm font-semibold text-ruta hover:underline">Veure la capacitat</Link>}>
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

function Simulacio({ estat }: { estat: EstatGeneral }) {
  const { identitat } = useIdentitat();
  const [fent, setFent] = useState<string | null>(null);
  if (identitat.rol !== "coordinacio") return null;
  async function restablir(inst: "inicial" | "pla_validat") {
    setFent(inst);
    try {
      await apiSend("POST", "/api/simulacio/restablir", { instantania: inst });
      await refrescarTot();
      avisar(inst === "inicial" ? "Estat restablert a les dades inicials" : "Estat restablert al pla validat");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No s'ha pogut restablir", "conflicte");
    } finally {
      setFent(null);
    }
  }
  return (
    <section className="mt-10 border-t border-linia pt-6">
      <h2 className="text-base font-semibold">Simulació</h2>
      <p className="mt-1 max-w-prose text-sm text-tinta-2">
        Els escenaris d&apos;incidència del repte són independents. Abans de provar-ne un altre, torna a l&apos;estat del pla validat. Ara hi ha {plural(estat.comptes.cites, "cita vigent", "cites vigents")}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Boto mida="sm" onClick={() => restablir("pla_validat")} disabled={!estat.instantanies.pla_validat} carregant={fent === "pla_validat"}>
          Tornar al pla validat
        </Boto>
        <Boto mida="sm" variant="fantasma" onClick={() => restablir("inicial")} carregant={fent === "inicial"}>
          Tornar a les dades inicials
        </Boto>
      </div>
    </section>
  );
}
