"use client";

import { Check, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FotoParticipant } from "@/components/imatges";
import { Boto, cx, ErrorCaixa } from "@/components/ui";
import { Cares, TitolBloc } from "@/features/planificacio/visual";
import { apiSend, refrescarTot } from "@/lib/api";
import { dataNum, plural } from "@/lib/format";
import type { Estrategia, ParticipantResum, Proposta } from "@/types/api";

const PER_DEFECTE = ["equilibrada", "menys_dies", "primera_data"];

const commuta = (llista: string[], v: string) => (llista.includes(v) ? llista.filter((x) => x !== v) : [...llista, v]);

export function PlanificarAgendes({ participants, estrategies }: { participants: ParticipantResum[]; estrategies: Estrategia[] }) {
  const router = useRouter();
  const pendents = useMemo(() => participants.filter((p) => p.pendents_programar > 0), [participants]);
  const [seleccio, setSeleccio] = useState<string[] | null>(null);
  const [triades, setTriades] = useState<string[]>(PER_DEFECTE);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const triats = (seleccio ?? pendents.map((p) => p.id)).filter((id) => pendents.some((p) => p.id === id));
  const activitats = pendents.filter((p) => triats.includes(p.id)).reduce((s, p) => s + p.pendents_programar, 0);

  async function calcular() {
    setEnviant(true);
    setError(null);
    try {
      const p = await apiSend<Proposta>("POST", "/api/planificacio", { participants: triats, estrategies: triades });
      refrescarTot();
      router.push(`/propostes/${p.id}`);
    } catch (e) {
      setError(e);
      setEnviant(false);
    }
  }

  if (!pendents.length)
    return (
      <section aria-labelledby="agendes">
        <TitolBloc id="agendes" titol="Agendes" />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[15px] border border-linia bg-superficie px-5 py-4">
          <CircleCheck size={22} className="text-valid" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Tots els participants tenen l&apos;agenda completa</p>
            <p className="text-sm text-tinta-2">Si un imprevist allibera cites, aquí podràs tornar-les a planificar.</p>
          </div>
          <Link href="/participants" aria-label="Veure els participants" className="rounded-full hover:opacity-80">
            <Cares ids={participants.map((p) => p.id)} max={10} />
          </Link>
        </div>
      </section>
    );

  return (
    <section aria-labelledby="agendes">
      <TitolBloc id="agendes" titol="Planificar agendes" compte={pendents.length}>
        Tria a qui vols planificar i com vols comparar. Les cites ja confirmades es mantenen.
      </TitolBloc>
      <div className="rounded-[15px] border border-linia bg-superficie">
        <div role="group" aria-labelledby="qui" className="px-5 pt-4">
          <p id="qui" className="mb-3 text-sm font-semibold">
            Participants amb activitats sense cita
          </p>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {pendents.map((p) => {
              const on = triats.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSeleccio(commuta(triats, p.id))}
                    className={cx(
                      "relative flex w-full items-center gap-3 rounded-[12px] border p-2.5 text-left transition-colors",
                      on ? "border-ruta bg-ruta-clar/60" : "border-linia bg-superficie text-tinta-3 hover:border-linia-forta",
                    )}
                  >
                    <FotoParticipant id={p.id} mida="md" className={cx(!on && "opacity-50 grayscale")} />
                    <span className="min-w-0">
                      <span className={cx("block font-bold", on && "text-tinta")}>{p.id}</span>
                      <span className="tabular block text-xs">{plural(p.pendents_programar, "activitat", "activitats")}</span>
                      <span className="tabular block text-xs">D0 {dataNum(p.d0_preferit, false)}</span>
                    </span>
                    {on && (
                      <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-ruta text-white">
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div role="group" aria-labelledby="com" className="px-5 pt-5">
          <p id="com" className="mb-3 text-sm font-semibold">
            Estratègies per comparar
          </p>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {estrategies.map((e) => {
              const on = triades.includes(e.id);
              return (
                <label key={e.id} className={cx("flex cursor-pointer gap-2.5 rounded-[12px] border px-3 py-2.5", on ? "border-ruta bg-ruta-clar/60" : "border-linia hover:border-linia-forta")}>
                  <input type="checkbox" checked={on} onChange={() => setTriades(commuta(triades, e.id))} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-ruta)]" />
                  <span>
                    <span className="block text-sm font-semibold">{e.nom}</span>
                    <span className="block text-xs text-tinta-2">{e.descripcio}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
          <Boto variant="principal" disabled={!triats.length || !triades.length} carregant={enviant} onClick={calcular}>
            Calcular alternatives
          </Boto>
          <p className="tabular text-sm text-tinta-2">
            {plural(triats.length, "participant", "participants")}, {plural(activitats, "activitat", "activitats")}. No canvia res fins que validis.
          </p>
          <ErrorCaixa error={error} className="w-full" />
        </div>
      </div>
    </section>
  );
}
