"use client";

import { useSyncExternalStore } from "react";
import { estudiActual, useApi } from "@/lib/api";
import { toAssaig, type ToAssaig } from "@/lib/imatges";

/** Assaig del catàleg, tal com el retorna /api/cataleg. */
export interface Assaig {
  id: string;
  nom: string;
  origen: string;
  to: string | null;
  versio: string;
  descripcio?: string | null;
  fase?: string | null;
  imatge?: string | null;
  /** Codis dels participants de l'assaig. */
  participants: string[];
  /** Propostes, incidències i sol·licituds que esperen una decisió. */
  pendents: number;
}

const CLAU = "tandem.estudi";
const EVENT = "tandem:study";

function subscriure(canvi: () => void) {
  window.addEventListener(EVENT, canvi);
  return () => window.removeEventListener(EVENT, canvi);
}

/** Identificador de l'assaig triat en aquesta pestanya, o "" si encara no se n'ha triat cap. */
export function useEstudiTriat(): string {
  return useSyncExternalStore(subscriure, estudiActual, () => "");
}

/** Desa l'assaig triat i avisa la interfície perquè es torni a carregar amb les seves dades. */
export function triarAssaig(id: string) {
  sessionStorage.setItem(CLAU, id);
  window.dispatchEvent(new Event(EVENT));
}

/** Oblida l'assaig triat (en tancar la sessió). */
export function oblidarAssaig() {
  sessionStorage.removeItem(CLAU);
  window.dispatchEvent(new Event(EVENT));
}

/** Catàleg d'assaigs amb el to de cada un. Els participants no hi tenen accés. */
export function useAssaigs(actiu = true) {
  const { data, error, isLoading, mutate } = useApi<Assaig[]>(actiu ? "/api/cataleg" : null);
  const assaigs = data?.map((a, i) => ({ ...a, tone: toAssaig(a.to ?? undefined, i) as ToAssaig }));
  return { assaigs, error, isLoading, mutate };
}

/** L'assaig actiu, amb el seu to. */
export function useAssaigActual(actiu = true) {
  const { assaigs } = useAssaigs(actiu);
  const id = useEstudiTriat();
  return assaigs?.find((a) => a.id === id) ?? assaigs?.[0];
}
