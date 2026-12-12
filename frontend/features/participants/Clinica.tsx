"use client";

import { Activity } from "lucide-react";
import { Buit, Panell } from "@/components/ui";
import type { ParticipantDetall, RegistreClinic } from "@/types/api";

/** Informació clínica resumida: efectes adversos, medicació i puntuacions. */
export function InformacioClinica({ p }: { p: ParticipantDetall }) {
  const r = p.registres_clinics;
  const nomVisita = (id: string) => p.visites.find((v) => v.visit_id === id)?.nom ?? id;

  if (!r.length) {
    return (
      <div className="rounded-[15px] bg-superficie">
        <Buit titol="Encara no hi ha registres clínics">Apareixeran aquí quan es validi el registre d&apos;una visita.</Buit>
      </div>
    );
  }

  const actius = r.filter((x) => x.tipus === "AE" && x.estat === "actiu");
  const tancats = r.filter((x) => x.tipus === "AE" && x.estat !== "actiu");
  const med = r.filter((x) => x.tipus === "CONMED");
  const nps = r.filter((x) => x.tipus === "NPS");
  const altres = r.filter((x) => !["AE", "CONMED", "NPS"].includes(x.tipus));

  return (
    <div className="space-y-4">
      {actius.length > 0 && (
        <section className="flex gap-4 rounded-[15px] bg-pendent-clar px-5 py-4">
          <Activity size={22} className="mt-0.5 shrink-0 text-pendent" aria-hidden />
          <div>
            <h2 className="font-bold text-pendent">{actius.length === 1 ? "Un efecte advers actiu" : `${actius.length} efectes adversos actius`}</h2>
            <ul className="mt-1 space-y-0.5 text-sm">
              {actius.map((a) => (
                <li key={a.id}>
                  <span className="font-semibold">{a.valor}</span>
                  <span className="text-tinta-2">, des de la visita {nomVisita(a.visit_id)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-sm text-tinta-2">{actius.length === 1 ? "Cal revisar-lo" : "Cal revisar-los"} a la propera visita.</p>
          </div>
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Llista titol="Medicació concomitant" buit="Sense medicació registrada" items={med} nomVisita={nomVisita} />
        <Llista titol="Puntuacions neuropsicològiques" buit="Sense puntuacions" items={nps} nomVisita={nomVisita} />
        <Llista titol="Efectes adversos tancats" buit="Cap" items={tancats} nomVisita={nomVisita} />
      </div>
      {altres.length > 0 && <Llista titol="Altres registres" buit="" items={altres} nomVisita={nomVisita} />}
      <p className="text-xs text-tinta-3">Registres sintètics de demostració.</p>
    </div>
  );
}

function Llista({ titol, buit, items, nomVisita }: { titol: string; buit: string; items: RegistreClinic[]; nomVisita: (id: string) => string }) {
  return (
    <Panell titol={titol}>
      {items.length ? (
        <ul className="divide-y divide-linia text-sm">
          {items.map((a) => (
            <li key={a.id} className="px-5 py-2.5">
              <p className="font-semibold">{a.valor}</p>
              <p className="text-xs text-tinta-3">Visita {nomVisita(a.visit_id)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-tinta-2">{buit}</p>
      )}
    </Panell>
  );
}
