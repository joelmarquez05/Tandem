"use client";

import { Codi } from "@/components/ui";
import type { Causa } from "@/types/api";

export function LlistaCauses({ causes }: { causes: Causa[] }) {
  return (
    <ul className="space-y-3">
      {causes.map((c, i) => (
        <li key={i} className="border-l-4 border-conflicte bg-conflicte-clar/50 px-4 py-3">
          <p className="font-semibold text-tinta">{c.titol}</p>
          <p className="mt-0.5 max-w-prose text-sm text-tinta-2">{c.detall}</p>
          {c.regles?.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-tinta-3">
              Regles implicades
              {c.regles.map((r) => (
                <Codi key={r}>{r}</Codi>
              ))}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Barra de progrés del càlcul. */
export function Progres({ fet, total }: { fet: number; total: number }) {
  const pct = total ? Math.round((fet / total) * 100) : 0;
  return (
    <div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-paper-2" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={fet}>
        <div className="h-full rounded-full bg-ruta transition-[width] duration-500" style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <p className="tabular mt-1.5 text-sm text-tinta-2">
        {fet} de {total} càlculs fets
      </p>
    </div>
  );
}
