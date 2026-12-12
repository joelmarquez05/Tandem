"use client";

import {
  CalendarOff,
  CalendarRange,
  CalendarX,
  FileClock,
  MessageSquareText,
  TriangleAlert,
  UserRoundX,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { FotoParticipant } from "@/components/imatges";
import { cx } from "@/components/ui";
import { TONS } from "@/lib/imatges";

/** Tons de Tàndem per distingir d'una ullada el tipus de cosa: proposta, imprevist o petició. */
export type ToFitxa = "blau" | "lila" | "turquesa" | "suau";

// Els gradients són els de lib/imatges; les classes globals .toneN canvien de mida al mòbil.
const ESTIL: Record<ToFitxa, React.CSSProperties> = {
  blau: { background: TONS.blau.fons, color: TONS.blau.text },
  lila: { background: TONS.lila.fons, color: TONS.lila.text },
  turquesa: { background: TONS.turquesa.fons, color: TONS.turquesa.text },
  suau: { background: "var(--color-paper-2)", color: "var(--color-tinta-2)" },
};

/** Quadre amb gradient i icona: la marca visual de cada tipus d'element. */
export function Fitxa({ icona: Icona, to, mida = "md", className }: { icona: LucideIcon; to: ToFitxa; mida?: "sm" | "md" | "lg"; className?: string }) {
  const m = mida === "sm" ? "h-8 w-8 rounded-[9px]" : mida === "lg" ? "h-14 w-14 rounded-[16px]" : "h-11 w-11 rounded-[12px]";
  const s = mida === "sm" ? 16 : mida === "lg" ? 26 : 21;
  return (
    <span aria-hidden="true" className={cx("relative isolate grid shrink-0 place-items-center overflow-hidden", m, className)} style={ESTIL[to]}>
      {to !== "suau" && <Ones className="absolute inset-0 -z-10 h-full w-full text-white opacity-70" />}
      <Icona size={s} strokeWidth={1.9} />
    </span>
  );
}

/** Ones de fons, el mateix motiu que les targetes del tauler. */
export function Ones({ className, n = 9 }: { className?: string; n?: number }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className={className}>
      {Array.from({ length: n }, (_, i) => (
        <path
          key={i}
          d={`M-5 ${58 + i * 1.6} C25 ${8 + i * 4} 45 ${112 - i * 4} 70 ${50 - i} S95 ${70 - i * 2} 108 ${36 + i * 2}`}
          stroke="currentColor"
          strokeWidth=".8"
          fill="none"
          opacity={0.25 + i / 30}
        />
      ))}
    </svg>
  );
}

/** Icona de cada tipus d'incidència. */
export const ICONA_INCIDENCIA: Record<string, LucideIcon> = {
  BLOCK_RESOURCE: Wrench,
  BLOCK_GROUP: CalendarOff,
  CANCEL_APPOINTMENT: CalendarX,
  RESULT_DELAY: FileClock,
  LIMIT_AVAILABILITY: CalendarRange,
  RESOURCE_ABSENCE: UserRoundX,
  PARTICIPANT_REQUEST: MessageSquareText,
};

export const iconaIncidencia = (tipus: string): LucideIcon => ICONA_INCIDENCIA[tipus] ?? TriangleAlert;

/** Fila de fotos superposades. Amb pocs participants, la cara diu més que el codi. */
export function Cares({ ids, max = 5, className }: { ids: string[]; max?: number; className?: string }) {
  if (!ids.length) return null;
  const visibles = ids.slice(0, max);
  return (
    <span className={cx("flex items-center", className)}>
      <span className="flex -space-x-2">
        {visibles.map((id) => (
          <FotoParticipant key={id} id={id} mida="sm" className="ring-2 ring-superficie" />
        ))}
      </span>
      {ids.length > max && <span className="tabular ml-2 text-sm text-tinta-2">i {ids.length - max} més</span>}
    </span>
  );
}

/** Capçalera de cada bloc de la pàgina: títol gran, comptador i una frase curta. */
export function TitolBloc({ titol, compte, children, accio, id }: { titol: string; compte?: number; children?: React.ReactNode; accio?: React.ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          {titol}
          {compte != null && compte > 0 && (
            <span className="tabular grid h-6 min-w-6 place-items-center rounded-full bg-tinta px-1.5 text-xs font-bold text-white">{compte}</span>
          )}
        </h2>
        {children && <p className="mt-0.5 max-w-prose text-sm text-tinta-2">{children}</p>}
      </div>
      {accio && <div className="flex flex-wrap items-center gap-2">{accio}</div>}
    </div>
  );
}
