"use client";

import Link from "next/link";
import { CalendarClock, History, MessageSquare } from "lucide-react";
import { Estat } from "@/components/ui";
import { capitalitza, dataAmbDia, hora } from "@/lib/format";
import type { ParticipantDetall, Sollicitud } from "@/types/api";
import s from "./participants.module.css";

const SOL: Record<Sollicitud["tipus"], string> = {
  canvi: "Demana un canvi de cita",
  no_puc_venir: "Avisa que no pot venir",
  consulta: "Fa una consulta",
};

const ESTAT_SOL = {
  pendent: { text: "Pendent", to: "pendent" },
  en_gestio: { text: "En gestió", to: "info" },
  resolta: { text: "Resolta", to: "valid" },
} as const;

type Fita = { id: string; at: string; tipus: "canvi" | "sollicitud" | "disponibilitat"; titol: string; detall?: string; estat?: Sollicitud["estat"] };

/** Canvis de l'agenda, sol·licituds i canvis de disponibilitat, del més recent al més antic. */
export function HistorialParticipant({ p, potHistorialGeneral }: { p: ParticipantDetall; potHistorialGeneral: boolean }) {
  const fites: Fita[] = [
    ...p.historial
      .filter((h) => h.accio !== "sollicitud")
      .map((h): Fita => ({ id: h.id, at: h.at, tipus: "canvi", titol: h.descripcio, detall: [h.actor, h.motiu && `Motiu: ${h.motiu}`].filter(Boolean).join(". ") })),
    ...p.sollicituds.map((x): Fita => ({ id: x.id, at: x.creat_at, tipus: "sollicitud", titol: SOL[x.tipus] ?? "Sol·licitud", detall: x.motiu ? `«${x.motiu}»` : undefined, estat: x.estat })),
    ...p.historial_disponibilitat.map((h, i): Fita => ({ id: `disp-${i}`, at: h.at, tipus: "disponibilitat", titol: "Ha canviat la disponibilitat setmanal" })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const Icona = { canvi: History, sollicitud: MessageSquare, disponibilitat: CalendarClock };

  return (
    <div className="rounded-[15px] bg-superficie px-5 py-5">
      {!fites.length ? (
        <p className="text-sm text-tinta-2">Encara no hi ha cap canvi registrat per a aquest participant.</p>
      ) : (
        <ol className={`${s.cronologia} space-y-5`}>
          {fites.map((f) => {
            const I = Icona[f.tipus];
            return (
              <li key={f.id} className={s.fita}>
                <span className={s.fitaIcona} data-tipus={f.tipus} aria-hidden>
                  <I size={15} />
                </span>
                <div className="min-w-0 pt-1 text-sm">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{f.titol}</span>
                    {f.estat && <Estat to={ESTAT_SOL[f.estat].to}>{ESTAT_SOL[f.estat].text}</Estat>}
                  </p>
                  {f.detall && <p className="text-tinta-2">{f.detall}</p>}
                  <p className="tabular text-xs text-tinta-3">
                    {capitalitza(dataAmbDia(f.at, true))}, {hora(f.at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {potHistorialGeneral && (
        <Link href="/historial" className="mt-5 inline-flex text-sm font-semibold text-ruta hover:underline">
          Veure l&apos;historial de tot l&apos;assaig
        </Link>
      )}
    </div>
  );
}
