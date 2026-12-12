"use client";

import { Panell } from "@/components/ui";
import { DIES, capitalitza, dataAmbDia, dataNum, hora, minuts } from "@/lib/format";
import type { ParticipantDetall } from "@/types/api";
import s from "./participants.module.css";

const aHores = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;

/** Franges setmanals, excepcions i condicions que el planificador ha de respectar. */
export function DisponibilitatParticipant({ p }: { p: ParticipantDetall }) {
  const franges = p.disponibilitat;
  const dies = [1, 2, 3, 4, 5, ...[6, 7].filter((d) => franges.some((f) => f.dia_setmana === d))];
  const desde = Math.min(8, ...franges.map((f) => Math.floor(aHores(f.inici))));
  const fins = Math.max(20, ...franges.map((f) => Math.ceil(aHores(f.fi))));
  const span = fins - desde;
  const pct = (h: number) => `${((h - desde) / span) * 100}%`;
  const marques = Array.from({ length: Math.floor(span / 2) + 1 }, (_, i) => desde + i * 2);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Panell titol="Quan pot venir">
        <div className="px-5 py-4">
          <div className={s.setmana}>
            {dies.map((d) => {
              const fr = franges.filter((f) => f.dia_setmana === d);
              return (
                <div key={d} className="contents">
                  <span className="text-sm font-semibold">{capitalitza(DIES[d - 1])}</span>
                  <div className={s.pista} style={{ "--hora": `${100 / span}%` } as React.CSSProperties}>
                    {fr.length ? (
                      fr.map((f) => (
                        <span key={f.inici} className={s.franja} style={{ left: pct(aHores(f.inici)), width: `calc(${pct(aHores(f.fi))} - ${pct(aHores(f.inici))})` }}>
                          {f.inici}–{f.fi}
                        </span>
                      ))
                    ) : (
                      <span className="absolute inset-0 grid place-items-center text-xs text-tinta-3">No pot venir</span>
                    )}
                  </div>
                </div>
              );
            })}
            <span aria-hidden />
            <div className={s.escala} aria-hidden>
              {marques.map((h) => (
                <span key={h} style={{ left: pct(h) }}>
                  {h}h
                </span>
              ))}
            </div>
          </div>
          {p.acompanyant_nps && <p className="mt-4 text-sm text-tinta-2">L&apos;acompanyant pot venir en les mateixes franges.</p>}
        </div>
      </Panell>

      <div className="space-y-4">
        <Panell titol="Dies que no pot venir">
          {p.franges_no_disponibles.length ? (
            <ul className="divide-y divide-linia">
              {p.franges_no_disponibles.map((f, i) => {
                const totElDia = hora(f.inici) === "00:00" && hora(f.fi) >= "23:00";
                return (
                  <li key={i} className="px-5 py-3 text-sm">
                    <p className="font-semibold">
                      {capitalitza(dataAmbDia(f.inici))}
                      <span className="tabular ml-2 font-normal text-tinta-2">{totElDia ? "tot el dia" : `${hora(f.inici)}–${hora(f.fi)}`}</span>
                    </p>
                    {f.motiu && <p className="text-tinta-2">«{f.motiu}»</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-tinta-2">No ha avisat de cap dia.</p>
          )}
        </Panell>

        <Panell titol="Condicions per programar">
          <dl className="divide-y divide-linia text-sm">
            <Condicio nom="Temps actiu màxim per dia" valor={minuts(p.max_min_actius_dia)} />
            <Condicio nom="Acompanyant a neuropsicologia" valor={p.acompanyant_nps ? "Ha de venir" : "No cal"} />
            <Condicio
              nom="PET tau"
              valor={p.accepta_tau && p.elegible_tau ? "Sí" : "No"}
              detall={`${p.accepta_tau ? "Accepta" : "No accepta"} i ${p.elegible_tau ? "és elegible" : "no és elegible"}`}
            />
            <Condicio nom="Marge per al D0" valor={`${dataNum(p.d0_rang.inici, false)}–${dataNum(p.d0_rang.fi, false)}`} detall={`Dia preferit: ${dataNum(p.d0_preferit, false)}`} />
            <Condicio nom="Preferència" valor={p.preferencia || "Cap"} />
          </dl>
        </Panell>
      </div>
    </div>
  );
}

function Condicio({ nom, valor, detall }: { nom: string; valor: string; detall?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-2.5">
      <dt className="text-tinta-2">{nom}</dt>
      <dd className="tabular text-right">
        <span className="font-semibold">{valor}</span>
        {detall && <span className="block text-xs text-tinta-3">{detall}</span>}
      </dd>
    </div>
  );
}
