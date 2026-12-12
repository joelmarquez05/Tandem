"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { FotoParticipant } from "@/components/imatges";
import { BotoEnllac, Carregant, ErrorCaixa, Estat, Pestanyes, cx } from "@/components/ui";
import { InformacioClinica } from "@/features/participants/Clinica";
import { DisponibilitatParticipant } from "@/features/participants/Disponibilitat";
import { HistorialParticipant } from "@/features/participants/Historial";
import { LlegendaRuta, RutaVisites } from "@/features/participants/Ruta";
import { LlistaVisites } from "@/features/participants/Visites";
import { alertesDe, quan, senseCodi, visitaActual } from "@/features/participants/format";
import s from "@/features/participants/participants.module.css";
import { useApi } from "@/lib/api";
import { FASE } from "@/lib/etiquetes";
import { capitalitza, dataAmbDia, dataLlarga, dataNum, hora, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Alerta, EstatGeneral, ParticipantDetall } from "@/types/api";

type Pestanya = "visites" | "disponibilitat" | "clinica" | "historial";

const NOM_PESTANYA: Record<Pestanya, string> = {
  visites: "Visites",
  disponibilitat: "Disponibilitat",
  clinica: "Informació clínica",
  historial: "Historial",
};

export default function ParticipantPage() {
  const { id } = useParams<{ id: string }>();
  const { identitat } = useIdentitat();
  const { data: p, error, isLoading } = useApi<ParticipantDetall>(`/api/participants/${id}`);
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: alertes } = useApi<Alerta[]>("/api/alertes");
  const [pestanya, setPestanya] = useState<Pestanya>("visites");
  const [obertes, setObertes] = useState<Set<string> | null>(null);

  const tornar = (
    <Link href="/participants" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
      <span aria-hidden>‹</span> Participants
    </Link>
  );
  if (error)
    return (
      <>
        {tornar}
        <ErrorCaixa error={error} />
      </>
    );
  if (isLoading || !p) return <Carregant />;

  const avui = estat?.sim_now.slice(0, 10) ?? null;
  const potRegistre = identitat.rol === "coordinacio" || identitat.rol === "professional";
  const { visita: actual, index } = visitaActual(p);
  // Per defecte s'obre la visita actual o, si ja les ha fetes totes, la darrera
  const perDefecte = actual?.visit_id ?? p.visites[p.visites.length - 1]?.visit_id;
  const inicials = () => new Set(obertes ?? (perDefecte ? [perDefecte] : []));
  const oberta = (v: string) => (obertes ? obertes.has(v) : v === perDefecte);
  const alternar = (v: string) => {
    const nou = inicials();
    if (nou.has(v)) nou.delete(v);
    else nou.add(v);
    setObertes(nou);
  };
  const mostrarVisita = (v: string) => {
    setPestanya("visites");
    setObertes(inicials().add(v));
    setTimeout(() => document.getElementById(`visita-${v}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const aesActius = p.registres_clinics.filter((r) => r.tipus === "AE" && r.estat === "actiu").length;
  const solObertes = p.sollicituds.filter((x) => x.estat !== "resolta").length;
  const avisos = alertesDe(p.id, alertes);
  const fites = p.historial.filter((h) => h.accio !== "sollicitud").length + p.sollicituds.length + p.historial_disponibilitat.length;
  const registre = potRegistre && actual ? `/visita/${p.id}/${actual.visit_id}` : null;

  return (
    <>
      {tornar}

      {/* Qui és i en quin punt de l'assaig està */}
      <section className={cx(s.heroi, "mb-4")}>
        <Ones />
        <div className={s.heroiFoto}>
          <FotoParticipant id={p.id} mida="xl" className={s.fotoOmple} />
        </div>
        <div className={s.heroiCos}>
          <div className={cx(s.heroiCap, "flex flex-wrap items-center gap-x-4 gap-y-2")}>
            <h1 className={s.codi}>{p.id}</h1>
            <Estat to={FASE[p.fase].to} className="self-center! text-sm">
              {FASE[p.fase].text}
            </Estat>
            {registre && (
              <BotoEnllac href={registre} variant="principal" className="ml-auto max-[720px]:hidden">
                Obrir registre de visita
              </BotoEnllac>
            )}
          </div>
          <dl className={s.fets}>
            <Fet etiqueta="Visita actual" valor={actual ? actual.nom : "Ha fet totes les visites"} detall={`Visita ${index + 1} de ${p.visites.length}`} to="ruta" />
            <Fet
              etiqueta="Propera cita"
              valor={p.propera_cita ? capitalitza(dataAmbDia(p.propera_cita.inici)) : "Cap de programada"}
              detall={p.propera_cita ? `A les ${hora(p.propera_cita.inici)}${avui ? `, ${quan(avui, p.propera_cita.inici).toLowerCase()}` : ""}` : undefined}
            />
            <Fet
              etiqueta="D0, administració basal"
              valor={p.d0 ? dataLlarga(p.d0) : "Per fixar"}
              detall={
                p.d0
                  ? p.d0 === p.d0_preferit
                    ? "El dia que preferia"
                    : `Preferia el ${dataNum(p.d0_preferit, false)}`
                  : `Preferit ${dataNum(p.d0_preferit, false)}, marge ${dataNum(p.d0_rang.inici, false)}–${dataNum(p.d0_rang.fi, false)}`
              }
            />
            {p.pendents_programar > 0 ? (
              <Fet etiqueta="Agenda" valor={plural(p.pendents_programar, "activitat sense data", "activitats sense data")} detall="Cal planificar-les" to="pendent" />
            ) : (
              <Fet etiqueta="Agenda" valor="Completa" detall={`${plural(p.activitats_total, "activitat", "activitats")} en ${plural(p.dies_presencials, "dia", "dies")}`} to="valid" />
            )}
          </dl>
          {(aesActius > 0 || solObertes > 0 || avisos.length > 0) && (
            <ul className="col-span-full mt-5 flex flex-wrap gap-2" aria-label="Cal atenció">
              {aesActius > 0 && (
                <li>
                  <button type="button" onClick={() => setPestanya("clinica")} className="rounded-full bg-pendent-clar px-3 py-1 text-sm font-semibold text-pendent hover:underline">
                    {aesActius === 1 ? "Un efecte advers actiu" : `${aesActius} efectes adversos actius`}
                  </button>
                </li>
              )}
              {solObertes > 0 && (
                <li>
                  <button type="button" onClick={() => setPestanya("historial")} className="rounded-full bg-[#f6eafa] px-3 py-1 text-sm font-semibold text-[#8a3e8c] hover:underline">
                    {solObertes === 1 ? "Una sol·licitud per resoldre" : `${solObertes} sol·licituds per resoldre`}
                  </button>
                </li>
              )}
              {avisos.map((a) => (
                <li
                  key={a.id}
                  className={cx("rounded-full px-3 py-1 text-sm font-semibold", a.tipus === "critica" || a.tipus === "conflicte" ? "bg-conflicte-clar text-conflicte" : "bg-info-clar text-info")}
                >
                  {senseCodi(p.id, a.titol)}
                </li>
              ))}
            </ul>
          )}
          {registre && (
            <BotoEnllac href={registre} variant="principal" className="col-span-full mt-1 min-[721px]:hidden">
              Obrir registre de visita
            </BotoEnllac>
          )}
        </div>
      </section>

      {/* Recorregut: una parada per visita */}
      <section className="mb-8 rounded-[15px] bg-superficie px-5 pb-4 pt-4">
        <header className="mb-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2 className="text-base font-semibold">Recorregut</h2>
          <LlegendaRuta />
        </header>
        <RutaVisites visites={p.visites} actual={p.visita_actual} avui={avui} oberta={(v) => pestanya === "visites" && oberta(v)} onSelect={mostrarVisita} />
      </section>

      <div className="mb-4 overflow-x-auto [&_button]:whitespace-nowrap">
        <Pestanyes<Pestanya>
          etiqueta="Informació del participant"
          valor={pestanya}
          canviar={setPestanya}
          opcions={[
            { id: "visites", text: NOM_PESTANYA.visites, compte: p.visites.length },
            { id: "disponibilitat", text: NOM_PESTANYA.disponibilitat },
            { id: "clinica", text: NOM_PESTANYA.clinica },
            { id: "historial", text: NOM_PESTANYA.historial, compte: fites },
          ]}
        />
      </div>
      <div role="tabpanel" aria-label={NOM_PESTANYA[pestanya]}>
        {pestanya === "visites" && <LlistaVisites p={p} oberta={oberta} alternar={alternar} potRegistre={potRegistre} />}
        {pestanya === "disponibilitat" && <DisponibilitatParticipant p={p} />}
        {pestanya === "clinica" && <InformacioClinica p={p} />}
        {pestanya === "historial" && <HistorialParticipant p={p} potHistorialGeneral={identitat.rol === "coordinacio"} />}
      </div>
    </>
  );
}

function Fet({ etiqueta, valor, detall, to }: { etiqueta: string; valor: string; detall?: string; to?: "ruta" | "valid" | "pendent" }) {
  return (
    <div data-to={to}>
      <dt>{etiqueta}</dt>
      <dd>{valor}</dd>
      {detall && <dd>{detall}</dd>}
    </div>
  );
}

/** Línies d'ona de Tàndem, molt suaus, al fons de la capçalera. */
function Ones() {
  return (
    <svg viewBox="0 0 300 160" preserveAspectRatio="none" aria-hidden="true" className={s.ones}>
      {Array.from({ length: 16 }, (_, n) => (
        <path
          key={n}
          d={`M-10 ${110 + n * 1.2} C60 ${10 + n * 5} 130 ${190 - n * 4} 200 ${80 - n * 1.4} S280 ${120 - n * 2} 320 ${60 + n * 2}`}
          stroke="currentColor"
          strokeWidth=".7"
          fill="none"
          opacity={0.05 + n / 220}
        />
      ))}
    </svg>
  );
}
