"use client";

import type { Rol } from "@/types/api";

/** Compte que retorna el servidor en iniciar la sessió. */
export interface Usuari {
  usuari: string;
  nom: string;
  rol: Rol;
  descripcio: string;
  seccio?: string;
  participant_id?: string;
  professional_rol?: "neurologia" | "infermeria" | "neuropsicologia" | "imatge";
  estudi?: string;
}

export interface Sessio {
  token: string;
  /** Moment de caducitat, en mil·lisegons */
  expira: number;
  usuari: Usuari;
}

/** Motiu pel qual s'ha tancat la sessió, per explicar-ho a la pantalla d'accés. */
export type MotiuSortida = "caducada" | "tancada";

const KEY = "tandem.sessio";
const MOTIU = "tandem.sortida";
const oients = new Set<() => void>();

let cacheRaw: string | null = null;
let cache: Sessio | null = null;

function avisar() {
  oients.forEach((f) => f());
}

export function subscriureSessio(cb: () => void) {
  oients.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    oients.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/** Sessió desada al navegador, si encara és vigent. */
export function sessioActual(): Sessio | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      cache = raw ? (JSON.parse(raw) as Sessio) : null;
    } catch {
      cache = null;
    }
  }
  if (cache && cache.expira <= Date.now()) return null;
  return cache;
}

export function desarSessio(s: Sessio) {
  window.localStorage.setItem(KEY, JSON.stringify(s));
  window.sessionStorage.removeItem(MOTIU);
  // El participant sempre treballa dins el seu estudi
  if (s.usuari.estudi) window.sessionStorage.setItem("tandem.estudi", s.usuari.estudi);
  avisar();
}

export function esborrarSessio(motiu: MotiuSortida) {
  if (!window.localStorage.getItem(KEY)) return;
  window.localStorage.removeItem(KEY);
  window.sessionStorage.setItem(MOTIU, motiu);
  // Qui tanca la sessió torna a triar l'assaig en entrar; si caduca, es manté on era.
  if (motiu === "tancada") window.sessionStorage.removeItem("tandem.estudi");
  avisar();
}

export function motiuSortida(): MotiuSortida | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(MOTIU) as MotiuSortida | null;
}

/** Inicials per a l'avatar: «Coordinació d'assaigs» → CA; un participant, pel seu codi (P001 → P1). */
export function inicials(nom: string, participantId?: string): string {
  if (participantId) return participantId.replace(/^([A-Za-z]+)0*/, "$1");
  const paraules = nom
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter((p) => p.length > 2);
  return ((paraules[0]?.[0] ?? "") + (paraules.at(-1)?.[0] ?? "")).toUpperCase();
}
