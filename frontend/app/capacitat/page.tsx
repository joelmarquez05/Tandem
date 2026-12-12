"use client";

import { Capcalera, Carregant, cx, ErrorCaixa, Estat, Panell } from "@/components/ui";
import { useApi } from "@/lib/api";
import { dataCurta, hores, mesCurt, percentatge, plural } from "@/lib/format";
import type { CapacitatGrup } from "@/types/api";

interface Ocupacio {
  grup: string;
  disponible_min: number;
  reservat_min: number;
  ocupacio: number | null;
}

const NIVELL = {
  saturat: { text: "Saturat", to: "conflicte" as const, ordre: 0 },
  alerta: { text: "Ajustat", to: "pendent" as const, ordre: 1 },
  ok: { text: "Amb marge", to: "valid" as const, ordre: 2 },
};

export default function CapacitatPage() {
  const { data, error } = useApi<{ grups: CapacitatGrup[]; ocupacio: Ocupacio[] }>("/api/capacitat");

  if (error) return <ErrorCaixa error={error} />;
  const grups = [...(data?.grups ?? [])].sort((a, b) => NIVELL[a.nivell].ordre - NIVELL[b.nivell].ordre || (b.ratio ?? 0) - (a.ratio ?? 0));
  const problemes = grups.filter((g) => g.nivell !== "ok");

  return (
    <>
      <Capcalera
        titol="Capacitat"
        subtitol="Compara les hores que necessiten les activitats pendents amb les hores lliures de cada tipus de recurs dins de les finestres del protocol."
      />

      {!data ? (
        <Carregant text="Calculant la capacitat…" />
      ) : (
        <div className="space-y-6">
          <Panell>
            <div className="grid gap-6 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <p className="text-lg font-semibold">
                  {grups.length === 0
                    ? "No queda cap activitat per programar"
                    : problemes.length === 0
                      ? "Tots els recursos tenen marge"
                      : `${plural(problemes.length, "tipus de recurs", "tipus de recurs")} sense prou marge`}
                </p>
                <p className="mt-1 max-w-prose text-sm text-tinta-2">
                  Un recurs està saturat quan la demanda supera les hores disponibles, o quan alguna activitat no té cap franja possible dins de la seva finestra. En aquest cas, cap agenda pot complir el protocol.
                </p>
              </div>
              <div className="text-sm text-tinta-2">
                <p className="font-semibold text-tinta">Què pot fer coordinació</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>Demanar franges extraordinàries a la secció responsable del recurs.</li>
                  <li>Redistribuir recursos equivalents o reordenar prioritats entre participants.</li>
                  <li>Escalar-ho al promotor si la capacitat no es pot ampliar. Les finestres del protocol no es relaxen.</li>
                </ul>
              </div>
            </div>
          </Panell>

          {grups.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {grups.map((g) => (
                <Targeta key={g.grup} g={g} />
              ))}
            </div>
          ) : (
            <p className="max-w-prose text-sm text-tinta-2">
              Totes les activitats del protocol ja tenen cita. La comparació de demanda i oferta tornarà a aparèixer quan una incidència alliberi cites que calgui reprogramar.
            </p>
          )}

          <Panell titol="Ocupació de les properes 8 setmanes">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-sm">
                <thead className="text-left text-tinta-2">
                  <tr className="border-b border-linia">
                    <th className="px-5 py-2 font-normal">Recurs</th>
                    <th className="py-2 text-right font-normal">Disponible</th>
                    <th className="py-2 text-right font-normal">Reservat</th>
                    <th className="w-1/3 py-2 pl-6 pr-5 font-normal">Ocupació</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.ocupacio]
                    .sort((a, b) => (b.ocupacio ?? 0) - (a.ocupacio ?? 0))
                    .map((o) => (
                      <tr key={o.grup} className="border-b border-linia last:border-0">
                        <td className="px-5 py-2 font-semibold">{o.grup}</td>
                        <td className="tabular py-2 text-right">{hores(o.disponible_min)}</td>
                        <td className="tabular py-2 text-right">{hores(o.reservat_min)}</td>
                        <td className="py-2 pl-6 pr-5">
                          <Barra valor={o.ocupacio ?? 0} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Panell>
        </div>
      )}
    </>
  );
}

function Barra({ valor }: { valor: number }) {
  const v = Math.min(1, Math.max(0, valor));
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper-2">
        <div className={cx("h-full rounded-full", valor >= 0.9 ? "bg-conflicte" : valor >= 0.75 ? "bg-pendent" : "bg-ruta")} style={{ width: `${Math.max(v * 100, valor > 0 ? 2 : 0)}%` }} />
      </div>
      <span className="tabular w-12 text-right">{percentatge(valor)}</span>
    </div>
  );
}

function Targeta({ g }: { g: CapacitatGrup }) {
  const n = NIVELL[g.nivell];
  return (
    <section className={cx("rounded-[var(--radius-panel)] border bg-superficie", g.nivell === "saturat" ? "border-conflicte" : g.nivell === "alerta" ? "border-pendent" : "border-linia")}>
      <header className="flex items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-lg font-semibold">{g.grup}</h2>
          <p className="text-xs text-tinta-3">{g.recursos.join(", ")}</p>
        </div>
        <Estat to={n.to}>{n.text}</Estat>
      </header>
      <dl className="grid grid-cols-2 gap-3 px-5 pt-3 text-sm">
        <div>
          <dt className="text-tinta-2">Cal</dt>
          <dd className="tabular text-base font-semibold">{hores(g.demanda_min)}</dd>
        </div>
        <div>
          <dt className="text-tinta-2">Disponible</dt>
          <dd className="tabular text-base font-semibold">{hores(g.oferta_min)}</dd>
        </div>
      </dl>
      <div className="px-5 pt-3">
        <Barra valor={g.ratio ?? (g.demanda_min > 0 ? 1 : 0)} />
        <p className="tabular mt-1 text-xs text-tinta-3">
          {plural(g.activitats_pendents, "activitat pendent", "activitats pendents")} entre {dataCurta(g.periode.inici)} i {dataCurta(g.periode.fi)}
        </p>
      </div>
      <Mensual mensual={g.mensual} />
      {g.sense_franja.length > 0 && (
        <div className="border-t border-linia px-5 py-3">
          <p className="text-sm font-semibold text-conflicte">{plural(g.sense_franja.length, "activitat sense franja possible", "activitats sense franja possible")}</p>
          <ul className="mt-1 space-y-0.5 text-sm text-tinta-2">
            {g.sense_franja.slice(0, 6).map((s) => (
              <li key={`${s.participant_id}${s.visit_id}${s.activity_id}`} className="tabular">
                {s.participant_id}, {s.activity_id} de {s.visit_id}: finestra {dataCurta(s.lo)}–{dataCurta(s.hi)}
              </li>
            ))}
            {g.sense_franja.length > 6 && <li>i {g.sense_franja.length - 6} més</li>}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Parells de barres mensuals: demanda (color) davant d'oferta (gris). */
function Mensual({ mensual }: { mensual: CapacitatGrup["mensual"] }) {
  // Els mesos sense cap franja oberta (p. ex. un mes que només té un diumenge dins del període) no aporten res al gràfic.
  const mesos = mensual.filter((m) => m.oferta_min > 0);
  if (!mesos.length) return null;
  const max = Math.max(...mesos.map((m) => Math.max(m.oferta_min, m.demanda_min)), 1);
  const W = 300;
  const H = 72;
  const pas = W / mesos.length;
  const amp = Math.min(12, pas / 3);
  const y = (v: number) => H - (v / max) * H;
  return (
    <figure className="px-5 pb-4 pt-3">
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="w-full" role="img" aria-label="Demanda i oferta per mes">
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
