"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boto, Buit, Capcalera, Carregant, Codi, ErrorCaixa, Estat, Panell, controlCls } from "@/components/ui";
import { useApi } from "@/lib/api";
import { ESTAT_CITA, FASE } from "@/lib/etiquetes";
import { dataAmbDia, hora, sumaDies } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, Cita, EstatGeneral, ParticipantResum } from "@/types/api";

export default function VisitaIndexPage() {
  const { identitat } = useIdentitat();
  const { data: participants, error } = useApi<ParticipantResum[]>("/api/participants");
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const router = useRouter();
  const [pid, setPid] = useState("");
  const [visita, setVisita] = useState("");

  const p = participants?.find((x) => x.id === pid);
  const visitaTriada = visita || p?.visita_actual || p?.visites[0]?.visit_id || "";

  return (
    <>
      <Capcalera
        titol="Registre de visita"
        subtitol="La plantilla es genera a partir del protocol: cada professional veu els camps de les activitats que li toquen en aquella visita."
      />
      <ErrorCaixa error={error} className="mb-4" />

      {identitat.rol === "professional" && estat && <AgendaProfessional seccio={identitat.seccio ?? ""} avui={estat.sim_now.slice(0, 10)} />}

      <Panell titol="Obrir una visita" className="mb-6">
        <form
          className="grid gap-4 px-5 py-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (pid && visitaTriada) router.push(`/visita/${pid}/${visitaTriada}`);
          }}
        >
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Participant</span>
            <select
              className={controlCls}
              value={pid}
              onChange={(e) => {
                setPid(e.target.value);
                setVisita("");
              }}
            >
              <option value="">Tria un participant</option>
              {participants?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id}, {FASE[x.fase].text.toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Visita</span>
            <select className={controlCls} value={visitaTriada} onChange={(e) => setVisita(e.target.value)} disabled={!p}>
              {p?.visites.map((v) => (
                <option key={v.visit_id} value={v.visit_id}>
                  {v.nom} ({v.visit_id}){v.visit_id === p.visita_actual ? ", actual" : ""}
                </option>
              ))}
            </select>
          </label>
          <Boto variant="principal" disabled={!pid}>
            Obrir la plantilla
          </Boto>
        </form>
      </Panell>

      <Panell titol="Visita actual de cada participant">
        {!participants ? (
          <Carregant />
        ) : (
          <ul className="divide-y divide-linia">
            {participants
              .filter((x) => x.visita_actual)
              .map((x) => {
                const v = x.visites.find((y) => y.visit_id === x.visita_actual)!;
                return (
                  <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm">
                    <span className="w-14 font-bold">{x.id}</span>
                    <span className="min-w-40">{v.nom}</span>
                    <span className="text-tinta-2">{v.dies.length ? `${v.dies.length} dies programats` : "Sense dies programats"}</span>
                    <Link href={`/visita/${x.id}/${v.visit_id}`} className="ml-auto font-semibold text-ruta hover:underline">
                      Obrir registre
                    </Link>
                  </li>
                );
              })}
          </ul>
        )}
      </Panell>
    </>
  );
}

function AgendaProfessional({ seccio, avui }: { seccio: string; avui: string }) {
  const fins = sumaDies(avui, 14);
  const { data, error } = useApi<Agenda>(`/api/agenda?desde=${avui}&fins=${fins}&seccio=${encodeURIComponent(seccio)}`);
  const perDia = new Map<string, Cita[]>();
  for (const c of data?.cites ?? []) {
    const d = c.inici.slice(0, 10);
    perDia.set(d, [...(perDia.get(d) ?? []), c]);
  }
  return (
    <Panell titol={`Avui i propers dies a ${seccio}`} className="mb-6">
      <ErrorCaixa error={error} className="m-5" />
      {!data ? (
        <Carregant />
      ) : !perDia.size ? (
        <Buit titol="No tens activitats assignades les properes dues setmanes" />
      ) : (
        <div className="divide-y divide-linia">
          {[...perDia.entries()].map(([d, cites]) => (
            <div key={d} className="px-5 py-3">
              <p className="mb-2 font-semibold capitalize">{dataAmbDia(d)}</p>
              <ul className="space-y-1.5 text-sm">
                {cites.map((c) => {
                  const e = ESTAT_CITA[c.estat_actual ?? c.estat];
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="tabular w-24 font-semibold">
                        {hora(c.inici)}–{hora(c.fi)}
                      </span>
                      <span className="min-w-56">
                        {c.activitat_nom} <Codi>{c.activity_id}</Codi>
                      </span>
                      <span className="text-tinta-2">
                        {c.participant_id}, {c.visita_nom}
                      </span>
                      <span className="text-tinta-3">{(c.recursos_nom ?? c.recursos).join(", ")}</span>
                      <Estat to={e.to}>{e.text}</Estat>
                      <Link href={`/visita/${c.participant_id}/${c.visit_id}`} className="ml-auto font-semibold text-ruta hover:underline">
                        Registrar
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panell>
  );
}
