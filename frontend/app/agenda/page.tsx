"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useApi } from "@/lib/api";
import { capitalitza, dataAmbDia, diaSetmanaIso, hora, plural, sumaDies } from "@/lib/format";
import { ESTAT_CITA, SERVEI_COLOR } from "@/lib/etiquetes";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, Cita, EstatGeneral, Franja, Recurs } from "@/types/api";
import { Boto, Buit, Capcalera, Carregant, controlCls, cx, Estat, Panell } from "@/components/ui";

const H0 = 8 * 60;
const H1 = 20 * 60;
const SPAN = H1 - H0;
const NO_DISPONIBLE = "bg-paper-2";

function mins(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function pos(m: number): string {
  return `${(Math.max(0, Math.min(SPAN, m - H0)) / SPAN) * 100}%`;
}
function amp(a: number, b: number): string {
  return `${((Math.min(H1, b) - Math.max(H0, a)) / SPAN) * 100}%`;
}

function horesSenseFranja(franges: Franja[]) {
  const intervals = franges.map((f) => ({ inici: mins(f.inici), fi: mins(f.fi) })).sort((a, b) => a.inici - b.inici);
  const buits: { inici: number; fi: number }[] = [];
  let fiCobert = H0;

  for (const { inici, fi } of intervals) {
    if (inici >= H1) break;
    if (fi <= fiCobert || fi <= inici) continue;
    if (inici > fiCobert) buits.push({ inici: fiCobert, fi: inici });
    fiCobert = Math.min(fi, H1);
  }
  if (fiCobert < H1) buits.push({ inici: fiCobert, fi: H1 });
  return buits;
}

export default function PaginaAgenda() {
  return (
    <Suspense fallback={<Carregant />}>
      <AgendaRecursos />
    </Suspense>
  );
}

function AgendaRecursos() {
  const { identitat } = useIdentitat();
  const router = useRouter();
  const params = useSearchParams();
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const avui = estat?.sim_now.slice(0, 10);
  // En cap de setmana no hi ha activitat: s'obre el dilluns següent
  let laborable = avui;
  while (laborable && diaSetmanaIso(laborable) > 5) laborable = sumaDies(laborable, 1);
  const query = params.get("dia") ?? "";
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(query) && Number.isFinite(Date.parse(query)) && new Date(query).toISOString().slice(0, 10) === query ? query : laborable;
  const [seccio, setSeccio] = useState<string>(identitat.rol === "coordinacio" ? "" : identitat.seccio ?? "");
  const [participant, setParticipant] = useState("");
  const [seleccio, setSeleccio] = useState<Cita | null>(null);

  const { data: recursos } = useApi<Recurs[]>("/api/recursos");
  const { data: agenda } = useApi<Agenda>(dia ? `/api/agenda?desde=${dia}&fins=${dia}` : null);
  const { data: franges } = useApi<Record<string, Franja[]>>(dia ? `/api/calendari?desde=${dia}` : null);

  const seccions = useMemo(() => [...new Set((recursos ?? []).map((r) => r.seccio))], [recursos]);
  const files = (recursos ?? []).filter((r) => !seccio || r.seccio === seccio);
  const cites = (agenda?.cites ?? []).filter((c) => !participant || c.participant_id === participant);
  const participants = [...new Set((agenda?.cites ?? []).map((c) => c.participant_id))].sort();
  const tancat = agenda?.tancaments.find((t) => t.data === dia);

  function anar(d: string) {
    setSeleccio(null);
    setParticipant("");
    router.replace(`/agenda?dia=${d}`, { scroll: false });
  }
  function moure(n: number) {
    let d = sumaDies(dia!, n);
    // Salta caps de setmana: no hi ha activitat programable
    while (diaSetmanaIso(d) > 5) d = sumaDies(d, n > 0 ? 1 : -1);
    anar(d);
  }

  if (!dia || !recursos) return <Carregant />;

  return (
    <>
      <Capcalera
        titol="Agenda de recursos"
        subtitol={
          identitat.rol === "professional"
            ? "Les cites que ocupen els recursos de la teva secció. Obre una cita per anar al registre de la visita."
            : "Ocupació de cada sala, equip i professional al llarg del dia, sobre la disponibilitat real del calendari."
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1">
          <Boto mida="sm" onClick={() => moure(-1)} aria-label="Dia anterior">
            ‹
          </Boto>
          <input type="date" value={dia} onChange={(e) => e.target.value && anar(e.target.value)} className={cx(controlCls, "w-auto! py-1.5")} aria-label="Dia" />
          <Boto mida="sm" onClick={() => moure(1)} aria-label="Dia següent">
            ›
          </Boto>
          {avui && dia !== avui && (
            <Boto mida="sm" variant="fantasma" onClick={() => anar(avui)}>
              Avui
            </Boto>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-tinta-2">Secció</span>
          <select value={seccio} onChange={(e) => setSeccio(e.target.value)} className={cx(controlCls, "w-auto! py-1.5")}>
            <option value="">Totes</option>
            {seccions.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-tinta-2">Participant</span>
          <select value={participant} onChange={(e) => setParticipant(e.target.value)} className={cx(controlCls, "w-auto! py-1.5")}>
            <option value="">Tots</option>
            {participants.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      </div>

      <Panell
        titol={capitalitza(dataAmbDia(dia, true))}
        accio={<span className="tabular text-sm text-tinta-2">{plural(cites.length, "activitat", "activitats")}, {plural(new Set(cites.map((c) => c.participant_id)).size, "participant", "participants")}</span>}
      >
        {tancat ? (
          <Buit titol="Unitat tancada">{tancat.motiu}. No es pot programar cap activitat aquest dia.</Buit>
        ) : diaSetmanaIso(dia) > 5 ? (
          <Buit titol="Cap de setmana">L&apos;estudi no programa activitats en dissabte ni diumenge.</Buit>
        ) : !agenda || !franges ? (
          <Carregant />
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              <EixHores />
              {seccions
                .filter((s) => !seccio || s === seccio)
                .map((s) => (
                  <div key={s}>
                    <p className="border-t border-linia bg-paper px-5 py-1.5 text-xs font-semibold text-tinta-2">{s}</p>
                    {files
                      .filter((r) => r.seccio === s)
                      .map((r) => (
                        <FilaRecurs
                          key={r.id}
                          recurs={r}
                          franges={franges[r.id] ?? []}
                          cites={cites.filter((c) => c.recursos.includes(r.id))}
                          bloquejos={(agenda.bloquejos ?? []).filter((b) => b.resource_id === r.id)}
                          dia={dia}
                          seleccio={seleccio}
                          triar={setSeleccio}
                          participantFiltre={participant}
                        />
                      ))}
                  </div>
                ))}
            </div>
          </div>
        )}
        <Llegenda />
      </Panell>

      {seleccio && <DetallCita cita={seleccio} tancar={() => setSeleccio(null)} />}
    </>
  );
}

function EixHores() {
  const hores = Array.from({ length: (H1 - H0) / 60 + 1 }, (_, i) => H0 / 60 + i);
  return (
    <div className="grid grid-cols-[12rem_1fr] gap-3 px-5 pt-2">
      <span />
      <div className="relative h-6">
        {hores.map((h) => (
          <span key={h} className="tabular absolute -translate-x-1/2 text-xs text-tinta-3" style={{ left: pos(h * 60) }}>
            {String(h).padStart(2, "0")}:00
          </span>
        ))}
      </div>
    </div>
  );
}

function FilaRecurs({
  recurs,
  franges,
  cites,
  bloquejos,
  dia,
  seleccio,
  triar,
  participantFiltre,
}: {
  recurs: Recurs;
  franges: Franja[];
  cites: Cita[];
  bloquejos: { id: string; inici: string; fi: string; motiu: string }[];
  dia: string;
  seleccio: Cita | null;
  triar: (c: Cita) => void;
  participantFiltre: string;
}) {
  return (
    <div className="grid grid-cols-[12rem_1fr] items-center gap-3 border-t border-linia px-5 py-1.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{recurs.nom}</p>
        <p className="text-xs text-tinta-3">
          {recurs.id}, edifici {recurs.edifici}
        </p>
      </div>
      <div className="relative h-9">
        <div className="absolute inset-0 overflow-hidden rounded-[4px] bg-paper-2/60">
          {horesSenseFranja(franges).map(({ inici, fi }) => (
            <span
              key={`buit-${inici}`}
              title="El recurs no treballa en aquest horari."
              className={cx("absolute inset-y-0 cursor-help", NO_DISPONIBLE)}
              style={{ left: pos(inici), width: amp(inici, fi) }}
            />
          ))}
          {franges.map((f, i) => {
            const ocupat = f.estat === "BUSY";
            const estat = ocupat ? `Ocupat fora de l'estudi (${f.referencia || "altres activitats"})` : f.estat === "RESERVED" ? "Reservat per a l'estudi" : "Disponible";
            const color = ocupat ? NO_DISPONIBLE : f.estat === "RESERVED" ? "bg-ruta-clar/70" : "bg-superficie";
            return (
              <span
                key={i}
                title={`${estat}, ${f.inici}–${f.fi}`}
                className={cx("absolute inset-y-0", color, ocupat && "cursor-help")}
                style={{ left: pos(mins(f.inici)), width: amp(mins(f.inici), mins(f.fi)) }}
              />
            );
          })}
          {Array.from({ length: 11 }, (_, i) => (
            <span key={`hora-${i}`} aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-l border-linia/70" style={{ left: pos(H0 + (i + 1) * 60) }} />
          ))}
        </div>
        {/* Bloquejos per incidència */}
        {bloquejos.map((b) => {
          const a = b.inici.slice(0, 10) < dia ? H0 : mins(b.inici.slice(11, 16));
          const z = b.fi.slice(0, 10) > dia ? H1 : mins(b.fi.slice(11, 16));
          return (
            <span
              key={b.id}
              title={`Bloquejat: ${b.motiu}`}
              className="ratllat-conflicte absolute inset-y-0 z-[1] border-x-2 border-conflicte/70"
              style={{ left: pos(a), width: amp(a, z) }}
            />
          );
        })}
        {/* Cites de l'estudi */}
        {cites.map((c) => {
          const a = mins(hora(c.inici));
          const z = mins(hora(c.fi));
          const color = SERVEI_COLOR[c.servei ?? ""] ?? "var(--color-tinta-2)";
          const actiu = seleccio?.id === c.id;
          return (
            <button
              key={c.id}
              onClick={() => triar(c)}
              title={`${c.participant_id}, ${c.activitat_nom} (${c.visita_nom}), ${hora(c.inici)}–${hora(c.fi)}`}
              className={cx(
                "absolute inset-y-1 z-[2] overflow-hidden rounded-[4px] px-1.5 py-px text-left text-[0.68rem] font-semibold leading-[0.8rem] text-white",
                actiu && "ring-2 ring-tinta ring-offset-1",
                c.estat === "proposada" && "opacity-70",
                participantFiltre && "ring-1 ring-white",
              )}
              style={{ left: pos(a), width: amp(a, z), background: color }}
            >
              <span className="block truncate">{c.participant_id}</span>
              <span className="block truncate font-normal opacity-90">{c.activity_id}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Llegenda() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-linia px-5 py-3 text-xs text-tinta-2">
      {Object.entries(SERVEI_COLOR).map(([s, c]) => (
        <span key={s} className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-[3px]" style={{ background: c }} />
          {s}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-5 rounded-[3px] border border-linia bg-superficie" /> Disponible
      </span>
      <span className="flex items-center gap-1.5">
        <span className={cx("inline-block h-3 w-5 rounded-[3px]", NO_DISPONIBLE)} /> Recurs no disponible
      </span>
      <span className="flex items-center gap-1.5">
        <span className="ratllat-conflicte inline-block h-3 w-5 rounded-[3px]" /> Bloquejat per una incidència
      </span>
    </div>
  );
}

function DetallCita({ cita, tancar }: { cita: Cita; tancar: () => void }) {
  const { identitat } = useIdentitat();
  const estat = ESTAT_CITA[cita.estat_actual ?? cita.estat];
  return (
    <section className="aparicio fixed bottom-5 left-1/2 z-40 w-[min(40rem,calc(100%-2.5rem))] -translate-x-1/2 rounded-[var(--radius-panel)] border border-linia bg-superficie p-5 shadow-[0_12px_40px_rgba(30,43,56,0.18)] lg:left-[calc(50%+7.75rem)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-tinta-2">
            {cita.visita_nom}, {cita.servei}
          </p>
          <h2 className="text-lg font-semibold">{cita.activitat_nom}</h2>
        </div>
        <Boto mida="sm" variant="fantasma" onClick={tancar}>
          Tancar
        </Boto>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-tinta-3">Participant</dt>
          <dd className="font-semibold">
            <Link className="text-ruta hover:underline" href={`/participants/${cita.participant_id}`}>
              {cita.participant_id}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-tinta-3">Horari</dt>
          <dd className="tabular font-semibold">
            {hora(cita.inici)}–{hora(cita.fi)}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-3">Recursos</dt>
          <dd className="font-semibold">{(cita.recursos_nom ?? cita.recursos).join(", ")}</dd>
        </div>
        <div>
          <dt className="text-tinta-3">Estat</dt>
          <dd>
            <Estat to={estat.to}>{estat.text}</Estat>
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {identitat.rol !== "seccio" && (
          <Link href={`/visita/${cita.participant_id}/${cita.visit_id}`} className="inline-flex h-8 items-center rounded-[var(--radius-control)] bg-ruta px-3 text-sm font-semibold text-white hover:bg-ruta-fosc">
            Obrir el registre de la visita
          </Link>
        )}
        <Link href={`/participants/${cita.participant_id}`} className="inline-flex h-8 items-center rounded-[var(--radius-control)] border border-linia-forta px-3 text-sm font-semibold hover:bg-paper">
          Veure el participant
        </Link>
      </div>
    </section>
  );
}
