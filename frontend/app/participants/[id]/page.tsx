"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BotoEnllac, Buit, Capcalera, Carregant, Codi, ErrorCaixa, Estat, Panell, cx } from "@/components/ui";
import { RutaParticipant } from "@/features/participants/RutaParticipant";
import { useApi } from "@/lib/api";
import { ESTAT_PROC, ESTAT_VISITA, FASE, SERVEI_COLOR } from "@/lib/etiquetes";
import { DIES, dataCurta, dataHora, dataNum, hora, minuts } from "@/lib/format";
import type { EstatGeneral, ParticipantDetall, Procediment, Visita } from "@/types/api";

const ESTAT_SOL = {
  pendent: { text: "Pendent", to: "pendent" },
  en_gestio: { text: "En gestió", to: "info" },
  resolta: { text: "Resolta", to: "valid" },
} as const;

export default function ParticipantPage() {
  const { id } = useParams<{ id: string }>();
  const { data: p, error, isLoading } = useApi<ParticipantDetall>(`/api/participants/${id}`);
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const [sel, setSel] = useState<string | null>(null);

  if (error) return <ErrorCaixa error={error} />;
  if (isLoading || !p) return <Carregant />;

  const avui = estat?.sim_now.slice(0, 10) ?? null;
  const actual = p.visites.find((v) => v.visit_id === p.visita_actual);

  return (
    <>
      <Capcalera
        tornar={{ href: "/participants", text: "Participants" }}
        titol={
          <span className="flex flex-wrap items-center gap-3">
            Participant {p.id}
            <Estat to={FASE[p.fase].to} className="text-sm">
              {FASE[p.fase].text}
            </Estat>
          </span>
        }
        subtitol={
          <>
            {p.study_id}.{" "}
            {actual ? (
              <>
                Ara és a la visita <strong className="text-tinta">{actual.nom}</strong>.
              </>
            ) : (
              "Ha completat totes les visites."
            )}{" "}
            {p.pendents_programar > 0 && <span className="font-semibold text-pendent">{p.pendents_programar} activitats sense programar.</span>}
          </>
        }
        accions={
          actual && (
            <BotoEnllac href={`/visita/${p.id}/${actual.visit_id}`} variant="principal">
              Obrir registre de visita
            </BotoEnllac>
          )
        }
      />

      <dl className="mb-6 grid grid-cols-2 gap-x-8 gap-y-4 border-y border-linia py-4 sm:grid-cols-3 xl:grid-cols-6">
        <Fitxa etiqueta="D0 (administració basal)" valor={p.d0 ? dataNum(p.d0) : "Sense fixar"} detall={p.d0 ? `Preferit ${dataNum(p.d0_preferit, false)}` : `Rang ${dataNum(p.d0_rang.inici, false)}–${dataNum(p.d0_rang.fi, false)}, preferit ${dataNum(p.d0_preferit, false)}`} />
        <Fitxa etiqueta="PET tau" valor={p.accepta_tau && p.elegible_tau ? "Activat" : "No activat"} detall={`${p.accepta_tau ? "Accepta" : "No accepta"}, ${p.elegible_tau ? "elegible" : "no elegible"}`} />
        <Fitxa etiqueta="Màxim actiu per dia" valor={minuts(p.max_min_actius_dia)} />
        <Fitxa etiqueta="Acompanyant a neuropsicologia" valor={p.acompanyant_nps ? "Necessari" : "No cal"} />
        <Fitxa etiqueta="Dies presencials" valor={String(p.dies_presencials)} detall={`${p.activitats_total} activitats en total`} />
        <Fitxa etiqueta="Preferència" valor={<span className="text-base">{p.preferencia || "Cap"}</span>} />
      </dl>

      <Panell titol="Recorregut pel protocol" className="mb-6">
        <div className="px-5 py-4">
          <RutaParticipant
            visites={p.visites}
            avui={avui}
            seleccionada={sel}
            onSelect={(v) => {
              setSel(v);
              document.getElementById(`visita-${v}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        </div>
      </Panell>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-5">
          {p.visites.map((v) => (
            <VisitaBloc key={v.visit_id} v={v} pid={p.id} actual={v.visit_id === p.visita_actual} destacada={sel === v.visit_id} />
          ))}
        </div>

        <aside className="space-y-5">
          <Panell titol="Disponibilitat setmanal">
            <ul className="divide-y divide-linia text-sm">
              {DIES.slice(0, 5).map((nom, i) => {
                const fr = p.disponibilitat.filter((d) => d.dia_setmana === i + 1);
                return (
                  <li key={nom} className="flex justify-between px-5 py-2">
                    <span className="capitalize">{nom}</span>
                    <span className={cx("tabular", !fr.length && "text-tinta-3")}>{fr.length ? fr.map((f) => `${f.inici}–${f.fi}`).join(", ") : "No disponible"}</span>
                  </li>
                );
              })}
            </ul>
            {p.acompanyant_nps && <p className="border-t border-linia px-5 py-2 text-xs text-tinta-2">L&apos;acompanyant està disponible en les mateixes franges.</p>}
          </Panell>

          {(p.franges_no_disponibles.length > 0 || Object.keys(p.retards_informe).length > 0 || p.historial_disponibilitat.length > 0) && (
            <Panell titol="Canvis i excepcions">
              <ul className="space-y-2 px-5 py-3 text-sm">
                {p.franges_no_disponibles.map((f, i) => (
                  <li key={i}>
                    <span className="font-semibold">No pot venir</span> el {dataHora(f.inici)}–{hora(f.fi)}
                    {f.motiu && <span className="block text-xs text-tinta-2">{f.motiu}</span>}
                  </li>
                ))}
                {Object.entries(p.retards_informe).map(([k, d]) => (
                  <li key={k}>
                    <span className="font-semibold">Informe endarrerit</span> <Codi>{k}</Codi>: {d} dies més
                  </li>
                ))}
                {p.historial_disponibilitat.map((h, i) => (
                  <li key={i} className="text-tinta-2">
                    Disponibilitat modificada el {dataHora(h.at)}
                  </li>
                ))}
              </ul>
            </Panell>
          )}

          <RegistresClinics p={p} />

          <Panell titol="Sol·licituds del participant">
            {p.sollicituds.length ? (
              <ul className="divide-y divide-linia text-sm">
                {p.sollicituds.map((s) => (
                  <li key={s.id} className="px-5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{s.tipus === "no_puc_venir" ? "No pot venir" : s.tipus === "canvi" ? "Demana un canvi" : "Consulta"}</span>
                      <Estat to={ESTAT_SOL[s.estat].to}>{ESTAT_SOL[s.estat].text}</Estat>
                    </div>
                    {s.motiu && <p className="text-tinta-2">{s.motiu}</p>}
                    <p className="text-xs text-tinta-3">{dataHora(s.creat_at)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-3 text-sm text-tinta-2">Cap sol·licitud.</p>
            )}
          </Panell>

          <Panell titol="Historial de canvis">
            {p.historial.length ? (
              <ol className="space-y-3 px-5 py-3 text-sm">
                {[...p.historial].reverse().map((h) => (
                  <li key={h.id} className="border-l-2 border-linia pl-3">
                    <p>{h.descripcio}</p>
                    <p className="text-xs text-tinta-3">
                      {dataHora(h.at)}, {h.actor}
                      {h.motiu && `. Motiu: ${h.motiu}`}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="px-5 py-3 text-sm text-tinta-2">
                Encara no hi ha canvis registrats per a aquest participant. Consulta l&apos;<Link href="/historial" className="font-semibold text-ruta hover:underline">historial general</Link>.
              </p>
            )}
          </Panell>
        </aside>
      </div>
    </>
  );
}

function Fitxa({ etiqueta, valor, detall }: { etiqueta: string; valor: React.ReactNode; detall?: string }) {
  return (
    <div>
      <dt className="text-sm text-tinta-2">{etiqueta}</dt>
      <dd className="tabular mt-0.5 text-lg font-semibold">{valor}</dd>
      {detall && <dd className="text-xs text-tinta-3">{detall}</dd>}
    </div>
  );
}

function VisitaBloc({ v, pid, actual, destacada }: { v: Visita; pid: string; actual: boolean; destacada: boolean }) {
  const e = ESTAT_VISITA[v.estat];
  return (
    <section id={`visita-${v.visit_id}`} className={cx("scroll-mt-20 rounded-[var(--radius-panel)] border bg-superficie", actual ? "border-ruta" : "border-linia", destacada && "ring-2 ring-ruta/30")}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-linia px-5 py-3">
        <h2 className="text-base font-semibold">
          {v.nom} <span className="font-normal text-tinta-3">({v.visit_id})</span>
        </h2>
        <Estat to={e.to}>{e.text}</Estat>
        {actual && <span className="text-xs font-semibold text-ruta">Visita actual</span>}
        <p className="tabular ml-auto text-sm text-tinta-2">
          Finestra {dataNum(v.finestra.inici, false)}–{dataNum(v.finestra.fi, false)}
          {v.finestra.estimada && <span className="text-tinta-3"> (estimada)</span>}
          <span className="ml-3">
            {v.programats} de {v.total} programades
          </span>
        </p>
        <Link href={`/visita/${pid}/${v.visit_id}`} className="text-sm font-semibold text-ruta hover:underline">
          Registre
        </Link>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <tbody>
            {(v.procediments ?? []).map((pr) => (
              <FilaProc key={pr.activity_id} pr={pr} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FilaProc({ pr }: { pr: Procediment }) {
  const e = ESTAT_PROC[pr.estat];
  const b = pr.booking;
  return (
    <tr className="border-b border-linia last:border-0">
      <td className="w-[38%] px-5 py-2.5">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: SERVEI_COLOR[pr.servei] ?? "var(--color-tinta-3)" }} />
          <span className="font-semibold">{pr.nom}</span>
          {pr.condicional && <span className="rounded border border-linia-forta px-1.5 text-xs text-tinta-2">opcional activat</span>}
        </span>
        <span className="ml-[1.1rem] text-xs text-tinta-3">
          <Codi>{pr.activity_id}</Codi> {pr.servei}, {minuts(pr.durada_min)}
        </span>
      </td>
      <td className="px-3 py-2.5">
        <Estat to={e.to}>{e.text}</Estat>
      </td>
      <td className="px-3 py-2.5">
        {b ? (
          <span className="tabular whitespace-nowrap">
            <span className="font-semibold">{dataCurta(b.inici)}</span> {hora(b.inici)}–{hora(b.fi)}
          </span>
        ) : (
          <span className="text-tinta-3">Sense data</span>
        )}
        {pr.resultat &&
          (pr.resultat.estat === "disponible" ? (
            <span className="mt-0.5 block text-xs font-semibold text-valid">{pr.resultat.nom} disponible</span>
          ) : (
            <span className="mt-0.5 block text-xs text-tinta-2">
              {pr.resultat.nom} a partir del {dataNum(pr.resultat.disponible_at, false)}, {hora(pr.resultat.disponible_at)}
            </span>
          ))}
      </td>
      <td className="px-5 py-2.5 text-tinta-2">{b ? b.recursos.join(", ") : ""}</td>
    </tr>
  );
}

function RegistresClinics({ p }: { p: ParticipantDetall }) {
  const r = p.registres_clinics;
  const actius = r.filter((x) => x.tipus === "AE" && x.estat === "actiu");
  const tancats = r.filter((x) => x.tipus === "AE" && x.estat !== "actiu");
  const med = r.filter((x) => x.tipus === "CONMED");
  const nps = r.filter((x) => x.tipus === "NPS");
  return (
    <Panell titol="Informació clínica (sintètica)">
      {!r.length ? (
        <Buit titol="Sense registres clínics" />
      ) : (
        <div className="space-y-3 px-5 py-3 text-sm">
          <Grup titol="Esdeveniments adversos actius" buit="Cap AE actiu">
            {actius.map((a) => (
              <li key={a.id}>
                <Codi>{a.record_id}</Codi> {a.valor} <span className="text-xs text-pendent">pendent de revisió</span>
              </li>
            ))}
          </Grup>
          {tancats.length > 0 && (
            <Grup titol="Historial d'AE tancats">
              {tancats.map((a) => (
                <li key={a.id} className="text-tinta-2">
                  <Codi>{a.record_id}</Codi> {a.valor}
                </li>
              ))}
            </Grup>
          )}
          <Grup titol="Medicació concomitant" buit="Sense medicació registrada">
            {med.map((a) => (
              <li key={a.id}>
                {a.valor} <span className="text-xs text-tinta-3">({a.estat})</span>
              </li>
            ))}
          </Grup>
          <Grup titol="Puntuacions neuropsicològiques" buit="Sense puntuacions">
            {nps.map((a) => (
              <li key={a.id}>
                {a.valor} <span className="text-xs text-tinta-3">visita {a.visit_id}</span>
              </li>
            ))}
          </Grup>
        </div>
      )}
    </Panell>
  );
}

function Grup({ titol, buit, children }: { titol: string; buit?: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  const empty = items.flat().filter(Boolean).length === 0;
  return (
    <div>
      <p className="mb-1 font-semibold">{titol}</p>
      {empty ? <p className="text-tinta-3">{buit}</p> : <ul className="space-y-1">{children}</ul>}
    </div>
  );
}
