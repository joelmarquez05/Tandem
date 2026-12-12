"use client";

import { useState } from "react";
import { Carregant, ErrorCaixa, Estat } from "@/components/ui";
import {
  DialegCanvi,
  ESTAT_SOL_PORTAL,
  PropereVisita,
  edificis,
  textActivitat,
} from "@/features/portal/Portal";
import { useApi } from "@/lib/api";
import { dataAmbDia, dataHora } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Jornada, Portal } from "@/types/api";

const PREGUNTES = [
  {
    q: "Què he de portar?",
    a: "La targeta sanitària, la llista de medicaments que pren i, si en té, les ulleres o l'audiòfon. Porti roba còmoda.",
  },
  {
    q: "Quant de temps hi seré?",
    a: "A cada visita li indiquem l'hora d'arribada i l'hora aproximada de sortida. Entre prova i prova pot haver-hi estones d'espera.",
  },
  {
    q: "Puc venir acompanyat?",
    a: "Sí, sempre pot venir acompanyat. Alguns dies li demanarem expressament que vingui amb la persona que l'acompanya habitualment.",
  },
  {
    q: "I si aquell dia no em trobo bé?",
    a: "Truqui a l'equip de l'estudi abans de venir. Valorarem amb vostè si cal canviar la visita.",
  },
  {
    q: "Tinc dubtes sobre el tractament o els resultats",
    a: "Aquestes preguntes les ha de respondre l'equip mèdic. Truqui'ns o pregunti-ho el dia de la visita.",
  },
];

export default function PortalPage() {
  const { identitat } = useIdentitat();
  const pid = identitat.participant_id;
  const { data, error, isLoading, mutate } = useApi<Portal>(
    pid ? `/api/portal/${pid}` : null,
  );
  const [canvi, setCanvi] = useState<Jornada | null>(null);
  const [totes, setTotes] = useState(false);

  if (!pid)
    return (
      <p className="p-8 text-lg">
        Aquest espai és per als participants de l&apos;estudi.
      </p>
    );
  if (error)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <ErrorCaixa error={error} />
      </div>
    );
  if (isLoading || !data) return <Carregant />;

  const futures = data.jornades.filter((j) => !j.passada);
  const fetes = data.jornades.filter((j) => j.passada);
  const [propera, ...resta] = futures;

  return (
    <main
      id="contingut"
      className="mx-auto max-w-3xl space-y-10 px-5 pb-20 pt-8 text-lg leading-relaxed sm:px-8"
    >
      <header>
        <h1 className="text-3xl font-bold">Hola</h1>
        <p className="mt-1 text-tinta-2">
          Aquí trobarà les seves visites de l&apos;estudi i podrà avisar-nos si
          necessita canviar-ne alguna.
        </p>
      </header>

      {propera ? (
        <PropereVisita
          j={propera}
          onCanvi={() => setCanvi(propera)}
          onConfirmat={() => mutate()}
          canviDemanat={data.sollicituds.some(
            (x) =>
              x.estat !== "resolta" &&
              propera.activitats.some((c) => c.id === x.booking_id),
          )}
        />
      ) : (
        <p className="rounded-[var(--radius-panel)] border border-linia bg-superficie p-6">
          Ara mateix no té cap visita programada. L&apos;equip es posarà en
          contacte amb vostè.
        </p>
      )}

      {resta.length > 0 && (
        <section aria-labelledby="properes">
          <h2 id="properes" className="mb-3 text-2xl font-bold">
            Properes visites
          </h2>
          <ul className="divide-y divide-linia rounded-[var(--radius-panel)] border border-linia bg-superficie">
            {(totes ? resta : resta.slice(0, 3)).map((j) => (
              <li
                key={j.data}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div>
                  <p className="font-semibold first-letter:uppercase">
                    {dataAmbDia(j.data)}
                  </p>
                  <p className="text-tinta-2">
                    De {j.arribada} a {j.sortida}, {edificis(j)}
                  </p>
                  <p className="text-base text-tinta-2">
                    {j.activitats.map(textActivitat).join(". ")}.
                  </p>
                  {j.acompanyant && (
                    <p className="text-base font-semibold text-pendent">
                      Vingui acompanyat
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setCanvi(j)}
                  className="shrink-0 text-base font-semibold text-ruta underline-offset-4 hover:underline"
                >
                  Canviar aquesta visita
                </button>
              </li>
            ))}
          </ul>
          {resta.length > 3 && (
            <button
              onClick={() => setTotes((x) => !x)}
              className="mt-3 font-semibold text-ruta underline-offset-4 hover:underline"
            >
              {totes
                ? "Mostrar només les tres primeres"
                : `Veure totes les visites (${resta.length})`}
            </button>
          )}
        </section>
      )}

      {fetes.length > 0 && (
        <details className="rounded-[var(--radius-panel)] border border-linia bg-superficie px-5 py-4">
          <summary className="cursor-pointer text-xl font-semibold">
            Visites fetes ({fetes.length})
          </summary>
          <ul className="mt-3 space-y-2 text-tinta-2">
            {fetes.map((j) => (
              <li key={j.data}>
                <span className="first-letter:uppercase">
                  {dataAmbDia(j.data)}
                </span>
                , {j.visita}
              </li>
            ))}
          </ul>
        </details>
      )}

      <section aria-labelledby="missatges">
        <h2 id="missatges" className="mb-3 text-2xl font-bold">
          Missatges de l&apos;equip
        </h2>
        {data.notificacions.length ? (
          <ul className="space-y-3">
            {data.notificacions.map((n) => (
              <li
                key={n.id}
                className="rounded-[var(--radius-panel)] border border-linia bg-superficie px-5 py-4"
              >
                <p className="font-semibold">{n.titol}</p>
                <p>{n.cos}</p>
                <p className="mt-1 text-base text-tinta-3">{dataHora(n.at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-tinta-2">No té cap missatge nou.</p>
        )}
      </section>

      <section aria-labelledby="sollicituds">
        <h2 id="sollicituds" className="mb-3 text-2xl font-bold">
          Les meves sol·licituds
        </h2>
        {data.sollicituds.length ? (
          <ul className="space-y-3">
            {data.sollicituds.map((s) => {
              const e = ESTAT_SOL_PORTAL[s.estat];
              return (
                <li
                  key={s.id}
                  className="rounded-[var(--radius-panel)] border border-linia bg-superficie px-5 py-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {s.tipus === "no_puc_venir"
                        ? "No podré venir"
                        : "Canvi de visita"}
                    </p>
                    <Estat to={e.to}>{e.text}</Estat>
                  </div>
                  {s.cita && (
                    <p className="text-tinta-2">
                      Visita del{" "}
                      <span className="first-letter:lowercase">
                        {dataAmbDia(s.cita.inici.slice(0, 10))}
                      </span>
                    </p>
                  )}
                  {s.motiu && (
                    <p className="text-base text-tinta-2">{s.motiu}</p>
                  )}
                  <p className="text-base text-tinta-3">
                    Enviada el {dataHora(s.creat_at)}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-tinta-2">No ha enviat cap petició.</p>
        )}
      </section>

      <section
        aria-labelledby="contacte"
        className="rounded-[var(--radius-panel)] bg-ruta-clar px-6 py-6"
      >
        <h2 id="contacte" className="text-2xl font-bold">
          Contacte i preguntes freqüents
        </h2>
        <p className="mt-2">
          Equip de l&apos;estudi:{" "}
          <a
            href={`tel:${data.contacte.telefon.replace(/\s/g, "")}`}
            className="font-bold text-ruta-fosc underline underline-offset-4"
          >
            {data.contacte.telefon}
          </a>
          <span className="block text-tinta-2">{data.contacte.horari}</span>
          <span className="block text-tinta-2">{data.contacte.correu}</span>
        </p>
        <div className="mt-5 space-y-2">
          {PREGUNTES.map((p) => (
            <details
              key={p.q}
              className="rounded-[var(--radius-control)] bg-superficie px-4 py-3"
            >
              <summary className="cursor-pointer font-semibold">{p.q}</summary>
              <p className="mt-2 text-tinta-2">{p.a}</p>
            </details>
          ))}
        </div>
      </section>

      <DialegCanvi
        j={canvi}
        obert={!!canvi}
        tancar={() => setCanvi(null)}
        enviat={() => mutate()}
      />
    </main>
  );
}
