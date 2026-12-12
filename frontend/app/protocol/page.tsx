"use client";

import { useApi } from "@/lib/api";
import { dataHora, minuts } from "@/lib/format";
import { SERVEI_COLOR } from "@/lib/etiquetes";
import type { EstatGeneral, Protocol } from "@/types/api";
import { Capcalera, Carregant, Codi, cx, Estat, Panell } from "@/components/ui";

export default function PaginaProtocol() {
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: p } = useApi<Protocol>(estat ? `/api/protocols/${encodeURIComponent(estat.protocol.id)}` : null);
  if (!p) return <Carregant text="Carregant el protocol…" />;

  const visites = [...p.visites].sort((a, b) => a.ordre - b.ordre);
  const min = Math.min(...visites.map((v) => v.dia_min));
  const max = Math.max(...visites.map((v) => v.dia_max));
  const x = (d: number) => `${((d - min) / (max - min)) * 100}%`;
  const params = p.config.parametres;

  return (
    <>
      <Capcalera
        titol={`Protocol ${p.nom}`}
        subtitol={p.descripcio}
        accions={<span className="text-sm text-tinta-2">Versió {p.versio}, importada el {dataHora(p.importat_at)}</span>}
      />

      <Panell titol="Calendari de visites respecte a D0">
        <div className="overflow-x-auto px-5 pb-5 pt-8">
          <div className="relative h-24 min-w-[40rem]">
            <span className="absolute inset-x-0 top-8 h-[2px] bg-ruta-mig" />
            <span className="absolute -top-6 -translate-x-1/2 rounded-full bg-ruta px-2 py-0.5 text-xs font-semibold text-white" style={{ left: x(0) }}>
              D0
            </span>
            <span className="absolute -top-1 bottom-8 border-l-2 border-ruta" style={{ left: x(0) }} />
            {visites.map((v, i) => (
              <div key={v.id} className="absolute top-5" style={{ left: x(v.dia_min), width: `calc(${x(v.dia_max)} - ${x(v.dia_min)})` }}>
                <span className="block h-6 min-w-2 rounded-[4px] border border-ruta-mig bg-ruta-clar" />
                <span className={cx("absolute left-0 whitespace-nowrap text-xs", i % 2 ? "top-[3.25rem]" : "top-8")}>
                  <span className="font-semibold">{v.id}</span> <span className="text-tinta-2">{v.nom}</span>
                  <span className="tabular block text-tinta-3">
                    {fmtDia(v.dia_min)} a {fmtDia(v.dia_max)}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </Panell>

      <Panell titol="Activitats per visita" className="mt-6">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="text-left text-tinta-2">
                <th className="px-5 py-2 font-semibold">Activitat</th>
                <th className="px-3 py-2 font-semibold">Durada</th>
                <th className="px-3 py-2 font-semibold">Recursos</th>
                {visites.map((v) => (
                  <th key={v.id} className="px-2 py-2 text-center font-semibold" title={v.nom}>
                    {v.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.activitats.map((a) => (
                <tr key={a.id} className="border-t border-linia">
                  <td className="px-5 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SERVEI_COLOR[a.servei] }} aria-hidden />
                      <span className="font-semibold">{a.nom}</span>
                      <Codi>{a.id}</Codi>
                    </span>
                    <span className="mt-0.5 block pl-[1.125rem] text-xs text-tinta-2">
                      {a.servei}, edifici {a.edifici}
                      {a.informe && `. Informe als ${a.informe.dies} ${a.informe.dies === 1 ? "dia" : "dies"}`}
                      {a.descans_min > 0 && `. Descans de ${a.descans_min} min després`}
                      {a.condicional && `. ${a.condicional.descripcio}`}
                    </span>
                  </td>
                  <td className="tabular px-3 py-2.5">{minuts(a.durada_min)}</td>
                  <td className="px-3 py-2.5 text-tinta-2">{a.grups.join(" + ")}</td>
                  {visites.map((v) => {
                    const m = p.soa[a.id]?.[v.id] ?? "-";
                    return (
                      <td key={v.id} className="px-2 py-2.5 text-center">
                        {m === "X" ? (
                          <span className="inline-block h-3 w-3 rounded-full bg-ruta" title="Obligatòria" />
                        ) : m === "O" ? (
                          <span className="inline-block h-3 w-3 rounded-full border-2 border-ruta" title="Opcional o condicional" />
                        ) : (
                          <span className="text-linia-forta" aria-label="No">
                            –
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex flex-wrap gap-5 border-t border-linia px-5 py-3 text-xs text-tinta-2">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-ruta" /> Obligatòria
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-ruta" /> Opcional o condicional
          </span>
        </p>
      </Panell>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panell titol="Regles del protocol">
          <ul>
            {p.regles.map((r) => (
              <li key={r.id} className="flex gap-4 border-t border-linia px-5 py-3 first:border-t-0">
                <Codi>{r.id}</Codi>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{r.descripcio}</p>
                </div>
                <Estat to={r.tipus === "dura" ? "ruta" : "neutre"}>{r.tipus === "dura" ? "Obligatòria" : "Preferència"}</Estat>
              </li>
            ))}
          </ul>
        </Panell>
        <Panell titol="Paràmetres de planificació">
          <dl className="divide-y divide-linia text-sm">
            <Param k="Marge entre usos d'un recurs" v={`${params.marge_recurs_min} min`} />
            <Param k="Trasllat dins el mateix edifici" v={`${params.trasllat_min.mateix_edifici} min`} />
            <Param k="Trasllat entre edificis" v={`${params.trasllat_min.diferent_edifici} min`} />
            <Param k="Hora de disponibilitat dels informes" v={params.hora_informe} />
          </dl>
          <p className="border-t border-linia px-5 py-3 text-xs text-tinta-3">
            El protocol és una entrada del sistema: es carrega des de fitxers i es pot substituir per una altra versió o un altre estudi sense canviar el codi.
          </p>
        </Panell>
      </div>
    </>
  );
}

function fmtDia(d: number): string {
  if (d === 0) return "D0";
  return d > 0 ? `D0+${d}` : `D0${d}`;
}

function Param({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-2.5">
      <dt className="text-tinta-2">{k}</dt>
      <dd className="tabular font-semibold">{v}</dd>
    </div>
  );
}
