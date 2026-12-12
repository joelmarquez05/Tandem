"use client";

import { ChevronDown, Plus, RotateCcw, Scale } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { avisar, Boto, Calaix, Codi, cx, ErrorCaixa, Estat } from "@/components/ui";
import { NovaIncidencia } from "@/features/incidencies/nova";
import { Fitxa, iconaIncidencia, TitolBloc, type ToFitxa } from "@/features/planificacio/visual";
import { apiSend, refrescarTot } from "@/lib/api";
import { ESTAT_INCIDENCIA, ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataHora, plural } from "@/lib/format";
import type { EstatGeneral, Escenari, Incidencia, Proposta } from "@/types/api";

/** Botó i calaix per registrar un imprevist a mà. */
export function BotoNovaIncidencia({ text = "Nova incidència", variant = "secundari" }: { text?: string; variant?: "principal" | "secundari" }) {
  const [obert, setObert] = useState(false);
  return (
    <>
      <Boto variant={variant} onClick={() => setObert(true)}>
        <Plus size={16} aria-hidden="true" />
        {text}
      </Boto>
      <Calaix obert={obert} tancar={() => setObert(false)} titol={text}>
        <NovaIncidencia tancar={() => setObert(false)} />
      </Calaix>
    </>
  );
}

/** Els sis escenaris del repte, per provar-los d'un en un. */
export function Imprevistos({ escenaris, estat }: { escenaris: Escenari[]; estat: EstatGeneral }) {
  const router = useRouter();
  const [registrant, setRegistrant] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function registrar(id: string) {
    setRegistrant(id);
    setError(null);
    try {
      const inc = await apiSend<Incidencia>("POST", `/api/incidencies/escenari/${id}`);
      refrescarTot();
      avisar(`Incidència ${inc.id} registrada`);
      router.push(`/incidencies/${inc.id}`);
    } catch (e) {
      setError(e);
      setRegistrant(null);
    }
  }

  const pla = estat.instantanies.pla_validat;
  return (
    <section aria-labelledby="imprevistos">
      <TitolBloc
        id="imprevistos"
        titol="Registrar un imprevist"
        accio={
          <>
            {pla && <RestablirPla />}
            <BotoNovaIncidencia />
          </>
        }
      >
        {pla
          ? "Escenaris del repte. Són independents: abans de provar-ne un altre, torna al pla validat."
          : "Els escenaris del repte només afecten agendes validades. Valida primer una planificació."}
      </TitolBloc>
      <ErrorCaixa error={error} className="mb-3" />
      <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
        {escenaris.map((e) => (
          <li key={e.id} className="flex flex-col rounded-[15px] border border-linia bg-superficie p-3 sm:p-4">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <Fitxa icona={iconaIncidencia(e.tipus)} to="lila" mida="sm" />
              <span className="tabular text-xl font-bold tracking-tight sm:text-2xl">{e.id}</span>
              {e.incident_id && (
                <Link href={`/incidencies/${e.incident_id}`} className="ml-auto hidden text-sm font-semibold text-ruta hover:underline sm:inline">
                  Veure {e.incident_id}
                </Link>
              )}
            </div>
            <p className="mt-2.5 text-sm font-semibold leading-snug sm:mt-3 sm:text-base">{e.tipus_nom}</p>
            <p className="mt-0.5 line-clamp-2 hidden text-sm text-tinta-2 sm:block" title={e.accio}>
              {e.accio}
            </p>
            <div className="mt-auto flex flex-col gap-2 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="tabular text-xs text-tinta-3">Passa el {dataHora(e.trigger_at)}</span>
              {e.incident_id ? (
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/incidencies/${e.incident_id}`} className="text-sm font-semibold text-ruta hover:underline sm:hidden">
                    Veure {e.incident_id}
                  </Link>
                  <Boto mida="sm" variant="fantasma" carregant={registrant === e.id} disabled={!!registrant || !pla} onClick={() => registrar(e.id)}>
                    Registrar de nou
                  </Boto>
                </span>
              ) : (
                <Boto mida="sm" carregant={registrant === e.id} disabled={!!registrant || !pla} onClick={() => registrar(e.id)}>
                  Registrar
                </Boto>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RestablirPla() {
  const [fent, setFent] = useState(false);
  return (
    <Boto
      variant="fantasma"
      carregant={fent}
      onClick={async () => {
        setFent(true);
        try {
          await apiSend("POST", "/api/simulacio/restablir", { instantania: "pla_validat" });
          await refrescarTot();
          avisar("S'ha restablert el darrer pla validat");
        } catch (e) {
          avisar(e instanceof Error ? e.message : "No s'ha pogut restablir", "conflicte");
        } finally {
          setFent(false);
        }
      }}
    >
      <RotateCcw size={15} aria-hidden="true" />
      Tornar al pla validat
    </Boto>
  );
}

/* --- Llista compacta d'incidències i propostes ---------------------------------------------- */
type Fet = { tipus: "incidencia"; at: string; i: Incidencia } | { tipus: "proposta"; at: string; p: Proposta };

const FINAL_PROPOSTA = ["aprovada", "rebutjada", "inviable", "error", "obsoleta", "descartada"];

export function fetRecentment(incidencies: Incidencia[], propostes: Proposta[]): Fet[] {
  const items: Fet[] = [
    ...incidencies.filter((i) => i.estat === "resolta" || i.estat === "descartada").map((i) => ({ tipus: "incidencia" as const, at: i.creat_at, i })),
    // Les propostes d'una incidència ja s'obren des de la incidència
    ...propostes.filter((p) => !p.incident_id && FINAL_PROPOSTA.includes(p.estat)).map((p) => ({ tipus: "proposta" as const, at: p.creat_at, p })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function Fila({ item }: { item: Fet }) {
  const esInc = item.tipus === "incidencia";
  const href = esInc ? `/incidencies/${item.i.id}` : `/propostes/${item.p.id}`;
  const titol = esInc ? item.i.titol : item.p.titol;
  const e = esInc ? ESTAT_INCIDENCIA[item.i.estat] : ESTAT_PROPOSTA[item.p.estat];
  const to: ToFitxa = esInc ? (item.i.tipus === "PARTICIPANT_REQUEST" ? "turquesa" : "lila") : "blau";
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-paper/60">
      <Fitxa icona={esInc ? iconaIncidencia(item.i.tipus) : Scale} to={to} mida="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{titol}</span>
        <span className="tabular block text-xs text-tinta-3">
          <Codi>{esInc ? item.i.id : item.p.id}</Codi> {dataHora(item.at)}
        </span>
      </span>
      <Estat to={e.to}>{e.text}</Estat>
    </Link>
  );
}

export function FetRecentment({ items }: { items: Fet[] }) {
  const [obert, setObert] = useState(false);
  if (!items.length) return null;
  return (
    <section className="rounded-[15px] border border-linia bg-superficie">
      <button type="button" aria-expanded={obert} onClick={() => setObert(!obert)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="font-bold">Fet recentment</span>
        <span className="tabular text-sm text-tinta-2">{plural(items.length, "element", "elements")}</span>
        <ChevronDown size={18} aria-hidden="true" className={cx("ml-auto text-tinta-3 transition-transform", obert && "rotate-180")} />
      </button>
      {obert && (
        <ul className="divide-y divide-linia border-t border-linia">
          {items.map((x) => (
            <li key={x.tipus + (x.tipus === "incidencia" ? x.i.id : x.p.id)}>
              <Fila item={x} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Per a una secció: les incidències que toquen els seus recursos. */
export function IncidenciesSeccio({ incidencies, recursos }: { incidencies: Incidencia[]; recursos: Set<string> }) {
  const meves = incidencies.filter((i) => i.efectes?.some((e) => e.tipus === "bloqueig_recurs" && recursos.has(String(e.resource_id))));
  const obertes = meves.filter((i) => ["oberta", "pendent_validacio", "escalada"].includes(i.estat));
  const altres = meves.filter((i) => !obertes.includes(i));
  return (
    <section aria-labelledby="inc-seccio">
      <TitolBloc id="inc-seccio" titol="Absències comunicades" compte={obertes.length}>
        {meves.length ? "Coordinació decideix com reprogramar les cites afectades." : undefined}
      </TitolBloc>
      {meves.length === 0 ? (
        <p className="rounded-[15px] border border-linia bg-superficie px-5 py-6 text-sm text-tinta-2">Encara no has comunicat cap absència dels teus recursos.</p>
      ) : (
        <ul className="divide-y divide-linia rounded-[15px] border border-linia bg-superficie">
          {[...obertes, ...altres].map((i) => (
            <li key={i.id}>
              <Fila item={{ tipus: "incidencia", at: i.creat_at, i }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
