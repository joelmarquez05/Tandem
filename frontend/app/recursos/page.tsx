"use client";

import Link from "next/link";
import { useState } from "react";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { DIES, dataHora, dataNum, percentatge, sumaDies } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { EstatGeneral, Recurs } from "@/types/api";
import { avisar, Boto, Capcalera, Carregant, controlCls, cx, Estat, Panell } from "@/components/ui";

const DISP = {
  al_dia: { text: "Confirmada", to: "valid" as const },
  per_caducar: { text: "Per caducar", to: "pendent" as const },
  caducada: { text: "Sense confirmar", to: "conflicte" as const },
};

export default function PaginaRecursos() {
  const { identitat } = useIdentitat();
  const { data: recursos } = useApi<Recurs[]>("/api/recursos");
  const { data: estat } = useApi<EstatGeneral>("/api/estat");
  const avui = estat?.sim_now.slice(0, 10);

  if (!recursos || !avui) return <Carregant />;

  const meva = identitat.rol === "seccio" ? identitat.seccio : undefined;
  const seccions = [...new Set(recursos.map((r) => r.seccio))].sort((a, b) => (a === meva ? -1 : b === meva ? 1 : a.localeCompare(b)));

  return (
    <>
      <Capcalera
        titol="Recursos i disponibilitat"
        subtitol={
          meva
            ? `Confirma fins quan estan disponibles els recursos de ${meva}. Planificació només fa servir franges confirmades amb prou antelació.`
            : "Cada secció confirma la disponibilitat dels seus recursos. Si no està confirmada per als propers 30 dies, apareix una alerta preventiva."
        }
        accions={
          <Link href="/incidencies" className="inline-flex h-10 items-center rounded-[var(--radius-control)] border border-linia-forta bg-superficie px-4 text-sm font-semibold hover:bg-paper">
            Comunicar una absència
          </Link>
        }
      />
      <div className="space-y-6">
        {seccions.map((s) => (
          <Seccio key={s} seccio={s} recursos={recursos.filter((r) => r.seccio === s)} avui={avui} pot={identitat.rol === "coordinacio" || s === meva} esCoordinacio={identitat.rol === "coordinacio"} />
        ))}
      </div>
    </>
  );
}

function Seccio({ seccio, recursos, avui, pot, esCoordinacio }: { seccio: string; recursos: Recurs[]; avui: string; pot: boolean; esCoordinacio: boolean }) {
  const [enviant, setEnviant] = useState(false);
  const pendents = recursos.filter((r) => r.disponibilitat_estat !== "al_dia").length;
  return (
    <Panell
      titol={seccio}
      accio={
        <div className="flex items-center gap-3">
          {pendents > 0 ? <Estat to="pendent">{pendents} per confirmar</Estat> : <Estat to="valid">Tot confirmat</Estat>}
          {esCoordinacio && pendents > 0 && (
            <Boto
              mida="sm"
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
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="text-left text-tinta-2">
              <th className="px-5 py-2 font-semibold">Recurs</th>
              <th className="px-3 py-2 font-semibold">Grup</th>
              <th className="px-3 py-2 font-semibold">Horari habitual</th>
              <th className="px-3 py-2 font-semibold">Ocupació del grup</th>
              <th className="px-3 py-2 font-semibold">Disponibilitat</th>
              <th className="px-5 py-2 font-semibold">
                <span className="sr-only">Accions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {recursos.map((r) => (
              <Fila key={r.id} r={r} avui={avui} pot={pot} />
            ))}
          </tbody>
        </table>
      </div>
    </Panell>
  );
}

function Fila({ r, avui, pot }: { r: Recurs; avui: string; pot: boolean }) {
  const [obert, setObert] = useState(false);
  const [fins, setFins] = useState(() => sumaDies(avui, 60));
  const [desant, setDesant] = useState(false);
  const d = DISP[r.disponibilitat_estat ?? "al_dia"];
  const actius = (r.bloquejos ?? []).filter((b) => b.fi.slice(0, 10) >= avui);
  return (
    <>
      <tr className="border-t border-linia align-top">
        <td className="px-5 py-3">
          <p className="font-semibold">{r.nom}</p>
          <p className="text-xs text-tinta-3">
            {r.id}, edifici {r.edifici}
          </p>
        </td>
        <td className="px-3 py-3">{r.grup}</td>
        <td className="tabular px-3 py-3">
          {r.inici_habitual}–{r.fi_habitual}
          <span className="block text-xs text-tinta-3">{dies(r.dies_setmana)}</span>
        </td>
        <td className="px-3 py-3">
          {r.ocupacio_grup?.ocupacio != null ? (
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-paper-2">
                <span className="block h-full bg-ruta" style={{ width: `${Math.min(100, r.ocupacio_grup.ocupacio * 100)}%` }} />
              </span>
              <span className="tabular text-tinta-2">{percentatge(r.ocupacio_grup.ocupacio)}</span>
            </span>
          ) : (
            <span className="text-tinta-3">Sense dades</span>
          )}
        </td>
        <td className="px-3 py-3">
          <Estat to={d.to}>{d.text}</Estat>
          <span className="tabular mt-1 block text-xs text-tinta-3">fins al {dataNum(r.disponibilitat_confirmada_fins)}</span>
        </td>
        <td className="px-5 py-3 text-right">
          {pot && !obert && (
            <Boto mida="sm" variant={r.disponibilitat_estat === "al_dia" ? "fantasma" : "principal"} onClick={() => setObert(true)}>
              Confirmar disponibilitat
            </Boto>
          )}
        </td>
      </tr>
      {obert && (
        <tr className="bg-paper/60">
          <td colSpan={6} className="px-5 py-3">
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setDesant(true);
                try {
                  await apiSend("POST", `/api/recursos/${r.id}/confirmar-disponibilitat`, { fins });
                  await refrescarTot();
                  avisar(`Disponibilitat de ${r.nom} confirmada fins al ${dataNum(fins)}`);
                  setObert(false);
                } catch (err) {
                  avisar(err instanceof Error ? err.message : "No s'ha pogut confirmar", "conflicte");
                } finally {
                  setDesant(false);
                }
              }}
            >
              <label className="text-sm">
                <span className="mb-1 block font-semibold">Disponible segons el calendari fins al</span>
                <input type="date" min={avui} value={fins} onChange={(e) => setFins(e.target.value)} className={cx(controlCls, "w-auto!")} required />
              </label>
              <p className="max-w-md pb-2 text-xs text-tinta-2">Confirmes que les franges lliures del calendari són reals fins a aquesta data. Les absències concretes es comuniquen com a incidència.</p>
              <div className="flex gap-2 pb-0.5">
                <Boto variant="principal" carregant={desant}>
                  Confirmar
                </Boto>
                <Boto type="button" variant="fantasma" onClick={() => setObert(false)}>
                  Cancel·lar
                </Boto>
              </div>
            </form>
          </td>
        </tr>
      )}
      {actius.length > 0 && (
        <tr>
          <td colSpan={6} className="px-5 pb-3">
            <ul className="space-y-1">
              {actius.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <Estat to="conflicte">No disponible</Estat>
                  <span className="tabular">
                    {dataHora(b.inici)} a {dataHora(b.fi)}
                  </span>
                  <span className="text-tinta-2">{b.motiu}</span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

function dies(ds: number[]): string {
  if (ds.length === 5 && ds.every((d, i) => d === i + 1)) return "de dilluns a divendres";
  return ds.map((d) => DIES[d - 1]).join(", ");
}
