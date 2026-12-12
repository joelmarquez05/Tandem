"use client";

import { CircleCheck, Scale } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FotoParticipant } from "@/components/imatges";
import { avisar, Boto, BotoEnllac, ErrorCaixa, Estat } from "@/components/ui";
import { Progres } from "@/features/planificacio/comu";
import { Cares, Fitxa, iconaIncidencia, Ones, TitolBloc, type ToFitxa } from "@/features/planificacio/visual";
import { apiSend, refrescarTot } from "@/lib/api";
import { ESTAT_INCIDENCIA, ESTAT_PROPOSTA } from "@/lib/etiquetes";
import { dataCurta, dataHora, hora, plural } from "@/lib/format";
import type { Incidencia, Proposta, Sollicitud } from "@/types/api";

const OBERTA = ["oberta", "pendent_validacio", "escalada"];

const PETICIO: Record<Sollicitud["tipus"], string> = {
  canvi: "Vol canviar la cita",
  no_puc_venir: "No pot venir",
  consulta: "Té una consulta",
};

type Element =
  | { tipus: "proposta"; at: string; p: Proposta }
  | { tipus: "incidencia"; at: string; i: Incidencia; p?: Proposta }
  | { tipus: "sollicitud"; at: string; s: Sollicitud };

/** Ordre: el que es pot validar ja, després el que cal moure, i finalment les peticions noves. */
function prioritat(e: Element): number {
  if (e.tipus === "proposta") return e.p.estat === "pendent_validacio" ? 0 : 2;
  if (e.tipus === "incidencia") return e.p?.estat === "pendent_validacio" ? 0 : e.i.estat === "escalada" || e.p?.estat === "inviable" ? 1 : 2;
  return 3;
}

export function pendentsDeDecidir(incidencies: Incidencia[], propostes: Proposta[], sollicituds: Sollicitud[]): Element[] {
  const perId = new Map(propostes.map((p) => [p.id, p]));
  const items: Element[] = [];
  for (const i of incidencies) if (OBERTA.includes(i.estat)) items.push({ tipus: "incidencia", at: i.creat_at, i, p: i.proposal_id ? perId.get(i.proposal_id) : undefined });
  // Les propostes d'una incidència ja surten a la targeta de la incidència
  for (const p of propostes) if (!p.incident_id && (p.estat === "pendent_validacio" || p.estat === "calculant")) items.push({ tipus: "proposta", at: p.creat_at, p });
  for (const s of sollicituds) if (s.estat === "pendent") items.push({ tipus: "sollicitud", at: s.creat_at, s });
  return items.sort((a, b) => prioritat(a) - prioritat(b) || b.at.localeCompare(a.at));
}

export function CalDecidir({ items }: { items: Element[] }) {
  return (
    <section aria-labelledby="cal-decidir">
      <TitolBloc id="cal-decidir" titol="Cal decidir" compte={items.length}>
        {items.length ? "Cada targeta espera una decisió teva. L'agenda no canvia fins que valides una alternativa." : undefined}
      </TitolBloc>
      {items.length === 0 ? (
        <Tranquil />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {items.map((e) => (
            <li key={e.tipus + (e.tipus === "proposta" ? e.p.id : e.tipus === "incidencia" ? e.i.id : e.s.id)} className="flex">
              {e.tipus === "proposta" ? <TargetaProposta p={e.p} /> : e.tipus === "incidencia" ? <TargetaIncidencia i={e.i} p={e.p} /> : <TargetaSollicitud s={e.s} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tranquil() {
  return (
    <div className="relative isolate flex items-center gap-4 overflow-hidden rounded-[15px] border border-linia bg-superficie px-5 py-6">
      <Ones className="absolute -right-6 top-0 -z-10 h-full w-1/2 text-turquesa/40" n={14} />
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-valid-clar text-valid">
        <CircleCheck size={26} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div>
        <p className="text-lg font-bold tracking-tight">No hi ha res pendent de decidir</p>
        <p className="text-sm text-tinta-2">Quan arribi un imprevist, una petició d&apos;un participant o una proposta per validar, apareixerà aquí.</p>
      </div>
    </div>
  );
}

/* --- Targeta base --------------------------------------------------------------------------- */
function Targeta({
  to,
  icona,
  tipus,
  titol,
  href,
  estat,
  children,
  peu,
  accio,
}: {
  to: ToFitxa;
  icona: Parameters<typeof Fitxa>[0]["icona"];
  tipus: string;
  titol: string;
  href?: string;
  estat?: React.ReactNode;
  children?: React.ReactNode;
  peu?: React.ReactNode;
  accio: React.ReactNode;
}) {
  return (
    <article className="flex w-full flex-col rounded-[15px] border border-linia bg-superficie transition-shadow hover:shadow-[0_6px_24px_rgba(7,7,26,0.07)]">
      <div className="flex items-start gap-3 px-4 pt-4">
        <Fitxa icona={icona} to={to} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-tinta-2">{tipus}</p>
          <h3 className="font-bold leading-snug tracking-tight">
            {href ? (
              <Link href={href} className="hover:text-ruta hover:underline">
                {titol}
              </Link>
            ) : (
              titol
            )}
          </h3>
        </div>
        {estat}
      </div>
      {children && <div className="space-y-2 px-4 pt-3 text-sm">{children}</div>}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 px-4 pb-4 pt-4">
        <span className="tabular text-xs text-tinta-3">{peu}</span>
        {accio}
      </footer>
    </article>
  );
}

/* --- Proposta de planificació --------------------------------------------------------------- */
function TargetaProposta({ p }: { p: Proposta }) {
  const e = ESTAT_PROPOSTA[p.estat];
  const rec = p.alternatives.find((a) => a.id === p.recomanada);
  return (
    <Targeta
      to="blau"
      icona={Scale}
      tipus="Agendes per validar"
      titol={p.titol}
      href={`/propostes/${p.id}`}
      estat={<Estat to={e.to}>{e.text}</Estat>}
      peu={`Calculada el ${dataHora(p.creat_at)}`}
      accio={
        <BotoEnllac href={`/propostes/${p.id}`} variant="principal" mida="sm">
          {p.estat === "calculant" ? "Veure el càlcul" : "Comparar i validar"}
        </BotoEnllac>
      }
    >
      <Cares ids={p.participants} />
      {p.estat === "calculant" ? (
        <Progres fet={p.progres.fet} total={p.progres.total} />
      ) : (
        <p className="text-tinta-2">
          {plural(p.alternatives.length, "alternativa", "alternatives")}
          {rec && (
            <>
              . Recomanada: <span className="font-semibold text-tinta">{rec.nom}</span>
            </>
          )}
          .
        </p>
      )}
    </Targeta>
  );
}

/* --- Imprevist obert ------------------------------------------------------------------------- */
function TargetaIncidencia({ i, p }: { i: Incidencia; p?: Proposta }) {
  const router = useRouter();
  const [fent, setFent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const n = i.impacte?.cites_afectades?.length ?? 0;
  const participants = i.impacte?.participants ?? [];
  const pendent = p?.estat === "pendent_validacio";
  const calculant = p?.estat === "calculant";
  // Sense agenda vàlida: no hi ha res a validar, cal veure per què i, si cal, escalar
  const sensePla = p?.estat === "inviable" && i.estat !== "escalada";
  const e = pendent || sensePla ? ESTAT_PROPOSTA[p!.estat] : ESTAT_INCIDENCIA[i.estat];

  async function calcular() {
    setFent(true);
    setError(null);
    try {
      const nova = await apiSend<Proposta>("POST", `/api/incidencies/${i.id}/simular`, {});
      refrescarTot();
      router.push(`/propostes/${nova.id}`);
    } catch (err) {
      setError(err);
      setFent(false);
    }
  }

  return (
    <Targeta
      to={i.tipus === "PARTICIPANT_REQUEST" ? "turquesa" : "lila"}
      icona={iconaIncidencia(i.tipus)}
      tipus={i.tipus === "PARTICIPANT_REQUEST" ? "Petició d'un participant" : "Imprevist"}
      titol={i.titol}
      href={`/incidencies/${i.id}`}
      estat={<Estat to={e.to}>{e.text}</Estat>}
      peu={`Registrat el ${dataHora(i.creat_at)}`}
      accio={
        pendent || calculant || sensePla ? (
          <BotoEnllac href={`/propostes/${p!.id}`} variant="principal" mida="sm">
            {calculant ? "Veure el càlcul" : sensePla ? "Veure per què" : "Comparar i validar"}
          </BotoEnllac>
        ) : n === 0 ? (
          <BotoEnllac href={`/incidencies/${i.id}`} mida="sm">
            Revisar
          </BotoEnllac>
        ) : (
          <Boto variant="principal" mida="sm" carregant={fent} onClick={calcular}>
            Calcular alternatives
          </Boto>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Cares ids={participants} />
        <span className={n ? "font-semibold text-tinta" : "text-tinta-2"}>
          {participants.length > 0 && participants.length <= 3 && `${participants.join(", ")}: `}
          {n ? plural(n, "cita afectada", "cites afectades") : "Cap cita afectada"}
        </span>
      </div>
      {calculant && <Progres fet={p!.progres.fet} total={p!.progres.total} />}
      <ErrorCaixa error={error} />
    </Targeta>
  );
}

/* --- Petició del participant ----------------------------------------------------------------- */
function TargetaSollicitud({ s }: { s: Sollicitud }) {
  const router = useRouter();
  const [fent, setFent] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function gestionar() {
    setFent(true);
    setError(null);
    try {
      const inc = await apiSend<Incidencia>("POST", `/api/sollicituds/${s.id}/gestionar`, { abast: "dia" });
      refrescarTot();
      avisar(`Petició de ${s.participant_id} convertida en la incidència ${inc.id}`);
      router.push(`/incidencies/${inc.id}`);
    } catch (err) {
      setError(err);
      setFent(false);
    }
  }

  return (
    <Targeta
      to="turquesa"
      icona={iconaIncidencia("PARTICIPANT_REQUEST")}
      tipus="Petició d'un participant"
      titol={`${s.participant_id}: ${PETICIO[s.tipus].toLowerCase()}`}
      estat={<Estat to="pendent">Nova</Estat>}
      peu={`Rebuda el ${dataHora(s.creat_at)}`}
      accio={
        <Boto variant="principal" mida="sm" carregant={fent} onClick={gestionar}>
          Buscar alternatives
        </Boto>
      }
    >
      <div className="flex items-center gap-3">
        <FotoParticipant id={s.participant_id} mida="md" />
        <div className="min-w-0">
          {s.cita ? (
            <p>
              <span className="font-semibold">{s.cita.activitat_nom ?? s.cita.activity_id}</span>
              <span className="tabular block text-tinta-2">
                {dataCurta(s.cita.inici)} a les {hora(s.cita.inici)}
              </span>
            </p>
          ) : (
            <p className="text-tinta-2">Sense cita concreta</p>
          )}
        </div>
      </div>
      {s.motiu && <p className="line-clamp-2 rounded-[10px] bg-paper-2 px-3 py-2 text-tinta-2">«{s.motiu}»</p>}
      {s.preferencia && <p className="text-tinta-2">Prefereix: {s.preferencia}</p>}
      <ErrorCaixa error={error} />
    </Targeta>
  );
}
