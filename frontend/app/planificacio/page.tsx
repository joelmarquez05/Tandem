"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Boto, Buit, Capcalera, Carregant, cx, ErrorCaixa, Panell } from "@/components/ui";
import { LlistaPropostes } from "@/features/planificacio/comu";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { dataNum, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { EstatGeneral, ParticipantResum, Proposta } from "@/types/api";

const PER_DEFECTE = ["equilibrada", "menys_dies", "primera_data"];

export default function PlanificacioPage() {
  const router = useRouter();
  const { identitat } = useIdentitat();
  const pot = identitat.rol === "coordinacio";
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: participants, error: errP } = useApi<ParticipantResum[]>("/api/participants");
  const { data: propostes } = useApi<Proposta[]>("/api/propostes", { refreshInterval: 4000 });

  const [estrategies, setEstrategies] = useState<string[]>(PER_DEFECTE);
  const [seleccio, setSeleccio] = useState<string[] | null>(null);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const pendents = useMemo(() => (participants ?? []).filter((p) => p.pendents_programar > 0), [participants]);
  const triats = seleccio ?? pendents.map((p) => p.id);
  const totalActivitats = pendents.filter((p) => triats.includes(p.id)).reduce((s, p) => s + p.pendents_programar, 0);

  const toggle = (llista: string[], v: string) => (llista.includes(v) ? llista.filter((x) => x !== v) : [...llista, v]);

  async function planificar() {
    setEnviant(true);
    setError(null);
    try {
      const p = await apiSend<Proposta>("POST", "/api/planificacio", { participants: triats, estrategies });
      refrescarTot();
      router.push(`/propostes/${p.id}`);
    } catch (e) {
      setError(e);
      setEnviant(false);
    }
  }

  return (
    <>
      <Capcalera
        titol="Planificar visites"
        subtitol="El motor busca una agenda per a cada participant que compleix totes les regles del protocol i la disponibilitat de persones i recursos. Res no canvia fins que la valides."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Panell titol="Participants amb activitats sense programar">
          {errP ? (
            <ErrorCaixa error={errP} className="m-5" />
          ) : !participants ? (
            <Carregant />
          ) : pendents.length === 0 ? (
            <Buit titol="Tots els participants tenen l'agenda completa">
              Quan hi hagi una incidència o una sol·licitud de canvi, la reprogramació es fa des d&apos;Incidències.
            </Buit>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-tinta-2">
                <tr className="border-b border-linia">
                  <th className="w-10 px-5 py-2 font-normal">
                    <span className="sr-only">Incloure</span>
                  </th>
                  <th className="py-2 font-normal">Participant</th>
                  <th className="py-2 font-normal">D0 preferit</th>
                  <th className="py-2 font-normal">Rang admissible</th>
                  <th className="py-2 pr-5 text-right font-normal">Sense programar</th>
                </tr>
              </thead>
              <tbody>
                {pendents.map((p) => {
                  const inclos = triats.includes(p.id);
                  return (
                    <tr key={p.id} className={cx("border-b border-linia last:border-0", !inclos && "text-tinta-3")}>
                      <td className="px-5 py-2.5">
                        <input
                          type="checkbox"
                          checked={inclos}
                          disabled={!pot}
                          onChange={() => setSeleccio(toggle(triats, p.id))}
                          aria-label={`Incloure ${p.id}`}
                          className="h-4 w-4 accent-[var(--color-ruta)]"
                        />
                      </td>
                      <td className="py-2.5">
                        <span className="font-semibold">{p.id}</span>
                        {p.accepta_tau && p.elegible_tau && <span className="ml-2 text-xs text-tinta-3">amb PET tau</span>}
                      </td>
                      <td className="tabular py-2.5">{dataNum(p.d0_preferit)}</td>
                      <td className="tabular py-2.5 text-tinta-2">
                        {dataNum(p.d0_rang.inici, false)} – {dataNum(p.d0_rang.fi, false)}
                      </td>
                      <td className="tabular py-2.5 pr-5 text-right">
                        {p.pendents_programar} de {p.activitats_total}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panell>

        <Panell titol="Com vols comparar">
          <div className="space-y-4 px-5 py-4">
            <p className="text-sm text-tinta-2">Cada estratègia calcula una alternativa completa. Després les compares i n&apos;esculls una.</p>
            <fieldset className="space-y-2.5">
              <legend className="sr-only">Estratègies</legend>
              {(estat?.estrategies ?? []).map((e) => (
                <label key={e.id} className={cx("flex cursor-pointer gap-3 rounded-[var(--radius-control)] border px-3 py-2.5", estrategies.includes(e.id) ? "border-ruta bg-ruta-clar/50" : "border-linia")}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-[var(--color-ruta)]"
                    checked={estrategies.includes(e.id)}
                    disabled={!pot}
                    onChange={() => setEstrategies(toggle(estrategies, e.id))}
                  />
                  <span>
                    <span className="block font-semibold">{e.nom}</span>
                    <span className="block text-sm text-tinta-2">{e.descripcio}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <ErrorCaixa error={error} />
            {pot ? (
              <>
                <Boto variant="principal" className="w-full" disabled={!triats.length || !estrategies.length || !pendents.length} carregant={enviant} onClick={planificar}>
                  Calcular alternatives
                </Boto>
                {pendents.length > 0 && (
                  <p className="text-xs text-tinta-3">
                    {plural(triats.length, "participant", "participants")}, {plural(totalActivitats, "activitat", "activitats")} per programar. Les cites ja confirmades es mantenen.
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-tinta-2">Només coordinació pot llançar la planificació.</p>
            )}
          </div>
        </Panell>
      </div>

      <Panell titol="Propostes" className="mt-6">
        {!propostes ? (
          <Carregant />
        ) : propostes.length === 0 ? (
          <Buit titol="Encara no hi ha cap proposta">Les propostes de planificació i de reprogramació apareixeran aquí amb el seu estat.</Buit>
        ) : (
          <LlistaPropostes propostes={propostes} />
        )}
      </Panell>
    </>
  );
}
