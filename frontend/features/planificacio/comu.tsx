"use client";

import Link from "next/link";
import { Codi, Estat } from "@/components/ui";
import { ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataHora } from "@/lib/format";
import type { Causa, EstatProposta, Proposta } from "@/types/api";

/** Llista compacta de propostes, reutilitzable a planificació i incidències. */
export function LlistaPropostes({ propostes }: { propostes: Proposta[] }) {
  return (
    <ul className="divide-y divide-linia">
      {propostes.map((p) => {
        const e = ESTAT_PROPOSTA[p.estat as EstatProposta] ?? { text: p.estat, to: "neutre" as const };
        return (
          <li key={p.id}>
            <Link href={`/propostes/${p.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-paper">
              <Codi>{p.id}</Codi>
              <span className="min-w-0 flex-1 font-semibold">{p.titol}</span>
              <span className="text-sm text-tinta-2">{p.tipus === "planificacio" ? "Planificació" : "Reprogramació"}</span>
              <span className="tabular text-sm text-tinta-3">{dataHora(p.creat_at)}</span>
              <Estat to={e.to}>{e.text}</Estat>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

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
