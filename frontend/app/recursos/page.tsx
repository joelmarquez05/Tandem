"use client";

import { ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { avisar, Boto, Carregant, controlCls, cx, ErrorCaixa, Estat } from "@/components/ui";
import { BotoNovaIncidencia } from "@/features/planificacio/imprevistos";
import { TitolBloc } from "@/features/planificacio/visual";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { SERVEI_COLOR } from "@/lib/etiquetes";
import { DIES, dataCurta, dataHora, dataNum, hores, mesCurt, percentatge, plural, sumaDies } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { CapacitatGrup, EstatGeneral, Recurs } from "@/types/api";

interface Ocupacio {
  grup: string;
  disponible_min: number;
  reservat_min: number;
  ocupacio: number | null;
}

// Noms planers dels grups de recursos del protocol. Els codis desconeguts es mostren tal qual.
const NOM_GRUP: Record<string, string> = {
  PET: "PET",
  SALA_PET: "Sala PET",
  RM: "Ressonància",
  SALA_RM: "Sala RM",
  BOX: "Boxs d'infermeria",
  CADIRA: "Cadires d'infusió",
  ENF: "Infermeria",
  CONS: "Consultes",
  NEU: "Neurologia",
  NPS: "Neuropsicologia",
  SALA_NPS: "Sales de neuropsicologia",
};

const NIVELL = {
  saturat: { text: "Saturat", to: "conflicte" as const, ordre: 0 },
  alerta: { text: "Ajustat", to: "pendent" as const, ordre: 1 },
  ok: { text: "Amb marge", to: "valid" as const, ordre: 2 },
};

const DISP = {
  al_dia: { text: "Confirmada", to: "valid" as const },
  per_caducar: { text: "Per caducar", to: "pendent" as const },
  caducada: { text: "Sense confirmar", to: "conflicte" as const },
};

export default function PaginaRecursos() {
  const { identitat } = useIdentitat();
  const coord = identitat.rol === "coordinacio";
  const meva = identitat.rol === "seccio" ? identitat.seccio : undefined;
  const { data: recursos, error } = useApi<Recurs[]>("/api/recursos");
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: capacitat } = useApi<{ grups: CapacitatGrup[]; ocupacio: Ocupacio[] }>("/api/capacitat");
  const avui = estat?.sim_now.slice(0, 10);

  if (error) return <ErrorCaixa error={error} />;
  if (!recursos || !avui) return <Carregant />;

  const seccions = [...new Set(recursos.map((r) => r.seccio))].sort((a, b) => (a === meva ? -1 : b === meva ? 1 : a.localeCompare(b)));
  const seccioDeGrup = Object.fromEntries(recursos.map((r) => [r.grup, r.seccio]));

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight">Recursos</h1>
          <p className="mt-1 text-tinta-2">
            {meva
              ? `Confirma fins quan estan disponibles els recursos de ${meva}. Planificació només fa servir franges confirmades.`
              : "Quanta capacitat queda i fins quan ha confirmat cada secció la disponibilitat dels seus recursos."}
          </p>
        </div>
        {(coord || meva) && <BotoNovaIncidencia text="Comunicar una absència" />}
      </header>

      <div className="space-y-10">
        {capacitat ? <Capacitat dades={capacitat} seccioDeGrup={seccioDeGrup} coord={coord} /> : <Carregant text="Calculant la capacitat…" />}

        <section aria-labelledby="disponibilitat">
          <TitolBloc id="disponibilitat" titol="Disponibilitat per secció">
            Si una secció no confirma els propers 30 dies, apareix una alerta preventiva.
          </TitolBloc>
          <div className="grid gap-4 xl:grid-cols-2">
            {seccions.map((s) => (
              <Seccio key={s} seccio={s} recursos={recursos.filter((r) => r.seccio === s)} avui={avui} pot={coord || s === meva} coord={coord} />
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

/* --- Capacitat ------------------------------------------------------------------------------ */
function Capacitat({ dades, seccioDeGrup, coord }: { dades: { grups: CapacitatGrup[]; ocupacio: Ocupacio[] }; seccioDeGrup: Record<string, string>; coord: boolean }) {
  const risc = Object.fromEntries(dades.grups.map((g) => [g.grup, g]));
  const problemes = dades.grups.filter((g) => g.nivell !== "ok").sort((a, b) => NIVELL[a.nivell].ordre - NIVELL[b.nivell].ordre);
  const files = [...dades.ocupacio]
    .filter((o) => o.disponible_min > 0 || risc[o.grup])
    .sort((a, b) => {
      const na = NIVELL[risc[a.grup]?.nivell ?? "ok"].ordre;
      const nb = NIVELL[risc[b.grup]?.nivell ?? "ok"].ordre;
      return na - nb || (b.ocupacio ?? 0) - (a.ocupacio ?? 0);
    });

  return (
    <section aria-labelledby="capacitat">
      <TitolBloc id="capacitat" titol="Capacitat">
        Temps reservat sobre el disponible durant les properes 8 setmanes.
      </TitolBloc>

      {problemes.length > 0 ? (
        <div className="mb-3 grid gap-4 rounded-[15px] border border-conflicte/30 bg-conflicte-clar/60 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex gap-3">
            <TriangleAlert size={22} className="mt-0.5 shrink-0 text-conflicte" aria-hidden="true" />
            <div>
              <p className="font-bold">
                {problemes.map((g) => NOM_GRUP[g.grup] ?? g.grup).join(", ")} {problemes.length === 1 ? "no té" : "no tenen"} prou marge
              </p>
              <p className="mt-1 text-sm text-tinta-2">
                Les activitats pendents necessiten més hores de les que queden lliures dins de les seves finestres. Així, cap agenda pot complir el protocol.
              </p>
            </div>
          </div>
          {coord && (
            <div className="text-sm text-tinta-2">
              <p className="font-semibold text-tinta">Què pot fer coordinació</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                <li>Demanar franges extraordinàries a la secció del recurs.</li>
                <li>Redistribuir recursos equivalents o reordenar prioritats entre participants.</li>
                <li>Escalar-ho al promotor si no es pot ampliar. Les finestres del protocol no es relaxen.</li>
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-valid">
          <CircleCheck size={18} aria-hidden="true" />
          Tots els recursos tenen marge per a les activitats pendents.
        </p>
      )}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {files.map((o) => (
          <Mesurador key={o.grup} o={o} risc={risc[o.grup]} seccio={seccioDeGrup[o.grup]} />
        ))}
      </ul>
    </section>
  );
}

function Mesurador({ o, risc, seccio }: { o: Ocupacio; risc?: CapacitatGrup; seccio?: string }) {
  const [mesos, setMesos] = useState(false);
  const v = o.ocupacio ?? 0;
  const n = risc ? NIVELL[risc.nivell] : null;
  const problema = risc && risc.nivell !== "ok";
  const color = problema ? (risc!.nivell === "saturat" ? "bg-conflicte" : "bg-pendent") : v >= 0.9 ? "bg-conflicte" : v >= 0.75 ? "bg-pendent" : "bg-ruta";
  return (
    <li
      className={cx(
        "flex flex-col rounded-[15px] border bg-superficie p-4",
        problema ? (risc!.nivell === "saturat" ? "border-conflicte sm:col-span-2" : "border-pendent sm:col-span-2") : "border-linia",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-bold leading-snug" title={o.grup}>
            {NOM_GRUP[o.grup] ?? o.grup}
          </p>
          {seccio && seccio !== (NOM_GRUP[o.grup] ?? o.grup) && (
            <p className="flex items-center gap-1.5 text-xs text-tinta-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SERVEI_COLOR[seccio] ?? "var(--color-tinta-3)" }} aria-hidden="true" />
              {seccio}
            </p>
          )}
        </div>
        {problema && n && <Estat to={n.to}>{n.text}</Estat>}
      </div>
      <p className="tabular mt-2 text-[1.75rem] font-medium leading-none tracking-tighter">{percentatge(o.ocupacio)}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={`Ocupació de ${NOM_GRUP[o.grup] ?? o.grup}`}>
        <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.min(100, Math.max(v * 100, v > 0 ? 2 : 0))}%` }} />
      </div>
      <p className="tabular mt-1.5 text-xs text-tinta-3">
        {hores(o.reservat_min)} de {hores(o.disponible_min)}
      </p>
      {problema && (
        <div className="mt-3 border-t border-linia pt-3 text-sm">
          <p>
            Cal <span className="font-semibold">{hores(risc!.demanda_min)}</span> i en queden <span className="font-semibold">{hores(risc!.oferta_min)}</span> entre{" "}
            <span className="tabular">{dataCurta(risc!.periode.inici)}</span> i <span className="tabular">{dataCurta(risc!.periode.fi)}</span>.
          </p>
          {risc!.sense_franja.length > 0 && (
            <p className="mt-1 font-semibold text-conflicte">{plural(risc!.sense_franja.length, "activitat sense cap franja possible", "activitats sense cap franja possible")}</p>
          )}
          {risc!.mensual.some((m) => m.oferta_min > 0) && (
            <>
              <button type="button" aria-expanded={mesos} onClick={() => setMesos(!mesos)} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
                Per mesos
                <ChevronDown size={15} aria-hidden="true" className={cx("transition-transform", mesos && "rotate-180")} />
              </button>
              {mesos && <Mensual mensual={risc!.mensual} />}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** Parells de barres mensuals: el que hi ha disponible (gris) i el que cal (color). */
function Mensual({ mensual }: { mensual: CapacitatGrup["mensual"] }) {
  const mesos = mensual.filter((m) => m.oferta_min > 0);
  const max = Math.max(...mesos.map((m) => Math.max(m.oferta_min, m.demanda_min)), 1);
  const W = 300;
  const H = 72;
  const pas = W / mesos.length;
  const amp = Math.min(12, pas / 3);
  const y = (v: number) => H - (v / max) * H;
  return (
    <figure className="pt-2">
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="w-full" role="img" aria-label="Hores disponibles i necessàries per mes">
        {mesos.map((m, i) => {
          const x = i * pas + pas / 2;
          const sobre = m.demanda_min > m.oferta_min;
          return (
            <g key={m.mes}>
              <title>{`${mesCurt(Number(m.mes.slice(5)) - 1)}: cal ${hores(m.demanda_min)}, disponible ${hores(m.oferta_min)}`}</title>
              <rect x={x - amp - 1} y={y(m.oferta_min)} width={amp} height={H - y(m.oferta_min)} rx={2} className="fill-linia-forta" />
              <rect x={x + 1} y={y(m.demanda_min)} width={amp} height={Math.max(H - y(m.demanda_min), m.demanda_min > 0 ? 1.5 : 0)} rx={2} className={sobre ? "fill-conflicte" : "fill-ruta"} />
              <text x={x} y={H + 13} textAnchor="middle" className="fill-tinta-3 text-[10px]">
                {mesCurt(Number(m.mes.slice(5)) - 1)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex gap-4 text-xs text-tinta-3">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-linia-forta" />
          Disponible
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-ruta" />
          Cal
        </span>
      </figcaption>
    </figure>
  );
}

/* --- Disponibilitat per secció ---------------------------------------------------------------- */
function Seccio({ seccio, recursos, avui, pot, coord }: { seccio: string; recursos: Recurs[]; avui: string; pot: boolean; coord: boolean }) {
  const [enviant, setEnviant] = useState(false);
  const [obert, setObert] = useState(false);
  const pendents = recursos.filter((r) => r.disponibilitat_estat !== "al_dia").length;
  const finsMinim = recursos.reduce((m, r) => (r.disponibilitat_confirmada_fins < m ? r.disponibilitat_confirmada_fins : m), recursos[0]?.disponibilitat_confirmada_fins ?? avui);
  return (
    <section className="overflow-hidden rounded-[15px] border border-linia bg-superficie">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5">
        <span className="h-3 w-3 rounded-full" style={{ background: SERVEI_COLOR[seccio] ?? "var(--color-tinta-3)" }} aria-hidden="true" />
        <h3 className="text-lg font-bold tracking-tight">{seccio}</h3>
        {pendents > 0 ? (
          <Estat to="pendent">{pendents} per confirmar</Estat>
        ) : (
          <span className="tabular text-sm text-tinta-2">Confirmada fins al {dataNum(finsMinim)}</span>
        )}
        <span className="ml-auto flex gap-1">
          {coord && pendents > 0 && (
            <Boto
              mida="sm"
              variant="fantasma"
              carregant={enviant}
              onClick={async () => {
                setEnviant(true);
                try {
                  await apiSend("POST", "/api/recursos/recordatori", { seccio });
                  await refrescarTot();
                  avisar(`Recordatori enviat a ${seccio}`);
                } catch (e) {
                  avisar(e instanceof Error ? e.message : "No s'ha pogut enviar", "conflicte");
                } finally {
                  setEnviant(false);
                }
              }}
            >
              Enviar recordatori
            </Boto>
          )}
          {pot && !obert && (
            <Boto type="button" mida="sm" variant={pendents > 0 ? "principal" : "secundari"} onClick={() => setObert(true)}>
              Confirmar la secció
            </Boto>
          )}
        </span>
      </header>
      {obert && <FormConfirmar recursos={recursos} avui={avui} tancar={() => setObert(false)} />}
      <ul className="divide-y divide-linia border-t border-linia">
        {recursos.map((r) => (
          <FilaRecurs key={r.id} r={r} avui={avui} />
        ))}
      </ul>
    </section>
  );
}

/** Confirma d'un cop la disponibilitat de tots els recursos de la secció. */
function FormConfirmar({ recursos, avui, tancar }: { recursos: Recurs[]; avui: string; tancar: () => void }) {
  const [fins, setFins] = useState(() => sumaDies(avui, 60));
  const [desant, setDesant] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3 border-t border-linia bg-paper/50 px-5 py-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (desant) return;
        setDesant(true);
        setError(null);
        try {
          for (const r of recursos) await apiSend("POST", `/api/recursos/${r.id}/confirmar-disponibilitat`, { fins });
          await refrescarTot();
          avisar(`${plural(recursos.length, "recurs confirmat", "recursos confirmats")} fins al ${dataNum(fins)}`);
          tancar();
        } catch (err) {
          setError(err);
        } finally {
          setDesant(false);
        }
      }}
    >
      <label className="text-sm">
        <span className="mb-1 block font-semibold">Les franges lliures del calendari són reals fins al</span>
        <input type="date" min={avui} value={fins} onChange={(e) => setFins(e.target.value)} className={cx(controlCls, "w-auto!")} required />
      </label>
      <div className="flex gap-2">
        <Boto type="submit" variant="principal" carregant={desant} disabled={desant}>
          Confirmar {plural(recursos.length, "recurs", "recursos")}
        </Boto>
        <Boto type="button" variant="fantasma" disabled={desant} onClick={tancar}>
          Cancel·lar
        </Boto>
      </div>
      <ErrorCaixa error={error} className="w-full" />
    </form>
  );
}

function FilaRecurs({ r, avui }: { r: Recurs; avui: string }) {
  const d = DISP[r.disponibilitat_estat ?? "al_dia"];
  const absencies = (r.bloquejos ?? []).filter((b) => b.fi.slice(0, 10) >= avui);
  const alDia = (r.disponibilitat_estat ?? "al_dia") === "al_dia";
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{r.nom}</p>
          <p className="tabular text-xs text-tinta-3">
            {r.id}, {dies(r.dies_setmana)}, {r.inici_habitual}–{r.fi_habitual}
          </p>
        </div>
        {alDia ? (
          <span className="tabular text-xs text-tinta-3">fins al {dataNum(r.disponibilitat_confirmada_fins, false)}</span>
        ) : (
          <span className="flex items-center gap-2">
            <Estat to={d.to}>{d.text}</Estat>
            <span className="tabular text-xs text-tinta-2">fins al {dataNum(r.disponibilitat_confirmada_fins, false)}</span>
          </span>
        )}
      </div>
      {absencies.length > 0 && (
        <ul className="mt-2 space-y-1">
          {absencies.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Estat to="conflicte">No disponible</Estat>
              <span className="tabular">
                {dataHora(b.inici)} a {dataHora(b.fi)}
              </span>
              {b.motiu && <span className="text-tinta-2">{b.motiu}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function dies(ds: number[]): string {
  if (ds.length === 5 && ds.every((d, i) => d === i + 1)) return "de dilluns a divendres";
  return ds.map((d) => DIES[d - 1]).join(", ");
}
