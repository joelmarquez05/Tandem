"use client";

import { Boto, Codi, controlCls, cx } from "@/components/ui";
import { dataNum, hora } from "@/lib/format";
import type { CampPlantilla, SeccioVisita } from "@/types/api";

export type Valors = Record<string, unknown>;

/** Renderitza un camp de plantilla segons el seu tipus. */
export function CampVisita({
  camp,
  valors,
  setValor,
  resultats,
  desactivat,
}: {
  camp: CampPlantilla;
  valors: Valors;
  setValor: (id: string, v: unknown) => void;
  resultats: SeccioVisita[];
  desactivat?: boolean;
}) {
  const v = valors[camp.id];
  const id = `camp-${camp.id}`;
  const etiqueta = (
    <span className="block text-sm font-semibold">
      {camp.etiqueta}
      {camp.unitat && <span className="font-normal text-tinta-2"> ({camp.unitat})</span>}
      {camp.obligatori && <span className="ml-1 font-normal text-tinta-3">(obligatori)</span>}
    </span>
  );
  const ajuda = camp.ajuda && <span className="mt-1 block text-xs text-tinta-3">{camp.ajuda}</span>;

  switch (camp.tipus) {
    case "boolea":
      return (
        <label htmlFor={id} className="flex items-start gap-3 py-1">
          <input id={id} type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--color-ruta)]" checked={v === true} disabled={desactivat} onChange={(e) => setValor(camp.id, e.target.checked)} />
          <span>
            {etiqueta}
            {ajuda}
          </span>
        </label>
      );
    case "text":
      return (
        <label htmlFor={id} className="block space-y-1.5">
          {etiqueta}
          <input id={id} className={controlCls} value={(v as string) ?? ""} disabled={desactivat} onChange={(e) => setValor(camp.id, e.target.value)} />
          {ajuda}
        </label>
      );
    case "text_llarg":
      return (
        <label htmlFor={id} className="block space-y-1.5">
          {etiqueta}
          <textarea id={id} rows={3} className={controlCls} value={(v as string) ?? ""} disabled={desactivat} onChange={(e) => setValor(camp.id, e.target.value)} />
          {ajuda}
        </label>
      );
    case "nombre": {
      const n = v === "" || v == null ? null : Number(v);
      const fora = n != null && ((camp.min != null && n < camp.min) || (camp.max != null && n > camp.max));
      return (
        <label htmlFor={id} className="block space-y-1.5">
          {etiqueta}
          <input
            id={id}
            type="number"
            inputMode="decimal"
            step={camp.decimals ? 1 / 10 ** camp.decimals : 1}
            min={camp.min}
            max={camp.max}
            className={cx(controlCls, "tabular max-w-40", fora && "border-pendent")}
            value={(v as number | string) ?? ""}
            disabled={desactivat}
            onChange={(e) => setValor(camp.id, e.target.value === "" ? "" : Number(e.target.value))}
          />
          {fora && (
            <span className="block text-xs font-semibold text-pendent">
              Fora del rang habitual ({camp.min}–{camp.max}). Revisa el valor.
            </span>
          )}
          {ajuda}
        </label>
      );
    }
    case "hora":
      return (
        <label htmlFor={id} className="block space-y-1.5">
          {etiqueta}
          <input id={id} type="time" step={300} className={cx(controlCls, "tabular max-w-40")} value={(v as string) ?? ""} disabled={desactivat} onChange={(e) => setValor(camp.id, e.target.value)} />
          {ajuda}
        </label>
      );
    case "opcions":
      return (
        <fieldset className="space-y-1.5">
          <legend>{etiqueta}</legend>
          <div className="space-y-1">
            {camp.opcions?.map((o) => (
              <label key={o} className="flex items-center gap-2.5 text-sm">
                <input type="radio" name={id} className="h-4 w-4 accent-[var(--color-ruta)]" checked={v === o} disabled={desactivat} onChange={() => setValor(camp.id, o)} />
                {o}
              </label>
            ))}
          </div>
          {ajuda}
        </fieldset>
      );
    case "llista_ae": {
      const llista = (Array.isArray(v) ? v : []) as { descripcio: string }[];
      return (
        <fieldset className="space-y-2">
          <legend>{etiqueta}</legend>
          {llista.map((ae, i) => (
            <div key={i} className="flex gap-2">
              <input
                aria-label={`Descripció del nou esdeveniment advers ${i + 1}`}
                className={controlCls}
                value={ae.descripcio}
                placeholder="Descripció de l'esdeveniment"
                disabled={desactivat}
                onChange={(e) => setValor(camp.id, llista.map((x, j) => (j === i ? { descripcio: e.target.value } : x)))}
              />
              <Boto type="button" mida="sm" variant="fantasma" className="h-auto" disabled={desactivat} onClick={() => setValor(camp.id, llista.filter((_, j) => j !== i))}>
                Treure
              </Boto>
            </div>
          ))}
          <Boto type="button" mida="sm" disabled={desactivat} onClick={() => setValor(camp.id, [...llista, { descripcio: "" }])}>
            Afegir esdeveniment advers
          </Boto>
          {ajuda}
        </fieldset>
      );
    }
    case "revisio_resultats": {
      const marcats = (v && typeof v === "object" ? v : {}) as Record<string, boolean>;
      const amb = resultats.filter((s) => s.resultat);
      return (
        <fieldset className="space-y-1.5">
          <legend>{etiqueta}</legend>
          {!amb.length && <p className="text-sm text-tinta-3">Aquesta visita no té resultats que calgui revisar.</p>}
          {amb.map((s) => {
            const r = s.resultat!;
            const disponible = r.estat === "disponible";
            return (
              <label key={s.activity_id} className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[var(--color-ruta)]"
                  checked={marcats[s.activity_id] === true}
                  disabled={desactivat}
                  onChange={(e) => setValor(camp.id, { ...marcats, [s.activity_id]: e.target.checked })}
                />
                <span>
                  {r.nom} <Codi>{s.activity_id}</Codi>
                  <span className={cx("block text-xs", disponible ? "text-valid" : "text-pendent")}>
                    {disponible ? "Disponible" : r.estat === "pendent_prova" ? "La prova encara no s'ha fet" : `Disponible a partir del ${dataNum(r.disponible_at, false)} a les ${hora(r.disponible_at)}`}
                  </span>
                </span>
              </label>
            );
          })}
          {ajuda}
        </fieldset>
      );
    }
    default:
      // revisio_ae i revisio_conmed es mostren al bloc d'informació prèvia
      return null;
  }
}
