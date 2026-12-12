"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Boto, Camp, controlCls, cx, ErrorCaixa } from "@/components/ui";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { DIES, dataCurta, hora, sumaDies } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, EstatGeneral, Incidencia, ParticipantResum, Protocol, Recurs } from "@/types/api";

type Tipus = "RESOURCE_ABSENCE" | "CANCEL_APPOINTMENT" | "RESULT_DELAY" | "LIMIT_AVAILABILITY";

const TIPUS: { id: Tipus; text: string; ajuda: string }[] = [
  { id: "RESOURCE_ABSENCE", text: "Un recurs no estarà disponible", ajuda: "Absència d'un professional, avaria d'un equip o sala tancada." },
  { id: "CANCEL_APPOINTMENT", text: "Un participant cancel·la una cita", ajuda: "La cita s'anul·la i el participant no pot venir en aquella franja." },
  { id: "RESULT_DELAY", text: "Un resultat arribarà més tard", ajuda: "Endarrereix la disponibilitat d'un informe i les activitats que en depenen." },
  { id: "LIMIT_AVAILABILITY", text: "Canvia la disponibilitat d'un participant", ajuda: "Substitueix els dies i les hores en què el participant pot venir." },
];

export function NovaIncidencia({ tancar }: { tancar: () => void }) {
  const router = useRouter();
  const { identitat } = useIdentitat();
  const esSeccio = identitat.rol === "seccio";
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const avui = estat?.sim_now.slice(0, 10) ?? "2027-01-31";

  const [tipus, setTipus] = useState<Tipus>("RESOURCE_ABSENCE");
  const [motiu, setMotiu] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Camps de cada tipus
  const [recurs, setRecurs] = useState("");
  const [dataInici, setDataInici] = useState("");
  const [dataFi, setDataFi] = useState("");
  const [hInici, setHInici] = useState("08:00");
  const [hFi, setHFi] = useState("16:00");
  const [cita, setCita] = useState("");
  const [participant, setParticipant] = useState("");
  const [visita, setVisita] = useState("S");
  const [activitat, setActivitat] = useState("A05");
  const [dies, setDies] = useState(3);
  const [diesSetmana, setDiesSetmana] = useState<number[]>([2, 5]);
  const [dispInici, setDispInici] = useState("08:00");
  const [dispFi, setDispFi] = useState("12:00");

  const { data: recursos } = useApi<Recurs[]>("/api/recursos");
  const { data: participants } = useApi<ParticipantResum[]>(tipus !== "RESOURCE_ABSENCE" ? "/api/participants" : null);
  const { data: agenda } = useApi<Agenda>(tipus === "CANCEL_APPOINTMENT" ? `/api/agenda?desde=${avui}&fins=${sumaDies(avui, 120)}` : null);
  const { data: protocol } = useApi<Protocol>(tipus === "RESULT_DELAY" && estat ? `/api/protocols/${estat.protocol.id}` : null);

  const recursosVisibles = useMemo(() => (recursos ?? []).filter((r) => !esSeccio || r.seccio === identitat.seccio), [recursos, esSeccio, identitat.seccio]);
  const citesFutures = useMemo(() => (agenda?.cites ?? []).filter((c) => c.estat_actual === "confirmada" && (!participant || c.participant_id === participant)), [agenda, participant]);
  const tipusVisibles = esSeccio ? TIPUS.filter((t) => t.id === "RESOURCE_ABSENCE") : TIPUS;
  const informes = (protocol?.activitats ?? []).filter((a) => a.informe);

  function cos(): Record<string, unknown> {
    switch (tipus) {
      case "RESOURCE_ABSENCE":
        return { resource_id: recurs, data_inici: dataInici, data_fi: dataFi || dataInici, inici: hInici, fi: hFi };
      case "CANCEL_APPOINTMENT":
        return { booking_id: cita };
      case "RESULT_DELAY":
        return { participant_id: participant, visit_id: visita, activity_id: activitat, dies };
      case "LIMIT_AVAILABILITY":
        return { participant_id: participant, disponibilitat: [...diesSetmana].sort().map((d) => ({ dia_setmana: d, inici: dispInici, fi: dispFi })) };
    }
  }

  const complet =
    (tipus === "RESOURCE_ABSENCE" && recurs && dataInici && (!dataFi || dataFi>=dataInici) && hInici<hFi) ||
    (tipus === "CANCEL_APPOINTMENT" && citesFutures.some(c=>c.id===cita)) ||
    (tipus === "RESULT_DELAY" && participant && dies > 0) ||
    (tipus === "LIMIT_AVAILABILITY" && participant && diesSetmana.length && dispInici < dispFi);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviant(true);
    setError(null);
    try {
      const inc = await apiSend<Incidencia>("POST", "/api/incidencies", { tipus, motiu, ...cos() });
      refrescarTot();
      tancar();
      router.push(`/incidencies/${inc.id}`);
    } catch (err) {
      setError(err);
      setEnviant(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">Què ha passat</legend>
        {tipusVisibles.map((t) => (
          <label key={t.id} className={cx("flex cursor-pointer gap-3 rounded-[var(--radius-control)] border px-3 py-2.5", tipus === t.id ? "border-ruta bg-ruta-clar/50" : "border-linia")}>
            <input type="radio" name="tipus" checked={tipus === t.id} onChange={() => setTipus(t.id)} className="mt-1 h-4 w-4 accent-[var(--color-ruta)]" />
            <span>
              <span className="block font-semibold">{t.text}</span>
              <span className="block text-sm text-tinta-2">{t.ajuda}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {tipus === "RESOURCE_ABSENCE" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Camp etiqueta="Recurs" obligatori ajuda={esSeccio ? `Només recursos de ${identitat.seccio}` : undefined}>
              {(id) => (
                <select id={id} className={controlCls} value={recurs} onChange={(e) => setRecurs(e.target.value)}>
                  <option value="">Tria un recurs</option>
                  {recursosVisibles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nom} ({r.id})
                    </option>
                  ))}
                </select>
              )}
            </Camp>
          </div>
          <Camp etiqueta="Des del dia" obligatori>
            {(id) => <input id={id} type="date" min={avui} className={controlCls} value={dataInici} onChange={(e) => setDataInici(e.target.value)} />}
          </Camp>
          <Camp etiqueta="Fins al dia" ajuda="Deixa-ho buit si és un sol dia">
            {(id) => <input id={id} type="date" min={dataInici || avui} className={controlCls} value={dataFi} onChange={(e) => setDataFi(e.target.value)} />}
          </Camp>
          <Camp etiqueta="Des de les">
            {(id) => <input id={id} type="time" step={300} className={controlCls} value={hInici} onChange={(e) => setHInici(e.target.value)} />}
          </Camp>
          <Camp etiqueta="Fins a les">
            {(id) => <input id={id} type="time" step={300} className={controlCls} value={hFi} onChange={(e) => setHFi(e.target.value)} />}
          </Camp>
        </div>
      )}

      {tipus !== "RESOURCE_ABSENCE" && (
        <Camp etiqueta="Participant" obligatori={tipus !== "CANCEL_APPOINTMENT"}>
          {(id) => (
            <select id={id} className={controlCls} value={participant} onChange={(e) => setParticipant(e.target.value)}>
              <option value="">{tipus === "CANCEL_APPOINTMENT" ? "Tots els participants" : "Tria un participant"}</option>
              {(participants ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id}
                </option>
              ))}
            </select>
          )}
        </Camp>
      )}

      {tipus === "CANCEL_APPOINTMENT" && (
        <Camp etiqueta="Cita confirmada" obligatori ajuda={citesFutures.length ? `${citesFutures.length} cites confirmades en els propers 4 mesos` : "No hi ha cites confirmades futures. Valida primer una planificació."}>
          {(id) => (
            <select id={id} className={controlCls} value={cita} onChange={(e) => setCita(e.target.value)}>
              <option value="">Tria una cita</option>
              {citesFutures.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.participant_id}, {dataCurta(c.inici)} {hora(c.inici)}, {c.activitat_nom} ({c.visit_id})
                </option>
              ))}
            </select>
          )}
        </Camp>
      )}

      {tipus === "RESULT_DELAY" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Camp etiqueta="Visita">
            {(id) => (
              <select id={id} className={controlCls} value={visita} onChange={(e) => setVisita(e.target.value)}>
                {(protocol?.visites ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Resultat">
            {(id) => (
              <select id={id} className={controlCls} value={activitat} onChange={(e) => setActivitat(e.target.value)}>
                {informes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.informe!.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Dies de retard">
            {(id) => <input id={id} type="number" min={1} max={30} className={controlCls} value={dies} onChange={(e) => setDies(Number(e.target.value))} />}
          </Camp>
        </div>
      )}

      {tipus === "LIMIT_AVAILABILITY" && (
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Dies que pot venir</legend>
            <div className="flex flex-wrap gap-2">
              {DIES.slice(0, 5).map((d, i) => {
                const n = i + 1;
                const on = diesSetmana.includes(n);
                return (
                  <label key={d} className={cx("cursor-pointer rounded-full border px-3 py-1 text-sm", on ? "border-ruta bg-ruta-clar font-semibold text-ruta" : "border-linia-forta")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setDiesSetmana(on ? diesSetmana.filter((x) => x !== n) : [...diesSetmana, n])} />
                    {d}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Camp etiqueta="Des de les">
              {(id) => <input id={id} type="time" step={300} className={controlCls} value={dispInici} onChange={(e) => setDispInici(e.target.value)} />}
            </Camp>
            <Camp etiqueta="Fins a les">
              {(id) => <input id={id} type="time" step={300} className={controlCls} value={dispFi} onChange={(e) => setDispFi(e.target.value)} />}
            </Camp>
          </div>
        </div>
      )}

      <Camp etiqueta="Motiu" ajuda="Queda registrat a l'historial de canvis">
        {(id) => <textarea id={id} rows={3} className={controlCls} value={motiu} onChange={(e) => setMotiu(e.target.value)} />}
      </Camp>

      <ErrorCaixa error={error} />
      <div className="flex gap-2">
        <Boto type="submit" variant="principal" disabled={!complet} carregant={enviant}>
          Registrar incidència
        </Boto>
        <Boto type="button" variant="fantasma" onClick={tancar}>
          Cancel·lar
        </Boto>
      </div>
      <p className="text-xs text-tinta-3">Registrar-la no canvia cap agenda: primer veuràs l&apos;impacte i les alternatives.</p>
    </form>
  );
}
