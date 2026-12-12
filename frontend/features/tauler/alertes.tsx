"use client";

import Link from "next/link";
import { useState } from "react";
import { apiSend, refrescarTot } from "@/lib/api";
import { TIPUS_ALERTA } from "@/lib/etiquetes";
import { useIdentitat } from "@/lib/rol";
import type { Alerta } from "@/types/api";
import { avisar, Boto, cx, Estat } from "@/components/ui";

const BARRA: Record<string, string> = {
  critica: "bg-conflicte",
  conflicte: "bg-conflicte",
  pendent_validacio: "bg-pendent",
  operativa: "bg-info",
  preventiva: "bg-pendent",
  informativa: "bg-linia-forta",
};

/** "Què cal fer ara": alertes ordenades per prioritat; coordinació les pot prioritzar i marcar com a revisades. */
export function LlistaAlertes({ alertes, limit }: { alertes: Alerta[]; limit?: number }) {
  const { identitat } = useIdentitat();
  const [totes, setTotes] = useState(false);
  const pendents = alertes.filter((a) => !a.revisada);
  const revisades = alertes.filter((a) => a.revisada);
  const visibles = totes || !limit ? pendents : pendents.slice(0, limit);
  const pot = identitat.rol === "coordinacio";

  async function patch(a: Alerta, body: Partial<Pick<Alerta, "revisada" | "prioritat">>, text: string) {
    try {
      await apiSend("PATCH", `/api/alertes/${encodeURIComponent(a.id)}`, body);
      await refrescarTot();
      avisar(text);
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No s'ha pogut actualitzar l'alerta", "conflicte");
    }
  }

  if (!alertes.length) {
    return <p className="px-5 py-8 text-sm text-tinta-2">No hi ha res pendent. Les alertes apareixen soles quan hi ha conflictes, propostes per validar o risc de saturació.</p>;
  }

  return (
    <div>
      <ul>
        {visibles.map((a) => (
          <li key={a.id} className="relative flex gap-4 border-t border-linia px-5 py-3.5 first:border-t-0">
            <span aria-hidden className={cx("absolute inset-y-3 left-0 w-1 rounded-r", BARRA[a.tipus])} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Estat to={TIPUS_ALERTA[a.tipus].to}>{TIPUS_ALERTA[a.tipus].text}</Estat>
                {a.prioritat === "alta" && <span className="text-xs font-semibold text-conflicte">Prioritat alta</span>}
                {a.prioritat === "baixa" && <span className="text-xs text-tinta-3">Prioritat baixa</span>}
              </div>
              <p className="mt-1 font-semibold leading-snug">{a.titol}</p>
              <p className="mt-0.5 max-w-prose text-sm text-tinta-2">{a.detall}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                {a.href && (
                  <Link href={a.href} className="text-sm font-semibold text-ruta hover:underline">
                    {a.accio ?? "Obrir"}
                  </Link>
                )}
                {pot && (
                  <>
                    <button className="text-sm text-tinta-2 hover:text-tinta hover:underline" onClick={() => patch(a, { revisada: true }, "Alerta marcada com a revisada")}>
                      Marcar com a revisada
                    </button>
                    {a.prioritat !== "alta" ? (
                      <button className="text-sm text-tinta-2 hover:text-tinta hover:underline" onClick={() => patch(a, { prioritat: "alta" }, "Prioritat augmentada")}>
                        Prioritzar
                      </button>
                    ) : (
                      <button className="text-sm text-tinta-2 hover:text-tinta hover:underline" onClick={() => patch(a, { prioritat: "normal" }, "Prioritat normal")}>
                        Treure prioritat
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {(limit && pendents.length > limit) || revisades.length ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-linia px-5 py-3 text-sm">
          {limit && pendents.length > limit && (
            <Boto mida="sm" variant="fantasma" onClick={() => setTotes((t) => !t)}>
              {totes ? "Mostrar menys" : `Mostrar les ${pendents.length} alertes`}
            </Boto>
          )}
          {revisades.length > 0 && <span className="text-tinta-3">{revisades.length} revisades</span>}
          {pot &&
            revisades.slice(0, 3).map((a) => (
              <button key={a.id} className="text-tinta-2 underline-offset-2 hover:underline" onClick={() => patch(a, { revisada: false }, "Alerta reoberta")}>
                Reobrir «{a.titol.slice(0, 32)}{a.titol.length > 32 ? "…" : ""}»
              </button>
            ))}
        </div>
      ) : null}
    </div>
  );
}
