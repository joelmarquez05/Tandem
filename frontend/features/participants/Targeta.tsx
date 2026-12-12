"use client";

import Link from "next/link";
import { CalendarX2 } from "lucide-react";
import { FotoParticipant } from "@/components/imatges";
import { Estat, cx } from "@/components/ui";
import { ESTAT_VISITA, FASE } from "@/lib/etiquetes";
import { DIES, capitalitza, diaSetmanaIso, hora, mesCurt, parseData, plural } from "@/lib/format";
import type { Alerta, ParticipantResum } from "@/types/api";
import { quan, visitaActual } from "./format";
import s from "./participants.module.css";

/** Targeta d'un participant a la galeria: foto, fase, el pròxim pas i el progrés per les visites. */
export function TargetaParticipant({ p, avui, alertes }: { p: ParticipantResum; avui: string | null; alertes: Alerta[] }) {
  const greu = alertes.some((a) => a.tipus === "critica" || a.tipus === "conflicte");
  return (
    <Link href={`/participants/${p.id}`} className={s.targeta}>
      <div className={s.fotoMarc}>
        <FotoParticipant id={p.id} mida="xl" className={s.fotoOmple} />
        {alertes.length > 0 && (
          <span className={cx(s.avis, greu && s.avisGreu)} title={alertes.map((a) => a.titol).join("\n")}>
            {plural(alertes.length, "avís", "avisos")}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-4 px-4 pb-4 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[1.65rem] font-bold leading-none tracking-[-0.045em]">{p.id}</span>
          <Estat to={FASE[p.fase].to}>{FASE[p.fase].text}</Estat>
        </div>
        <ProperPas p={p} avui={avui} />
        <Trams p={p} />
      </div>
    </Link>
  );
}

function ProperPas({ p, avui }: { p: ParticipantResum; avui: string | null }) {
  if (p.pendents_programar > 0) {
    return (
      <div className="flex items-center gap-3">
        <span className={cx(s.full, s.fullAvis)} aria-hidden>
          <CalendarX2 size={22} strokeWidth={1.8} />
        </span>
        <span className="min-w-0 text-sm leading-snug">
          <span className="block font-bold text-pendent">Agenda incompleta</span>
          <span className="block text-tinta-2">{plural(p.pendents_programar, "activitat sense data", "activitats sense data")}</span>
        </span>
      </div>
    );
  }
  const c = p.propera_cita;
  if (!c) {
    return (
      <div className="flex items-center gap-3">
        <span className={cx(s.full, s.fullNeutre)} aria-hidden>
          <CalendarX2 size={22} strokeWidth={1.8} />
        </span>
        <span className="text-sm leading-snug text-tinta-2">{p.fase === "finalitzat" ? "Ha acabat l'estudi" : "Sense cites programades"}</span>
      </div>
    );
  }
  const d = parseData(c.inici);
  return (
    <div className="flex items-center gap-3">
      <span className={s.full} aria-hidden>
        <small>{mesCurt(d.getUTCMonth())}</small>
        <strong>{d.getUTCDate()}</strong>
      </span>
      <span className="min-w-0 text-sm leading-snug">
        <span className="sr-only">Propera cita: </span>
        <span className="tabular block font-bold">
          {capitalitza(DIES[diaSetmanaIso(c.inici) - 1])}, {hora(c.inici)}
        </span>
        <span className="block text-tinta-2">{avui ? quan(avui, c.inici) : `${d.getUTCDate()} ${mesCurt(d.getUTCMonth())}`}</span>
      </span>
    </div>
  );
}

function Trams({ p }: { p: ParticipantResum }) {
  const { visita, index } = visitaActual(p);
  return (
    <div className="mt-auto">
      <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
        <span className="truncate font-semibold">{visita ? visita.nom : "Recorregut complet"}</span>
        <span className="tabular shrink-0 text-tinta-3">
          visita {index + 1} de {p.visites.length}
        </span>
      </div>
      <div className={s.trams} aria-hidden>
        {p.visites.map((v) => (
          <span key={v.visit_id} data-estat={v.estat} data-actual={v.visit_id === p.visita_actual || undefined} title={`${v.nom}: ${ESTAT_VISITA[v.estat].text.toLowerCase()}`} />
        ))}
      </div>
    </div>
  );
}
