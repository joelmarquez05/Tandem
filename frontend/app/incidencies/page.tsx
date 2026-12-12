"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { avisar, Boto, Buit, Calaix, Capcalera, Carregant, Codi, ErrorCaixa, Estat, Panell } from "@/components/ui";
import { NovaIncidencia } from "@/features/incidencies/nova";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { ESTAT_INCIDENCIA } from "@/lib/etiquetes";
import { dataHora, plural } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Escenari, Incidencia } from "@/types/api";

export default function IncidenciesPage() {
  const router = useRouter();
  const { identitat } = useIdentitat();
  const coord = identitat.rol === "coordinacio";
  const { data: escenaris } = useApi<Escenari[]>("/api/escenaris");
  const { data: incidencies, error } = useApi<Incidencia[]>("/api/incidencies", { refreshInterval: 5000 });
  const [nova, setNova] = useState(false);
  const [registrant, setRegistrant] = useState<string | null>(null);
  const [errEsc, setErrEsc] = useState<unknown>(null);

  async function registrar(id: string) {
    setRegistrant(id);
    setErrEsc(null);
    try {
      const inc = await apiSend<Incidencia>("POST", `/api/incidencies/escenari/${id}`);
      refrescarTot();
      avisar(`Incidència ${inc.id} registrada`);
      router.push(`/incidencies/${inc.id}`);
    } catch (e) {
      setErrEsc(e);
      setRegistrant(null);
    }
  }

  const obertes = (incidencies ?? []).filter((i) => ["oberta", "pendent_validacio", "escalada"].includes(i.estat));
  const tancades = (incidencies ?? []).filter((i) => !["oberta", "pendent_validacio", "escalada"].includes(i.estat));

  return (
    <>
      <Capcalera
        titol="Incidències"
        subtitol="Cancel·lacions, avaries, absències i canvis de disponibilitat. Per a cada una veus quines cites queden afectades i quines alternatives hi ha abans de canviar res."
        accions={
          (coord || identitat.rol === "seccio") && (
            <Boto variant="principal" onClick={() => setNova(true)}>
              Nova incidència
            </Boto>
          )
        }
      />

      <div className="space-y-6">
        <Panell titol={`Obertes${obertes.length ? ` (${obertes.length})` : ""}`}>
          {error ? (
            <ErrorCaixa error={error} className="m-5" />
          ) : !incidencies ? (
            <Carregant />
          ) : obertes.length === 0 ? (
            <Buit titol="No hi ha cap incidència oberta">Quan algú registri un imprevist, apareixerà aquí fins que es resolgui o es descarti.</Buit>
          ) : (
            <LlistaIncidencies items={obertes} />
          )}
        </Panell>

        {coord && (
          <Panell titol="Escenaris del repte">
            <p className="max-w-prose px-5 pt-4 text-sm text-tinta-2">
              Els sis escenaris de NEURO-RUTA 02 són independents. Per provar-los un a un, restableix el pla validat abans de cada prova.
            </p>
            <RestablirPla />
            <ErrorCaixa error={errEsc} className="mx-5 mb-3" />
            {!escenaris ? (
              <Carregant />
            ) : (
              <ul className="divide-y divide-linia border-t border-linia">
                {escenaris.map((e) => (
                  <li key={e.id} className="grid gap-x-5 gap-y-1 px-5 py-3 md:grid-cols-[3.5rem_minmax(0,1fr)_auto] md:items-center">
                    <span className="text-lg font-bold text-ruta">{e.id}</span>
                    <div className="min-w-0">
                      <p className="font-semibold">{e.tipus_nom}</p>
                      <p className="text-sm text-tinta-2">{e.accio}</p>
                      <p className="tabular mt-0.5 text-xs text-tinta-3">Es produeix el {dataHora(e.trigger_at)}</p>
                    </div>
                    <div className="flex items-center gap-2 md:justify-end">
                      {e.incident_id && (
                        <Link href={`/incidencies/${e.incident_id}`} className="text-sm font-semibold text-ruta hover:underline">
                          Veure {e.incident_id}
                        </Link>
                      )}
                      <Boto mida="sm" carregant={registrant === e.id} onClick={() => registrar(e.id)}>
                        {e.incident_id ? "Registrar de nou" : "Registrar"}
                      </Boto>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panell>
        )}

        {tancades.length > 0 && (
          <Panell titol="Tancades">
            <LlistaIncidencies items={tancades} />
          </Panell>
        )}
      </div>

      <Calaix obert={nova} tancar={() => setNova(false)} titol="Nova incidència">
        <NovaIncidencia tancar={() => setNova(false)} />
      </Calaix>
    </>
  );
}

function LlistaIncidencies({ items }: { items: Incidencia[] }) {
  return (
    <ul className="divide-y divide-linia">
      {items.map((i) => {
        const e = ESTAT_INCIDENCIA[i.estat];
        const n = i.impacte?.cites_afectades?.length ?? 0;
        return (
          <li key={i.id}>
            <Link href={`/incidencies/${i.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-paper">
              <Codi>{i.id}</Codi>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{i.titol}</span>
                <span className="block text-sm text-tinta-2">
                  {i.tipus_nom}
                  {i.escenari ? `, escenari ${i.escenari}` : ""}. {n ? plural(n, "cita afectada", "cites afectades") : "Sense cites afectades"}.
                </span>
              </span>
              <span className="tabular text-sm text-tinta-3">{dataHora(i.creat_at)}</span>
              <Estat to={e.to}>{e.text}</Estat>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RestablirPla() {
  const { data: estat } = useApi<{ instantanies: { pla_validat: boolean } }>("/api/estat");
  const [fent, setFent] = useState(false);
  if (!estat?.instantanies.pla_validat)
    return <p className="px-5 pb-3 pt-1 text-sm text-pendent">Encara no hi ha cap pla validat: els escenaris només afecten agendes ja validades.</p>;
  return (
    <div className="px-5 pb-3 pt-2">
      <Boto
        mida="sm"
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
        Restablir el pla validat
      </Boto>
    </div>
  );
}
