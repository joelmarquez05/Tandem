"use client";

import { ChevronDown, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { avisar, Avis, Boto, Capcalera, Carregant, Codi, controlCls, cx, ErrorCaixa, Estat, Panell, Pestanyes } from "@/components/ui";
import { Comparacio, motiuRecomanada, TriaAlternatives } from "@/features/planificacio/comparacio";
import { LlistaCauses, Progres } from "@/features/planificacio/comu";
import { Canvis, ResultatsParticipants, Violacions, type NomsActivitat } from "@/features/planificacio/detall";
import { Cares } from "@/features/planificacio/visual";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataHora, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Causa, EstatGeneral, Protocol, Proposta } from "@/types/api";

type Vista = "canvis" | "participants" | "regles";

export default function PropostaPage() {
  const { id } = useParams<{ id: string }>();
  const { identitat } = useIdentitat();
  const pot = identitat.rol === "coordinacio";
  const {
    data: p,
    error,
    mutate,
  } = useApi<Proposta>(`/api/propostes/${id}`, {
    refreshInterval: (d?: Proposta) => (!d || d.estat === "calculant" ? 1500 : 0),
  });
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const { data: protocol } = useApi<Protocol>(estat ? `/api/protocols/${estat.protocol.id}` : null);
  const noms: NomsActivitat = useMemo(() => Object.fromEntries((protocol?.activitats ?? []).map((a) => [a.id, a.nom])), [protocol]);

  const [triada, setTriada] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("canvis");
  const [mesIndicadors, setMesIndicadors] = useState(false);
  const [detallInviable, setDetallInviable] = useState(false);
  const [motiu, setMotiu] = useState("");
  const [nota, setNota] = useState("");
  const [enviant, setEnviant] = useState<string | null>(null);
  const [errAccio, setErrAccio] = useState<unknown>(null);

  const seleccionada = triada ?? p?.alternativa_aprovada ?? p?.recomanada ?? p?.alternatives[0]?.id ?? null;
  const alt = p?.alternatives.find((a) => a.id === seleccionada);

  if (error) return <ErrorCaixa error={error} />;
  if (!p) return <Carregant text="Carregant la proposta…" />;

  const e = ESTAT_PROPOSTA[p.estat];
  const tornar = p.incident_id ? { href: `/incidencies/${p.incident_id}`, text: `Incidència ${p.incident_id}` } : { href: "/planificacio", text: "Planificació" };
  const obert = p.estat === "pendent_validacio";

  async function accio(tipus: "aprovar" | "rebutjar" | "escalar") {
    setEnviant(tipus);
    setErrAccio(null);
    try {
      if (tipus === "escalar") {
        await apiSend("POST", `/api/incidencies/${p!.incident_id}/escalar`, { nota });
        avisar("Incidència escalada a coordinació");
      } else {
        await apiSend("POST", `/api/propostes/${p!.id}/${tipus}`, { alternativa: seleccionada, motiu });
        avisar(tipus === "aprovar" ? "Proposta validada i agenda actualitzada" : "Proposta rebutjada", tipus === "aprovar" ? "valid" : "neutre");
      }
      await mutate();
      refrescarTot();
    } catch (err) {
      setErrAccio(err);
    } finally {
      setEnviant(null);
    }
  }

  // Conseqüències de l'alternativa triada, abans de validar
  const canvis = alt?.canvis ?? [];
  const confirmadesMogudes = canvis.filter((c) => (c.tipus === "moguda" || c.tipus === "cancel·lada") && c.estat_previ === "confirmada");
  const partsAfectats = new Set(canvis.filter((c) => c.tipus !== "mantinguda").map((c) => c.participant_id));
  const altres = alt?.metriques.altres_participants_afectats ?? [];
  const conflictes = (alt?.violacions ?? []).filter((v) => v.gravetat === "conflicte").length;
  const totesInviables = p.alternatives.length > 0 && p.alternatives.every((a) => a.estat === "inviable");
  const vistaEf: Vista = totesInviables && vista === "canvis" ? "participants" : vista;
  const causesInviable = p.estat === "inviable" ? agruparCauses(p.alternatives[0]?.participants ?? []) : [];
  const rec = p.alternatives.find((a) => a.id === p.recomanada);

  return (
    <>
      <Capcalera
        tornar={tornar}
        titol={p.tipus === "planificacio" ? p.titol : `Reprogramació de la incidència ${p.incident_id}`}
        subtitol={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Cares ids={p.participants} max={10} />
            <span>
              {plural(p.participants.length, "participant", "participants")}, calculada el {dataHora(p.creat_at)}.
            </span>
          </span>
        }
        accions={
          <>
            <Estat to={e.to}>{e.text}</Estat>
            {p.alternatives.length > 0 && (
              <Boto onClick={() => window.dispatchEvent(new Event("tandem:copilot"))}>
                <Sparkles size={16} aria-hidden="true" />
                Explica la proposta amb Flow AI
              </Boto>
            )}
          </>
        }
      />

      {p.estat === "calculant" && (
        <Panell className="max-w-xl">
          <div className="space-y-3 px-5 py-5">
            <p className="font-semibold">Calculant les alternatives</p>
            <p className="text-sm text-tinta-2">El motor prova cada estratègia participant per participant i comprova les regles del protocol.</p>
            <Progres fet={p.progres.fet} total={p.progres.total} />
          </div>
        </Panell>
      )}

      {p.estat === "error" && <ErrorCaixa error={`El càlcul ha fallat: ${p.error ?? "error desconegut"}`} />}

      {p.estat === "inviable" && (
        <Panell titol="No hi ha cap agenda vàlida" className="mb-6">
          <div className="space-y-4 px-5 py-4">
            <p className="max-w-prose text-sm text-tinta-2">
              Cap estratègia compleix totes les regles. Tàndem no relaxa les finestres ni treu activitats obligatòries: cal més capacitat (franges extraordinàries autoritzades) o redistribuir recursos.
            </p>
            <LlistaCauses causes={causesInviable} />
            {p.incident_id && pot && (
              <div className="space-y-2 border-t border-linia pt-4">
                <label className="block text-sm font-semibold" htmlFor="nota-escalar">
                  Nota per escalar
                </label>
                <textarea
                  id="nota-escalar"
                  rows={2}
                  className={controlCls}
                  value={nota}
                  onChange={(ev) => setNota(ev.target.value)}
                  placeholder="Per exemple: demanar a Imatge franges extraordinàries de PET al febrer"
                />
                <Boto variant="perill" carregant={enviant === "escalar"} onClick={() => accio("escalar")}>
                  Escalar a coordinació
                </Boto>
              </div>
            )}
          </div>
        </Panell>
      )}

      {totesInviables && alt && (
        <div>
          <button type="button" aria-expanded={detallInviable} onClick={() => setDetallInviable(!detallInviable)} className="inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
            Detall per participant
            <ChevronDown size={15} aria-hidden="true" className={cx("transition-transform", detallInviable && "rotate-180")} />
          </button>
          {detallInviable && (
            <Panell className="mt-3">
              <div className="px-5 pt-3">
                <Pestanyes<Vista>
                  etiqueta="Detall de l'alternativa"
                  valor={vistaEf}
                  canviar={setVista}
                  opcions={[
                    { id: "participants", text: "Participants", compte: alt.participants?.length },
                    { id: "regles", text: "Regles", compte: (alt.violacions ?? []).length },
                  ]}
                />
              </div>
              {vistaEf === "participants" && <ResultatsParticipants alt={alt} />}
              {vistaEf === "regles" && <Violacions alt={alt} />}
            </Panell>
          )}
        </div>
      )}

      {p.alternatives.length > 0 && !totesInviables && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <section aria-label="Alternatives" className="min-w-0 xl:col-start-1">
            <TriaAlternatives alternatives={p.alternatives} tipus={p.tipus} seleccionada={seleccionada} triar={setTriada} recomanada={p.recomanada} />
            <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              {rec ? (
                <p className="max-w-prose text-sm text-tinta-2">
                  <span className="font-semibold text-tinta">Es recomana «{rec.nom}»</span> perquè {motiuRecomanada(p.tipus).charAt(0).toLowerCase() + motiuRecomanada(p.tipus).slice(1)}
                </p>
              ) : (
                <span />
              )}
              <button type="button" aria-expanded={mesIndicadors} onClick={() => setMesIndicadors(!mesIndicadors)} className="inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
                Més indicadors
                <ChevronDown size={15} aria-hidden="true" className={cx("transition-transform", mesIndicadors && "rotate-180")} />
              </button>
            </div>
            {mesIndicadors && (
              <Panell className="mt-3">
                <Comparacio alternatives={p.alternatives} seleccionada={seleccionada} triar={setTriada} recomanada={p.recomanada} />
              </Panell>
            )}
          </section>

          {alt && (
            <aside className="xl:sticky xl:top-20 xl:col-start-2 xl:row-span-2 xl:row-start-1">
              <Panell titol={obert ? "Decisió" : "Estat de la proposta"}>
                <div className="space-y-4 px-5 py-4">
                  <div>
                    <p className="text-sm text-tinta-2">{p.estat === "aprovada" && alt.id === p.alternativa_aprovada ? "Alternativa aplicada" : "Alternativa triada"}</p>
                    <p className="text-lg font-bold tracking-tight">{alt.nom}</p>
                  </div>
                  {alt.estat !== "inviable" && (
                    <ul className="space-y-1.5 text-sm">
                      <li>
                        {confirmadesMogudes.length > 0 ? (
                          <span className="font-semibold text-pendent">
                            {confirmadesMogudes.length === 1 ? "Es mourà" : "Es mouran"} {plural(confirmadesMogudes.length, "cita confirmada", "cites confirmades")} de{" "}
                            {plural(new Set(confirmadesMogudes.map((c) => c.participant_id)).size, "participant", "participants")}.
                          </span>
                        ) : (
                          "No es mou cap cita confirmada."
                        )}
                      </li>
                      <li>{resumCanvis(alt.metriques.cites_noves, alt.metriques.cites_mogudes, partsAfectats.size)}</li>
                      {altres.length > 0 && <li className="font-semibold text-pendent">També canvia l&apos;agenda de {altres.join(", ")}.</li>}
                      {alt.estat === "parcial" && <li className="font-semibold text-conflicte">Alguns participants no tenen agenda vàlida i conserven les cites actuals.</li>}
                    </ul>
                  )}
                  {obert && pot ? (
                    <>
                      {conflictes > 0 && (
                        <Avis to="conflicte" titol="No es pot validar">
                          L&apos;alternativa incompleix {plural(conflictes, "regla", "regles")}.
                        </Avis>
                      )}
                      <div className="space-y-1.5">
                        <label htmlFor="motiu" className="block text-sm font-semibold">
                          Motiu <span className="font-normal text-tinta-3">(queda a l&apos;historial)</span>
                        </label>
                        <textarea
                          id="motiu"
                          rows={2}
                          className={controlCls}
                          value={motiu}
                          onChange={(ev) => setMotiu(ev.target.value)}
                          placeholder="Per exemple: el participant hi està d'acord"
                        />
                      </div>
                      <ErrorCaixa error={errAccio} />
                      <div className="flex flex-col gap-2">
                        <Boto
                          variant="principal"
                          disabled={!!enviant || alt.estat === "inviable" || (p.tipus === "reprogramacio" && alt.estat === "parcial") || conflictes > 0}
                          carregant={enviant === "aprovar"}
                          onClick={() => accio("aprovar")}
                        >
                          Validar i aplicar
                        </Boto>
                        <Boto variant="secundari" carregant={enviant === "rebutjar"} onClick={() => accio("rebutjar")}>
                          Rebutjar
                        </Boto>
                      </div>
                      <p className="text-xs text-tinta-3">En validar, s&apos;actualitzen les agendes i s&apos;avisa els participants i les seccions afectades.</p>
                    </>
                  ) : (
                    <DecisioPresa p={p} pot={pot} />
                  )}
                </div>
              </Panell>
            </aside>
          )}

          {alt && (
            <Panell className="min-w-0 xl:col-start-1">
              <div className="px-5 pt-3">
                <Pestanyes<Vista>
                  etiqueta="Detall de l'alternativa"
                  valor={vistaEf}
                  canviar={setVista}
                  opcions={[
                    { id: "canvis", text: "Canvis a l'agenda", compte: canvis.filter((c) => c.tipus !== "mantinguda").length },
                    { id: "participants", text: "Participants", compte: alt.participants?.length },
                    { id: "regles", text: "Regles", compte: (alt.violacions ?? []).length },
                  ]}
                />
              </div>
              {vistaEf === "canvis" && <Canvis alt={alt} noms={noms} />}
              {vistaEf === "participants" && <ResultatsParticipants alt={alt} />}
              {vistaEf === "regles" && <Violacions alt={alt} />}
            </Panell>
          )}
        </div>
      )}
    </>
  );
}

function DecisioPresa({ p, pot }: { p: Proposta; pot: boolean }) {
  if (p.estat === "aprovada")
    return (
      <Avis to="valid" titol="Validada">
        {p.aprovada_per} va aplicar «{p.alternatives.find((a) => a.id === p.alternativa_aprovada)?.nom ?? p.alternativa_aprovada}».
        {p.motiu && <span className="mt-1 block">Motiu: {p.motiu}</span>}
        <Link href="/historial" className="mt-2 block font-semibold text-ruta hover:underline">
          Veure l&apos;historial de canvis
        </Link>
      </Avis>
    );
  if (p.estat === "pendent_validacio" && !pot) return <p className="text-sm text-tinta-2">Pendent que coordinació la validi.</p>;
  if (p.estat === "obsoleta") return <p className="text-sm text-tinta-2">Les dades han canviat des que es va calcular. Torna a calcular les alternatives.</p>;
  if (p.estat === "rebutjada") return <p className="text-sm text-tinta-2">Rebutjada{p.motiu ? `: ${p.motiu}` : "."} L&apos;agenda no ha canviat.</p>;
  if (p.estat === "inviable") return <p className="text-sm text-tinta-2">No es pot validar: cap alternativa té agenda vàlida.</p>;
  return (
    <p className="text-sm text-tinta-2">
      {ESTAT_PROPOSTA[p.estat].text}. <Codi>{p.id}</Codi>
    </p>
  );
}

/** Agrupa les causes iguals de diversos participants: «Títol», afecta P001, P002… */
function agruparCauses(resultats: { participant_id: string; causes: Causa[] }[]): Causa[] {
  const grups = new Map<string, { causa: Causa; participants: string[] }>();
  for (const r of resultats)
    for (const c of r.causes) {
      const k = c.titol + "|" + c.regles.join(",");
      const g = grups.get(k);
      if (g) {
        if (!g.participants.includes(r.participant_id)) g.participants.push(r.participant_id);
      } else grups.set(k, { causa: c, participants: [r.participant_id] });
    }
  return [...grups.values()].map(({ causa, participants }) => ({
    ...causa,
    detall: participants.length > 1 ? `Afecta ${participants.join(", ")}. Per exemple, ${participants[0]}: ${causa.detall}` : `${participants[0]}: ${causa.detall}`,
  }));
}

function resumCanvis(noves: number, mogudes: number, participants: number): string {
  const parts = [noves && plural(noves, "cita nova", "cites noves"), mogudes && plural(mogudes, "cita moguda", "cites mogudes")].filter(Boolean);
  if (!parts.length) return "L'agenda no canvia.";
  return `${parts.join(" i ")} per a ${plural(participants, "participant", "participants")}.`;
}
