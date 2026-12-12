"use client";

import { useState } from "react";
import { avisar, Boto, Calaix, controlCls, cx } from "@/components/ui";
import { apiSend } from "@/lib/api";
import { dataAmbDia, hora, minuts } from "@/lib/format";
import type { Jornada, Sollicitud } from "@/types/api";

/** Paraules planeres per a cada activitat, sense jerga clínica. */
const EXPLICACIO: Record<string, string> = {
  A01: "Conversa amb el metge sobre l'estudi i signatura del consentiment",
  A02: "Visita amb el metge per veure com es troba",
  A03: "Infermeria li prendrà la pressió, el pes i una petita mostra de sang",
  A04: "Proves de memòria i atenció amb la neuropsicòloga",
  A05: "Ressonància magnètica del cap",
  A06: "Prova d'imatge PET del cervell",
  A07: "Segona prova d'imatge PET del cervell",
  A08: "El metge li explicarà els resultats de les proves",
  A09: "Administració del tractament a l'hospital de dia",
  A10: "Visita de seguiment amb el metge",
};

export function textActivitat(c: Jornada["activitats"][number]) {
  return (
    EXPLICACIO[c.activity_id] ?? c.activitat_nom ?? "Activitat de l'estudi"
  );
}

export function duradaMin(c: { inici: string; fi: string }) {
  return Math.round(
    (new Date(c.fi).getTime() - new Date(c.inici).getTime()) / 60000,
  );
}

export function edificis(j: Jornada) {
  return j.edificis.length === 1
    ? `edifici ${j.edificis[0]}`
    : `edificis ${j.edificis.join(" i ")}`;
}

/** Bloc principal: la propera visita. */
export function PropereVisita({
  j,
  onCanvi,
  onConfirmat,
  canviDemanat,
}: {
  j: Jornada;
  onCanvi: () => void;
  onConfirmat: () => void;
  canviDemanat?: boolean;
}) {
  const [enviant, setEnviant] = useState(false);
  async function confirmar() {
    setEnviant(true);
    try {
      for (const c of j.activitats)
        await apiSend("POST", `/api/cites/${c.id}/confirmar`, {});
      avisar("Gràcies, hem rebut la confirmació.");
      onConfirmat();
    } catch {
      avisar(
        "No s'ha pogut enviar la confirmació. Torni-ho a provar o truqui a l'equip.",
        "conflicte",
      );
    } finally {
      setEnviant(false);
    }
  }
  return (
    <section
      aria-labelledby="propera"
      className="rounded-[var(--radius-panel)] border-2 border-ruta bg-superficie p-6 sm:p-8"
    >
      <h2 id="propera" className="text-lg font-semibold text-ruta">
        La propera visita
      </h2>
      <p className="mt-2 text-3xl font-bold first-letter:uppercase sm:text-4xl">
        {dataAmbDia(j.data)}
      </p>
      <p className="mt-3 text-xl">
        Arribi a les <strong className="tabular">{j.arribada}</strong>. Acabarà
        cap a les <strong className="tabular">{j.sortida}</strong>.
      </p>
      <p className="mt-1 text-lg text-tinta-2">
        Hospital de Sant Pau, {edificis(j)}. Visita: {j.visita}.
      </p>

      <h3 className="mt-6 text-lg font-semibold">Què farem</h3>
      <ol className="mt-2 space-y-3">
        {j.activitats.map((c) => (
          <li key={c.id} className="flex gap-4">
            <span className="tabular w-14 shrink-0 font-semibold">
              {hora(c.inici)}
            </span>
            <span>
              {textActivitat(c)}
              <span className="block text-base text-tinta-2">
                Uns {minuts(duradaMin(c))}, edifici {c.edifici}
              </span>
            </span>
          </li>
        ))}
      </ol>

      {j.acompanyant && (
        <p className="mt-6 rounded-[var(--radius-control)] bg-pendent-clar px-4 py-3">
          <strong>Vingui acompanyat.</strong> Aquest dia la persona que
          l&apos;acompanya habitualment també ha de respondre unes preguntes.
        </p>
      )}

      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        {j.confirmada ? (
          <p className="flex items-center gap-2 text-lg font-semibold text-valid">
            <span
              aria-hidden
              className="inline-block h-3 w-3 rounded-full bg-valid"
            />
            Ens ha confirmat que hi vindrà
          </p>
        ) : (
          <Boto
            variant="principal"
            className="px-6 py-3 text-lg"
            carregant={enviant}
            onClick={confirmar}
          >
            Confirmo que hi aniré
          </Boto>
        )}
        {canviDemanat ? (
          <p className="text-base text-tinta-2">
            Ja ens ha demanat un canvi per a aquesta visita. L&apos;equip
            l&apos;està revisant.
          </p>
        ) : (
          <Boto className="px-6 py-3 text-lg" onClick={onCanvi}>
            Necessito canviar-la
          </Boto>
        )}
      </div>
    </section>
  );
}

/** Diàleg per demanar un canvi o avisar que no pot venir. */
export function DialegCanvi({
  j,
  obert,
  tancar,
  enviat,
}: {
  j: Jornada | null;
  obert: boolean;
  tancar: () => void;
  enviat: () => void;
}) {
  const [tipus, setTipus] = useState<"no_puc_venir" | "canvi">("canvi");
  const [motiu, setMotiu] = useState("");
  const [pref, setPref] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [fet, setFet] = useState(false);

  async function enviar() {
    if (!j) return;
    setEnviant(true);
    try {
      await apiSend("POST", "/api/sollicituds", {
        booking_id: j.activitats[0]?.id,
        tipus,
        motiu,
        preferencia: pref,
      });
      setFet(true);
      enviat();
    } catch {
      avisar(
        "No s'ha pogut enviar. Truqui a l'equip, si us plau.",
        "conflicte",
      );
    } finally {
      setEnviant(false);
    }
  }
  function tancarTot() {
    setFet(false);
    setMotiu("");
    setPref("");
    tancar();
  }

  return (
    <Calaix
      obert={obert}
      tancar={tancarTot}
      titol={fet ? "Hem rebut la seva petició" : "Canviar la visita"}
    >
      {fet ? (
        <div className="space-y-4 text-lg">
          <p>
            L&apos;equip de l&apos;estudi la revisarà i li proposarà una nova
            data.
          </p>
          <p>
            <strong>
              Fins que no li confirmem el canvi, la visita actual continua
              vigent.
            </strong>{" "}
            Rebrà un missatge quan estigui decidit.
          </p>
          <Boto
            variant="principal"
            className="px-6 py-3 text-lg"
            onClick={tancarTot}
          >
            Entesos
          </Boto>
        </div>
      ) : (
        j && (
          <form
            className="space-y-5 text-lg"
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
          >
            <p className="text-tinta-2">
              Visita del{" "}
              <span className="font-semibold text-tinta">
                {dataAmbDia(j.data)}
              </span>{" "}
              a les {j.arribada}.
            </p>
            <fieldset className="space-y-2">
              <legend className="mb-1 font-semibold">Què necessita?</legend>
              {(
                [
                  ["canvi", "Canviar el dia o l'hora"],
                  ["no_puc_venir", "No podré venir aquest dia"],
                ] as const
              ).map(([v, t]) => (
                <label
                  key={v}
                  className={cx(
                    "flex cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border px-4 py-3",
                    tipus === v ? "border-ruta bg-ruta-clar" : "border-linia",
                  )}
                >
                  <input
                    type="radio"
                    name="tipus"
                    className="h-5 w-5 accent-[var(--color-ruta)]"
                    checked={tipus === v}
                    onChange={() => setTipus(v)}
                  />
                  {t}
                </label>
              ))}
            </fieldset>
            <label className="block space-y-1.5">
              <span className="block font-semibold">Per què? (opcional)</span>
              <textarea
                rows={3}
                className={cx(controlCls, "text-lg")}
                value={motiu}
                onChange={(e) => setMotiu(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="block font-semibold">
                Quins dies o hores li van millor? (opcional)
              </span>
              <input
                className={cx(controlCls, "text-lg")}
                placeholder="Per exemple: dimarts al matí"
                value={pref}
                onChange={(e) => setPref(e.target.value)}
              />
            </label>
            <div className="flex gap-3">
              <Boto
                variant="principal"
                className="px-6 py-3 text-lg"
                carregant={enviant}
              >
                Enviar la petició
              </Boto>
              <Boto
                type="button"
                variant="fantasma"
                className="px-6 py-3 text-lg"
                onClick={tancarTot}
              >
                Cancel·lar
              </Boto>
            </div>
          </form>
        )
      )}
    </Calaix>
  );
}

export const ESTAT_SOL_PORTAL: Record<
  Sollicitud["estat"],
  { text: string; to: "pendent" | "info" | "valid" }
> = {
  pendent: { text: "Rebuda, pendent de revisar", to: "pendent" },
  en_gestio: { text: "L'equip hi està treballant", to: "info" },
  resolta: { text: "Resolta", to: "valid" },
};
