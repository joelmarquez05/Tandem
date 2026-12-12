"use client";

import { ImageIcon, UserRound } from "lucide-react";
import { FOTOS_PARTICIPANT, IMATGES_ASSAIG, TONS, type ToAssaig } from "@/lib/imatges";
import { cx } from "./ui";

/**
 * Portada d'un assaig. Si no té imatge, mostra un espai reservat amb el to de l'assaig.
 * Omple el contenidor: dona-li mida des de fora.
 */
export function ImatgeAssaig({
  id,
  nom,
  to,
  imatge,
  className,
  rotul = false,
}: {
  id: string;
  nom: string;
  to: ToAssaig;
  imatge?: string | null;
  className?: string;
  /** Mostra el text «Imatge de l'assaig» a l'espai reservat (pantalles grans). */
  rotul?: boolean;
}) {
  const src = imatge || IMATGES_ASSAIG[id];
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={`Imatge il·lustrativa de ${nom}`} className={cx("h-full w-full object-cover", className)} />;
  }
  const t = TONS[to];
  return (
    <div
      role="img"
      aria-label={`${nom}: encara no té imatge`}
      className={cx("relative isolate h-full w-full overflow-hidden", className)}
      style={{ background: t.fons, color: t.text }}
    >
      <svg viewBox="0 0 300 160" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 -z-10 h-full w-full text-white">
        {Array.from({ length: 14 }, (_, n) => (
          <path
            key={n}
            d={`M-10 ${92 + n * 1.4} C70 ${-40 + n * 6} 120 ${210 - n * 5} 190 ${78 - n * 1.5} S270 ${120 - n * 2} 320 ${50 + n * 2}`}
            stroke="currentColor"
            strokeWidth=".9"
            fill="none"
            opacity={0.18 + n / 60}
          />
        ))}
      </svg>
      {rotul ? (
        <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-xs font-bold text-tinta">
          <ImageIcon size={14} aria-hidden="true" />
          Imatge de l&apos;assaig
        </span>
      ) : (
        <ImageIcon size={18} aria-hidden="true" className="absolute bottom-2 right-2 opacity-70" />
      )}
    </div>
  );
}

const MIDES = {
  xs: "h-6 w-6 rounded-full",
  sm: "h-9 w-9 rounded-[10px]",
  md: "h-14 w-14 rounded-[14px]",
  lg: "h-24 w-24 rounded-[20px]",
  xl: "h-36 w-36 rounded-[26px]",
} as const;

const ICONA = { xs: 14, sm: 18, md: 26, lg: 44, xl: 64 } as const;

// Fons suaus per distingir els participants mentre no tenen foto
const FONS_PERSONA = ["#dfe4fb", "#d9f0ee", "#efe0f5", "#e8e4dc", "#dcebf7", "#f3e3dc"];

/**
 * Foto d'un participant. Si no en té, mostra una silueta sobre un fons suau i el codi,
 * de manera que es reconegui com un espai reservat.
 */
export function FotoParticipant({ id, mida = "md", className }: { id: string; mida?: keyof typeof MIDES; className?: string }) {
  const src = FOTOS_PARTICIPANT[id];
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={`Retrat fictici de ${id}`} className={cx("shrink-0 object-cover", MIDES[mida], className)} />;
  }
  const n = Number(id.replace(/\D/g, "")) || 0;
  return (
    <span
      role="img"
      aria-label={`${id}: sense foto`}
      className={cx("relative flex shrink-0 items-end justify-center overflow-hidden", MIDES[mida], className)}
      style={{ background: FONS_PERSONA[n % FONS_PERSONA.length] }}
    >
      <UserRound size={ICONA[mida]} strokeWidth={1.4} aria-hidden="true" className="translate-y-[12%] text-tinta/35" />
    </span>
  );
}
