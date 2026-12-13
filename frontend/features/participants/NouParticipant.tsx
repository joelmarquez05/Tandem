"use client";

import { useState } from "react";
import { avisar, Boto, Calaix, Camp, controlCls, ErrorCaixa } from "@/components/ui";
import { apiSend } from "@/lib/api";
import { capitalitza, DIES, sumaDies } from "@/lib/format";

const DIES_LABORABLES = [1, 2, 3, 4, 5];

export function NouParticipant({ avui, tancar, onCreat }: { avui: string; tancar: () => void; onCreat: () => void }) {
  const [d0, setD0] = useState(() => sumaDies(avui, 14));
  const [dies, setDies] = useState(DIES_LABORABLES);
  const [franja, setFranja] = useState("flexible");
  const [acompanyant, setAcompanyant] = useState(false);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<unknown>(null);

  function seleccionarDia(dia: number) {
    setDies((actuals) => actuals.includes(dia) ? actuals.filter((valor) => valor !== dia) : [...actuals, dia]);
  }

  async function crear(event: React.FormEvent) {
    event.preventDefault();
    if (enviant) return;
    if (!d0 || d0 < avui) {
      setError(new Error("Tria una data basal igual o posterior a la data de simulació."));
      return;
    }
    if (!dies.length) {
      setError(new Error("Selecciona almenys un dia laborable."));
      return;
    }

    setEnviant(true);
    setError(null);
    try {
      const { id } = await apiSend<{ id: string }>("POST", "/api/participants", {
        d0_preferit: d0,
        dies,
        franja,
        acompanyant_nps: acompanyant,
      });
      avisar(`Participant ${id} creat`, "valid");
      onCreat();
    } catch (err) {
      setError(err);
      setEnviant(false);
    }
  }

  return (
    <Calaix obert tancar={() => !enviant && tancar()} titol="Nou participant de demo" amplada="max-w-lg">
      <form className="space-y-5" noValidate onSubmit={crear}>
        <p className="text-sm text-tinta-2">La fitxa fictícia tindrà un codi automàtic i quedarà pendent de planificació.</p>
        <Camp etiqueta="Data basal preferida (D0)" obligatori>
          {(id) => (
            <input id={id} type="date" data-autofocus min={avui} value={d0} onChange={(e) => setD0(e.target.value)} className={controlCls} required />
          )}
        </Camp>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Dies disponibles</legend>
          <div className="flex flex-wrap gap-2">
            {DIES_LABORABLES.map((dia) => (
              <label key={dia} className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-linia px-2.5 py-1.5 text-sm">
                <input type="checkbox" checked={dies.includes(dia)} onChange={() => seleccionarDia(dia)} className="accent-[var(--color-ruta)]" />
                {capitalitza(DIES[dia - 1])}
              </label>
            ))}
          </div>
        </fieldset>
        <Camp etiqueta="Franja disponible">
          {(id) => (
            <select id={id} className={controlCls} value={franja} onChange={(e) => setFranja(e.target.value)}>
              <option value="flexible">Horari flexible (08:00–18:00)</option>
              <option value="mati">Matí (08:00–13:00)</option>
              <option value="tarda">Tarda (13:00–18:00)</option>
            </select>
          )}
        </Camp>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={acompanyant} onChange={(e) => setAcompanyant(e.target.checked)} className="accent-[var(--color-ruta)]" />
          Necessita acompanyant a Neuropsicologia
        </label>
        <ErrorCaixa error={error} />
        <div className="flex justify-end gap-2 border-t border-linia pt-4">
          <Boto type="button" variant="fantasma" disabled={enviant} onClick={tancar}>Cancel·la</Boto>
          <Boto type="submit" variant="principal" carregant={enviant} disabled={enviant}>Crea el participant</Boto>
        </div>
      </form>
    </Calaix>
  );
}
