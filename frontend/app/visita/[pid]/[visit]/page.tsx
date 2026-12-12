"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { avisar, Avis, Boto, Capcalera, Carregant, Codi, ErrorCaixa, Estat, Panell, Pestanyes, controlCls, cx } from "@/components/ui";
import { CampVisita, type Valors } from "@/features/visita/Camps";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { ESTAT_PROC, ESTAT_VISITA, SERVEI_COLOR } from "@/lib/etiquetes";
import { dataAmbDia, dataCurta, dataHora, dataNum, hora, minuts } from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { PlantillaVisita, RegistreClinic, SeccioVisita } from "@/types/api";

type RevisioAe = Record<string, { estat?: "actiu" | "resolt"; comentari?: string }>;

const SERVEI_PER_ROL: Record<string, string> = { neurologia: "Neurologia", infermeria: "Infermeria", neuropsicologia: "Neuropsicologia", imatge: "Imatge" };

export default function VisitaPage() {
  const { pid, visit } = useParams<{ pid: string; visit: string }>();
  const { identitat } = useIdentitat();
  const { data: tpl, error, isLoading, mutate } = useApi<PlantillaVisita>(`/api/visites/${pid}/${visit}`);
  const [rolTriat, setRol] = useState<string | null>(null);
  const rol = rolTriat ?? identitat.professional_rol ?? "tots";
  const [valors, setValors] = useState<Valors>({});
  const [curs, setCurs] = useState("");
  const [cursMeta, setCursMeta] = useState<{ origen: string; avis: string } | null>(null);
  const [completades, setCompletades] = useState<string[]>([]);
  const [carregat, setCarregat] = useState(false);
  const [accio, setAccio] = useState<null | "desar" | "esborrany" | "validar">(null);
  const [errorAccio, setErrorAccio] = useState<string | null>(null);

  // Carrega el registre desat una sola vegada (ajust d'estat durant el render)
  if (tpl && !carregat) {
    setCarregat(true);
    setValors(tpl.registre?.valors ?? {});
    setCurs(tpl.registre?.curs_clinic ?? "");
    setCompletades(tpl.seccions.filter((s) => s.estat === "realitzat").map((s) => s.activity_id));
  }

  const seccions = useMemo(() => (tpl ? tpl.seccions.filter((s) => rol === "tots" || s.rol === rol) : []), [tpl, rol]);

  if (error) return <ErrorCaixa error={error} />;
  if (isLoading || !tpl) return <Carregant />;

  const setValor = (id: string, v: unknown) => setValors((x) => ({ ...x, [id]: v }));
  const validat = tpl.registre?.estat === "validat";
  const tePrevia = seccions.some((s) => s.camps.some((c) => c.tipus === "revisio_ae" || c.tipus === "revisio_conmed"));
  const revisio = (valors.revisio_ae ?? {}) as RevisioAe;
  const conmed = (valors.revisio_conmed ?? {}) as Record<string, string>;
  const pendentsAe = tpl.previ.ae_actius.filter((a) => !revisio[a.record_id]?.estat).length;
  const rolRef = rol === "tots" ? undefined : rol;

  async function executar(tipus: "desar" | "esborrany" | "validar") {
    setAccio(tipus);
    setErrorAccio(null);
    try {
      if (tipus === "esborrany") {
        const r = await apiSend<{ text: string; origen: string; avis: string }>("POST", `/api/visites/${pid}/${visit}/esborrany`, { valors, rol: rolRef });
        setCurs(r.text);
        setCursMeta({ origen: r.origen, avis: r.avis });
        avisar("Esborrany del curs clínic generat. Revisa'l abans de validar.", "info");
      } else if (tipus === "desar") {
        await apiSend("POST", `/api/visites/${pid}/${visit}/desar`, { valors, curs_clinic: curs, rol: rolRef });
        avisar("Esborrany desat");
        mutate();
      } else {
        const r = await apiSend<{ procediments_actualitzats: string[] }>("POST", `/api/visites/${pid}/${visit}/validar`, { valors, curs_clinic: curs, rol: rolRef, activitats_completades: completades });
        avisar(`Registre validat. ${r.procediments_actualitzats.length} activitats marcades com a realitzades.`);
        await refrescarTot();
      }
    } catch (e) {
      setErrorAccio(e instanceof Error ? e.message : "No s'ha pogut completar l'acció");
    } finally {
      setAccio(null);
    }
  }

  const ev = ESTAT_VISITA[tpl.visita.estat];

  return (
    <div className="max-w-5xl">
      <Capcalera
        tornar={{ href: `/participants/${pid}`, text: `Participant ${pid}` }}
        titol={`${tpl.visita.nom}, participant ${pid}`}
        subtitol={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Estat to={ev.to}>{ev.text}</Estat>
            <span>
              Finestra del {dataNum(tpl.visita.finestra.inici)} al {dataNum(tpl.visita.finestra.fi)}
            </span>
            {tpl.visita.dies.length > 0 && <span>Dies: {tpl.visita.dies.map((d) => dataCurta(d)).join(", ")}</span>}
          </span>
        }
        accions={
          <span className="no-print flex gap-2">
            <Boto onClick={() => window.print()}>Imprimir</Boto>
          </span>
        }
      />

      <Avis to="neutre" className="mb-5">
        {tpl.avis}
      </Avis>
      {validat && (
        <Avis to="valid" titol="Registre validat" className="mb-5">
          Validat per {tpl.registre?.validat_per} el {tpl.registre?.validat_at && dataHora(tpl.registre.validat_at)}. Els canvis posteriors queden com a nou esborrany.
        </Avis>
      )}

      <div className="no-print mb-5">
        <Pestanyes
          etiqueta="Professional"
          valor={rol}
          canviar={setRol}
          opcions={[
            { id: "tots", text: "Totes les seccions", compte: tpl.seccions.length },
            ...tpl.rols_disponibles.map((r) => ({ id: r.id, text: r.nom, compte: tpl.seccions.filter((s) => s.rol === r.id).length })),
          ]}
        />
      </div>

      {/* Informació prèvia: continuïtat amb les visites anteriors */}
      <Panell
        titol="Informació prèvia"
        accio={tpl.visita_anterior && <span className="text-sm text-tinta-2">Des de la visita {tpl.visita_anterior}</span>}
        className="mb-5"
      >
        <div className="grid gap-6 px-5 py-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 font-semibold">
              Esdeveniments adversos actius
              {tePrevia && pendentsAe > 0 && <span className="ml-2 text-sm font-normal text-pendent">{pendentsAe} per revisar</span>}
            </h3>
            {!tpl.previ.ae_actius.length && <p className="text-sm text-tinta-3">Cap esdeveniment advers actiu.</p>}
            <ul className="space-y-3">
              {tpl.previ.ae_actius.map((ae) => (
                <RevisioAeItem
                  key={ae.id}
                  ae={ae}
                  editable={tePrevia}
                  valor={revisio[ae.record_id] ?? {}}
                  canviar={(r) => setValor("revisio_ae", { ...revisio, [ae.record_id]: { ...revisio[ae.record_id], ...r } })}
                />
              ))}
            </ul>
            {tpl.previ.ae_historial.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-semibold text-tinta-2">Historial d&apos;esdeveniments tancats ({tpl.previ.ae_historial.length})</summary>
                <ul className="mt-1.5 space-y-1 text-tinta-2">
                  {tpl.previ.ae_historial.map((a) => (
                    <li key={a.id}>
                      <Codi>{a.record_id}</Codi> {a.valor}, tancat. No requereix revisió.
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          <div className="space-y-5">
            <div>
              <h3 className="mb-2 font-semibold">Medicació concomitant</h3>
              {!tpl.previ.medicacio.length && <p className="text-sm text-tinta-3">Sense medicació registrada.</p>}
              <ul className="space-y-2 text-sm">
                {tpl.previ.medicacio.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {m.valor} <span className="text-tinta-3">({m.estat})</span>
                    </span>
                    {tePrevia && (
                      <select
                        aria-label={`Estat actual de ${m.valor}`}
                        className={cx(controlCls, "w-auto py-1")}
                        value={conmed[m.record_id] ?? ""}
                        onChange={(e) => setValor("revisio_conmed", { ...conmed, [m.record_id]: e.target.value })}
                      >
                        <option value="">Sense revisar</option>
                        <option value="vigent">Continua vigent</option>
                        <option value="suspès">Suspès</option>
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Puntuacions neuropsicològiques anteriors</h3>
              {!tpl.previ.puntuacions_nps.length ? (
                <p className="text-sm text-tinta-3">Encara no n&apos;hi ha.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {tpl.previ.puntuacions_nps.map((n) => (
                    <li key={n.id}>
                      {n.valor} <span className="text-tinta-3">a la visita {n.visit_id}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </Panell>

      {/* Seccions per activitat */}
      <div className="space-y-5">
        {seccions.map((s) => (
          <SeccioBloc
            key={s.activity_id}
            s={s}
            valors={valors}
            setValor={setValor}
            totes={tpl.seccions}
            completada={completades.includes(s.activity_id)}
            canviarCompletada={(c) => setCompletades((x) => (c ? [...new Set([...x, s.activity_id])] : x.filter((a) => a !== s.activity_id)))}
          />
        ))}
        {!seccions.length && <p className="text-sm text-tinta-2">Aquest professional no té activitats en aquesta visita.</p>}
      </div>

      {/* Curs clínic */}
      <Panell
        titol="Curs clínic"
        className="mt-5"
        accio={
          curs.trim() ? (
            <Boto
              mida="sm"
              variant="fantasma"
              onClick={async () => {
                await navigator.clipboard.writeText(curs);
                avisar("Curs clínic copiat al porta-retalls");
              }}
            >
              Copia per a la història
            </Boto>
          ) : null
        }
      >
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm text-tinta-2">L&apos;esborrany es genera a partir dels camps i de la informació prèvia. El professional el revisa i l&apos;edita abans de validar-lo.</p>
          {cursMeta && (
            <p className="text-xs text-tinta-2">
              <Estat to={cursMeta.origen === "ia" ? "ruta" : "neutre"}>{cursMeta.origen === "ia" ? "Generat amb IA" : "Generat amb plantilla"}</Estat> <span className="ml-1">{cursMeta.avis}</span>
            </p>
          )}
          <textarea aria-label="Text del curs clínic" rows={12} className={cx(controlCls, "leading-relaxed")} value={curs} onChange={(e) => setCurs(e.target.value)} placeholder="Encara no hi ha cap esborrany." />
        </div>
      </Panell>

      <ErrorCaixa error={errorAccio} className="mt-5" />

      <div className="no-print sticky bottom-0 mt-5 flex flex-wrap items-center gap-2 border-t border-linia bg-paper/95 py-3 backdrop-blur">
        <Boto variant="secundari" onClick={() => executar("esborrany")} carregant={accio === "esborrany"} disabled={!!accio}>
          Genera l’esborrany amb IA
        </Boto>
        <Boto onClick={() => executar("desar")} carregant={accio === "desar"} disabled={!!accio}>
          Desar esborrany
        </Boto>
        <Boto variant="principal" onClick={() => executar("validar")} carregant={accio === "validar"} disabled={!!accio || !completades.length}>
          Validar registre
        </Boto>
        <span className="text-sm text-tinta-2">
          {completades.length ? `${completades.length} activitats marcades com a completades.` : "Marca les activitats completades per poder validar."}
        </span>
        <Link href={`/participants/${pid}`} className="ml-auto text-sm font-semibold text-ruta hover:underline">
          Tornar al participant
        </Link>
      </div>
    </div>
  );
}

function RevisioAeItem({ ae, editable, valor, canviar }: { ae: RegistreClinic; editable: boolean; valor: { estat?: string; comentari?: string }; canviar: (v: { estat?: "actiu" | "resolt"; comentari?: string }) => void }) {
  return (
    <li className="rounded-[var(--radius-control)] border border-linia p-3 text-sm">
      <p className="font-semibold">
        <Codi>{ae.record_id}</Codi> {ae.valor}
        <span className="ml-2 font-normal text-tinta-3">des de la visita {ae.visit_id}</span>
      </p>
      {editable ? (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-4" role="radiogroup" aria-label={`Estat de ${ae.record_id}`}>
            {(["actiu", "resolt"] as const).map((e) => (
              <label key={e} className="flex items-center gap-2">
                <input type="radio" name={`ae-${ae.record_id}`} className="h-4 w-4 accent-[var(--color-ruta)]" checked={valor.estat === e} onChange={() => canviar({ estat: e })} />
                {e === "actiu" ? "Continua actiu" : "Resolt"}
              </label>
            ))}
          </div>
          <input aria-label={`Comentari sobre ${ae.record_id}`} className={controlCls} placeholder="Comentari (opcional)" value={valor.comentari ?? ""} onChange={(e) => canviar({ comentari: e.target.value })} />
        </div>
      ) : (
        <p className="mt-1 text-xs text-pendent">Pendent de revisió per Neurologia.</p>
      )}
    </li>
  );
}

function SeccioBloc({ s, valors, setValor, totes, completada, canviarCompletada }: { s: SeccioVisita; valors: Valors; setValor: (id: string, v: unknown) => void; totes: SeccioVisita[]; completada: boolean; canviarCompletada: (c: boolean) => void }) {
  const e = ESTAT_PROC[s.estat];
  const camps = s.camps.filter((c) => c.tipus !== "revisio_ae" && c.tipus !== "revisio_conmed" && (!c.condicio || valors[c.condicio] === true));
  const color = SERVEI_COLOR[SERVEI_PER_ROL[s.rol]] ?? "var(--color-tinta-3)";
  return (
    <section className="break-inside-avoid rounded-[var(--radius-panel)] border border-linia bg-superficie" style={{ borderLeft: `4px solid ${color}` }}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-linia px-5 py-3">
        <h2 className="text-base font-semibold">{s.nom}</h2>
        <Codi>{s.activity_id}</Codi>
        <span className="text-sm text-tinta-2">
          {s.rol_nom}, {minuts(s.durada_min)}
        </span>
        <Estat to={e.to}>{e.text}</Estat>
        {s.condicional && <span className="rounded border border-linia-forta px-1.5 text-xs text-tinta-2">opcional activat</span>}
        {s.booking && (
          <span className="tabular ml-auto text-sm text-tinta-2">
            {dataAmbDia(s.booking.inici.slice(0, 10))}, {hora(s.booking.inici)}–{hora(s.booking.fi)}, {s.booking.recursos.join(" + ")}
          </span>
        )}
      </header>
      <div className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        {camps.map((c) => (
          <div key={c.id} className={c.tipus === "text_llarg" || c.tipus === "llista_ae" || c.tipus === "revisio_resultats" || c.tipus === "opcions" ? "sm:col-span-2" : undefined}>
            <CampVisita camp={c} valors={valors} setValor={setValor} resultats={totes} />
          </div>
        ))}
        {s.camps.some((c) => c.tipus === "revisio_ae") && <p className="text-sm text-tinta-2 sm:col-span-2">La revisió d&apos;esdeveniments adversos i de medicació es fa al bloc d&apos;informació prèvia.</p>}
      </div>
      <footer className="border-t border-linia bg-paper/60 px-5 py-2.5">
        <label className="flex items-center gap-2.5 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-valid)]" checked={completada} onChange={(e) => canviarCompletada(e.target.checked)} />
          Activitat completada
        </label>
      </footer>
    </section>
  );
}
