"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { avisar, Avis, Boto, Capcalera, Carregant, Codi, controlCls, ErrorCaixa, Estat, Panell } from "@/components/ui";
import { Progres } from "@/features/planificacio/comu";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { ESTAT_INCIDENCIA, ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataCurta, dataHora, hora, hores, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Incidencia, Proposta } from "@/types/api";

export default function IncidenciaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { identitat } = useIdentitat();
  const coord = identitat.rol === "coordinacio";
  const { data: inc, error, mutate } = useApi<Incidencia>(`/api/incidencies/${id}`, { refreshInterval: (d?: Incidencia) => (d?.proposta?.estat === "calculant" ? 1500 : 0) });
  const [nota, setNota] = useState("");
  const [fent, setFent] = useState<string | null>(null);
  const [errAccio, setErrAccio] = useState<unknown>(null);

  if (error) return <ErrorCaixa error={error} />;
  if (!inc) return <Carregant text="Carregant la incidència…" />;

  const e = ESTAT_INCIDENCIA[inc.estat];
  const obert = inc.estat === "oberta" || inc.estat === "escalada" || inc.estat === "pendent_validacio";
  const cites = inc.impacte?.detall_cites ?? [];
  const participants = inc.impacte?.participants ?? [];
  const capacitat = (inc.impacte?.capacitat ?? []).filter((g) => g.nivell !== "ok" || g.sense_franja.length);
  const propostaActiva = inc.proposta && ["calculant", "pendent_validacio"].includes(inc.proposta.estat);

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

  async function nota_(accio: "escalar" | "descartar") {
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
        tornar={{ href: "/incidencies", text: "Incidències" }}
        titol={inc.titol}
        subtitol={
          <>
            {inc.tipus_nom}
            {inc.escenari && `, escenari ${inc.escenari}`}. Registrada per {inc.creat_per} el {dataHora(inc.creat_at)}.
          </>
        }
        accions={<Estat to={e.to}>{e.text}</Estat>}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Panell titol="Què passa">
            <div className="space-y-3 px-5 py-4">
              <p className="max-w-prose">{inc.descripcio}</p>
              {inc.efectes_resum.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-tinta-2">
                  {inc.efectes_resum.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              )}
              <p className="tabular text-sm text-tinta-3">Es coneix el {dataHora(inc.trigger_at)}</p>
            </div>
          </Panell>

          <Panell titol="Impacte">
            {cites.length === 0 ? (
              <div className="px-5 py-4">
                <Avis to="valid" titol="No afecta cap cita programada">
                  {capacitat.length ? "Però redueix la capacitat disponible: revisa l'avís de capacitat." : "Pots descartar-la o deixar-la registrada com a referència."}
                </Avis>
              </div>
            ) : (
              <>
                <p className="px-5 pt-4 text-sm text-tinta-2">
                  {plural(cites.length, "cita queda afectada", "cites queden afectades")} de {plural(participants.length, "participant", "participants")}:{" "}
                  {participants.map((p, i) => (
                    <span key={p}>
                      {i > 0 && ", "}
                      <Link href={`/participants/${p}`} className="font-semibold text-ruta hover:underline">
                        {p}
                      </Link>
                    </span>
                  ))}
                  .
                </p>
                <div className="overflow-x-auto">
                  <table className="mt-3 w-full min-w-[36rem] text-sm">
                    <thead className="text-left text-tinta-2">
                      <tr className="border-y border-linia">
                        <th className="px-5 py-2 font-normal">Participant</th>
                        <th className="py-2 font-normal">Activitat</th>
                        <th className="py-2 font-normal">Quan</th>
                        <th className="py-2 pr-5 font-normal">Recursos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cites.map((c) => (
                        <tr key={c.id} className="border-b border-linia last:border-0">
                          <td className="px-5 py-2 font-semibold">{c.participant_id}</td>
                          <td className="py-2">
                            {c.activitat_nom ?? c.activity_id}
                            <span className="block text-xs text-tinta-3">{c.visita_nom ?? c.visit_id}</span>
                          </td>
                          <td className="tabular py-2">
                            {dataCurta(c.inici)} {hora(c.inici)}–{hora(c.fi)}
                          </td>
                          <td className="py-2 pr-5 text-tinta-2">{(c.recursos_nom ?? c.recursos).join(", ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {capacitat.length > 0 && (
              <div className="space-y-3 border-t border-linia px-5 py-4">
                {capacitat.map((g) => (
                  <Avis key={g.grup} to={g.nivell === "saturat" ? "conflicte" : "pendent"} titol={`Capacitat de ${g.grup}${g.nivell === "saturat" ? " insuficient" : " ajustada"}`}>
                    Entre {dataCurta(g.periode.inici)} i {dataCurta(g.periode.fi)} cal {hores(g.demanda_min)} i n&apos;hi ha {hores(g.oferta_min)} disponibles.
                    {g.sense_franja.length > 0 && ` ${plural(g.sense_franja.length, "activitat no té", "activitats no tenen")} cap franja dins de la seva finestra.`}{" "}
                    <Link href="/capacitat" className="font-semibold underline">
                      Veure capacitat
                    </Link>
                  </Avis>
                ))}
              </div>
            )}
          </Panell>

          <Panell titol="Historial">
            <ol className="relative space-y-4 px-5 py-4">
              {inc.historial.map((h, i) => {
                const est = ESTAT_INCIDENCIA[h.estat as keyof typeof ESTAT_INCIDENCIA];
                return (
                  <li key={i} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 text-sm">
                    <span className="tabular text-tinta-3">{dataHora(h.at)}</span>
                    <span className="border-l-2 border-linia-forta pl-4">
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
          </Panell>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-20 xl:self-start">
          {inc.proposta && (
            <Panell titol="Proposta de reprogramació">
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <Codi>{inc.proposta.id}</Codi>
                  <Estat to={ESTAT_PROPOSTA[inc.proposta.estat].to}>{ESTAT_PROPOSTA[inc.proposta.estat].text}</Estat>
                </div>
                {inc.proposta.estat === "calculant" && <Progres fet={inc.proposta.progres.fet} total={inc.proposta.progres.total} />}
                <Link href={`/propostes/${inc.proposta.id}`} className="inline-block font-semibold text-ruta hover:underline">
                  {inc.proposta.estat === "pendent_validacio" ? "Comparar i validar alternatives" : "Veure la proposta"}
                </Link>
              </div>
            </Panell>
          )}

          {coord && obert && (
            <Panell titol="Què vols fer">
              <div className="space-y-4 px-5 py-4">
                {!propostaActiva && (
                  <div className="space-y-2">
                    <Boto variant="principal" className="w-full" carregant={fent === "simular"} disabled={!!fent} onClick={simular}>
                      Calcular alternatives
                    </Boto>
                    <p className="text-xs text-tinta-3">Es comparen tres estratègies. L&apos;agenda no canvia fins que en validis una.</p>
                  </div>
                )}
                <div className={propostaActiva ? "space-y-2" : "space-y-2 border-t border-linia pt-4"}>
                  <label htmlFor="nota" className="block text-sm font-semibold">
                    Nota
                  </label>
                  <textarea id="nota" rows={2} className={controlCls} value={nota} onChange={(ev) => setNota(ev.target.value)} placeholder="Motiu de la decisió" />
                  <div className="flex flex-wrap gap-2">
                    {inc.estat !== "escalada" && (
                      <Boto mida="sm" variant="secundari" carregant={fent === "escalar"} disabled={!!fent} onClick={() => nota_("escalar")}>
                        Escalar a coordinació
                      </Boto>
                    )}
                    <Boto mida="sm" variant="fantasma" carregant={fent === "descartar"} disabled={!!fent} onClick={() => nota_("descartar")}>
                      Descartar
                    </Boto>
                  </div>
                </div>
                <ErrorCaixa error={errAccio} />
              </div>
            </Panell>
          )}

          {!coord && obert && <p className="text-sm text-tinta-2">Coordinació revisarà aquesta incidència i decidirà com reprogramar.</p>}
        </aside>
      </div>
    </>
  );
}
