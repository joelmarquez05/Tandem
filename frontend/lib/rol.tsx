"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { Rol } from "@/types/api";

/** Identitat simulada per a la demostració. En un desplegament real vindria de l'autenticació. */
export interface Identitat {
  id: string;
  rol: Rol;
  nom: string;
  descripcio: string;
  seccio?: string;
  participant_id?: string;
  professional_rol?: "neurologia" | "infermeria" | "neuropsicologia" | "imatge";
}

export const IDENTITATS: Identitat[] = [
  { id: "coord", rol: "coordinacio", nom: "Coordinació d'assaigs", descripcio: "Visió global, validació de propostes i incidències" },
  { id: "nps", rol: "seccio", nom: "Responsable de Neuropsicologia", descripcio: "Disponibilitat dels recursos de la secció", seccio: "Neuropsicologia" },
  { id: "img", rol: "seccio", nom: "Responsable d'Imatge", descripcio: "Disponibilitat de RM i PET", seccio: "Imatge" },
  { id: "neu", rol: "professional", nom: "Neuròleg/a de l'estudi", descripcio: "Agenda pròpia i registre de visites", seccio: "Neurologia", professional_rol: "neurologia" },
  { id: "inf", rol: "professional", nom: "Infermeria de l'estudi", descripcio: "Agenda pròpia i registre de visites", seccio: "Infermeria", professional_rol: "infermeria" },
  { id: "p001", rol: "participant", nom: "Participant P001", descripcio: "Portal del participant i la família", participant_id: "P001" },
];

interface RolCtx {
  identitat: Identitat;
  canviar: (id: string) => void;
}

const Ctx = createContext<RolCtx | null>(null);
const KEY = "trialflow.identitat";

const oients = new Set<() => void>();
function subscriure(cb: () => void) {
  oients.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    oients.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function llegir(): string {
  const saved = window.localStorage.getItem(KEY);
  return saved && IDENTITATS.some((i) => i.id === saved) ? saved : "coord";
}

export function RolProvider({ children }: { children: React.ReactNode }) {
  // La identitat triada es guarda al navegador; al servidor sempre comencem com a coordinació.
  const id = useSyncExternalStore(subscriure, llegir, () => "coord");
  const canviar = useCallback((nou: string) => {
    window.localStorage.setItem(KEY, nou);
    oients.forEach((f) => f());
  }, []);
  const identitat = IDENTITATS.find((i) => i.id === id) ?? IDENTITATS[0];
  const value = useMemo(() => ({ identitat, canviar }), [identitat, canviar]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useIdentitat(): RolCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useIdentitat fora de RolProvider");
  return ctx;
}

let actual: Identitat = IDENTITATS[0];
export function setIdentitatActual(i: Identitat) {
  actual = i;
}
export function identitatActual(): Identitat {
  return actual;
}
