"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FotoParticipant } from "@/components/imatges";
import { avisar, Avis, Boto, BotoEnllac, Capcalera, Carregant, controlCls, cx, ErrorCaixa, Estat, Panell } from "@/components/ui";
import { Progres } from "@/features/planificacio/comu";
import { Fitxa, iconaIncidencia } from "@/features/planificacio/visual";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { ESTAT_INCIDENCIA, ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataCurta, dataHora, hora, hores, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Cita, Incidencia, Proposta } from "@/types/api";

export default function IncidenciaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { identitat } = useIdentitat();
  const coord = identitat.rol === "coordinacio";
  const { data: inc, error, mutate } = useApi<Incidencia>(`/api/incidencies/${id}`, { refreshInterval: (d?: Incidencia) => (d?.proposta?.estat === "calculant" ? 1500 : 0) });
  const [nota, setNota] = useState("");
  const [altres, setAltres] = useState(false);
  const [historial, setHistorial] = useState(false);
  const [fent, setFent] = useState<string | null>(null);
  const [errAccio, setErrAccio] = useState<unknown>(null);

  const perParticipant = useMemo(() => {
    const m = new Map<string, Cita[]>();
    for (const c of inc?.impacte?.detall_cites ?? []) {
      if (!m.has(c.participant_id)) m.set(c.participant_id, []);
      m.get(c.participant_id)!.push(c);
    }
    for (const l of m.values()) l.sort((a, b) => a.inici.localeCompare(b.inici));
    return [...m.entries()];
  }, [inc]);

  if (error) return <ErrorCaixa error={error} />;
  if (!inc) return <Carregant text="Carregant la incidència…" />;

  const e = ESTAT_INCIDENCIA[inc.estat];
  const obert = inc.estat === "oberta" || inc.estat === "escalada" || inc.estat === "pendent_validacio";
  const nCites = inc.impacte?.detall_cites?.length ?? 0;
  const capacitat = (inc.impacte?.capacitat ?? []).filter((g) => g.nivell !== "ok" || g.sense_franja.length);
  const proposta = inc.proposta;
  const propostaActiva = proposta && ["calculant", "pendent_validacio"].includes(proposta.estat);
  // Si no hi ha cap agenda vàlida, escalar és el camí principal: es mostra obert
  const veureAltres = altres || proposta?.estat === "inviable";

  async function simular() {
    setFent("simular");
    setErrAccio(null);
    try {
      const p = await apiSend<Proposta>("POST", `/api/incidencies/${id}/simular`, {});
      refrescarTot();
      router.push(`/propostes/${p.id}`);
    } catch (err) {
      setErrAccio(err);
      setFent(null);
    }
  }

  async function ambNota(accio: "escalar" | "descartar") {
    setFent(accio);
    setErrAccio(null);
    try {
      await apiSend("POST", `/api/incidencies/${id}/${accio}`, { nota });
      avisar(accio === "escalar" ? "Incidència escalada" : "Incidència descartada", accio === "escalar" ? "pendent" : "neutre");
      setNota("");
      await mutate();
      refrescarTot();
    } catch (err) {
      setErrAccio(err);
    } finally {
      setFent(null);
    }
  }

  return (
    <>
      <Capcalera
        tornar={{ href: "/planificacio", text: "Planificació" }}
        titol={inc.titol}
        subtitol={`${inc.titol.includes(inc.tipus_nom) ? "" : `${inc.tipus_nom}. `}Registrada per ${inc.creat_per} el ${dataHora(inc.creat_at)}.`}
        accions={<Estat to={e.to}>{e.text}</Estat>}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Què passa */}
        <section className="flex gap-4 rounded-[15px] border border-linia bg-superficie p-5 xl:col-start-1">
          <Fitxa icona={iconaIncidencia(inc.tipus)} to={inc.tipus === "PARTICIPANT_REQUEST" ? "turquesa" : "lila"} mida="lg" />
          <div className="min-w-0 space-y-2">
            <p className="max-w-prose text-lg leading-snug">{inc.descripcio}</p>
            {inc.efectes_resum.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {inc.efectes_resum.map((x, i) => (
                  <li key={i} className="rounded-full bg-paper-2 px-2.5 py-1 text-sm text-tinta-2">
                    {x}
                  </li>
                ))}
              </ul>
            )}
            <p className="tabular text-sm text-tinta-3">Es coneix el {dataHora(inc.trigger_at)}</p>
          </div>
        </section>

        {/* Decisió */}
        <aside className="space-y-4 xl:sticky xl:top-20 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          {proposta && (
            <Panell titol="Reprogramació">
              <div className="space-y-3 px-5 py-4">
                <Estat to={ESTAT_PROPOSTA[proposta.estat].to}>{ESTAT_PROPOSTA[proposta.estat].text}</Estat>
                {proposta.estat === "calculant" && <Progres fet={proposta.progres.fet} total={proposta.progres.total} />}
                <BotoEnllac href={`/propostes/${proposta.id}`} variant={proposta.estat === "pendent_validacio" ? "principal" : "secundari"} className="w-full">
                  {proposta.estat === "pendent_validacio" ? "Comparar i validar" : "Veure la proposta"}
                </BotoEnllac>
              </div>
            </Panell>
          )}

          {coord && obert && (
            <Panell titol="Què vols fer">
              <div className="space-y-3 px-5 py-4">
                {!propostaActiva && (
                  <>
                    <Boto variant="principal" className="w-full" carregant={fent === "simular"} disabled={!!fent} onClick={simular}>
                      Calcular alternatives
                    </Boto>
                    <p className="text-xs text-tinta-3">Es comparen diverses estratègies. L&apos;agenda no canvia fins que en validis una.</p>
                  </>
                )}
                <button type="button" aria-expanded={veureAltres} onClick={() => setAltres(!veureAltres)} className="inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
                  Escalar o descartar
                  <ChevronDown size={15} aria-hidden="true" className={cx("transition-transform", veureAltres && "rotate-180")} />
                </button>
                {veureAltres && (
                  <div className="space-y-2">
                    <label htmlFor="nota" className="block text-sm font-semibold">
                      Nota <span className="font-normal text-tinta-3">(queda a l&apos;historial)</span>
                    </label>
                    <textarea id="nota" rows={2} className={controlCls} value={nota} onChange={(ev) => setNota(ev.target.value)} placeholder="Motiu de la decisió" />
                    <div className="flex flex-wrap gap-2">
                      {inc.estat !== "escalada" && (
                        <Boto mida="sm" carregant={fent === "escalar"} disabled={!!fent} onClick={() => ambNota("escalar")}>
                          Escalar
                        </Boto>
                      )}
                      <Boto mida="sm" variant="fantasma" carregant={fent === "descartar"} disabled={!!fent} onClick={() => ambNota("descartar")}>
                        Descartar
                      </Boto>
                    </div>
                  </div>
                )}
                <ErrorCaixa error={errAccio} />
              </div>
            </Panell>
          )}

          {!coord && obert && <p className="text-sm text-tinta-2">Coordinació revisarà aquesta incidència i decidirà com reprogramar.</p>}
        </aside>

        {/* Qui queda afectat */}
        <section aria-labelledby="afectats" className="min-w-0 xl:col-start-1">
          <h2 id="afectats" className="mb-3 flex items-baseline gap-2 text-xl font-bold tracking-tight">
            {nCites ? plural(nCites, "cita afectada", "cites afectades") : "Cap cita afectada"}
          </h2>
          {nCites === 0 ? (
            <Avis to="valid" titol="No afecta cap cita programada">
              {capacitat.length ? "Però redueix la capacitat disponible." : "Pots descartar-la o deixar-la registrada com a referència."}
            </Avis>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {perParticipant.map(([pid, cites]) => (
                <li key={pid} className="flex gap-4 rounded-[15px] border border-linia bg-superficie p-4">
                  <Link href={`/participants/${pid}`} className="shrink-0 hover:opacity-80" aria-label={`Fitxa de ${pid}`}>
                    <FotoParticipant id={pid} mida="md" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/participants/${pid}`} className="font-bold hover:text-ruta hover:underline">
                      {pid}
                    </Link>
                    <ul className="mt-1 space-y-1.5 text-sm">
                      {cites.map((c) => (
                        <li key={c.id}>
                          <span className="font-semibold">{c.activitat_nom ?? c.activity_id}</span>
                          <span className="tabular block text-tinta-2">
                            {dataCurta(c.inici)} {hora(c.inici)}–{hora(c.fi)}, {(c.recursos_nom ?? c.recursos).join(", ")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {capacitat.length > 0 && (
            <div className="mt-3 space-y-3">
              {capacitat.map((g) => (
                <Avis key={g.grup} to={g.nivell === "saturat" ? "conflicte" : "pendent"} titol={`Capacitat de ${g.grup}${g.nivell === "saturat" ? " insuficient" : " ajustada"}`}>
                  Entre {dataCurta(g.periode.inici)} i {dataCurta(g.periode.fi)} cal {hores(g.demanda_min)} i en queden {hores(g.oferta_min)}.
                  {g.sense_franja.length > 0 && ` ${plural(g.sense_franja.length, "activitat no té", "activitats no tenen")} cap franja dins de la seva finestra.`}{" "}
                  <Link href="/recursos" className="font-semibold underline">
                    Veure la capacitat
                  </Link>
                </Avis>
              ))}
            </div>
          )}

          {/* Historial, plegat */}
          <div className="mt-6 rounded-[15px] border border-linia bg-superficie">
            <button type="button" aria-expanded={historial} onClick={() => setHistorial(!historial)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
              <span className="font-bold">Historial</span>
              <span className="tabular text-sm text-tinta-2">{plural(inc.historial.length, "pas", "passos")}</span>
              <ChevronDown size={18} aria-hidden="true" className={cx("ml-auto text-tinta-3 transition-transform", historial && "rotate-180")} />
            </button>
            {historial && (
              <ol className="space-y-3 border-t border-linia px-4 py-4">
                {inc.historial.map((h, i) => {
                  const est = ESTAT_INCIDENCIA[h.estat as keyof typeof ESTAT_INCIDENCIA];
                  return (
                    <li key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 text-sm">
                      <span className="tabular text-tinta-3">{dataHora(h.at)}</span>
                      <span className="border-l-2 border-linia-forta pl-3">
                        <span className="flex flex-wrap items-center gap-2">
                          {est ? <Estat to={est.to}>{est.text}</Estat> : <span className="font-semibold">{h.estat}</span>}
                          <span className="text-tinta-2">{h.actor}</span>
                        </span>
                        {h.nota && <span className="mt-1 block">{h.nota}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
