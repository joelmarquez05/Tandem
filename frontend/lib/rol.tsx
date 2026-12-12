"use client";

import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { sessioActual, subscriureSessio, type Sessio, type Usuari } from "@/lib/sessio";
import type { Rol } from "@/types/api";

/** Qui fa servir l'aplicació, segons la sessió iniciada. */
export interface Identitat {
  id: string;
  rol: Rol;
  nom: string;
  descripcio: string;
  seccio?: string;
  participant_id?: string;
  professional_rol?: "neurologia" | "infermeria" | "neuropsicologia" | "imatge";
}

/** pendent: encara no s'ha llegit la sessió del navegador (primer pintat). */
export type EstatAcces = "pendent" | "anonim" | "autenticat";

interface RolCtx {
  estat: EstatAcces;
  identitat: Identitat | null;
}

const Ctx = createContext<RolCtx | null>(null);

function aIdentitat(u: Usuari): Identitat {
  return {
    id: u.usuari,
    rol: u.rol,
    nom: u.nom,
    descripcio: u.descripcio,
    seccio: u.seccio,
    participant_id: u.participant_id,
    professional_rol: u.professional_rol,
  };
}

const PENDENT = "pendent" as const;
const llegir = (): Sessio | null | typeof PENDENT => sessioActual();
const alServidor = (): Sessio | null | typeof PENDENT => PENDENT;

export function RolProvider({ children }: { children: React.ReactNode }) {
  // Al servidor no hi ha sessió: el primer pintat del client queda «pendent» fins que es llegeix.
  const sessio = useSyncExternalStore(subscriureSessio, llegir, alServidor);
  const value = useMemo<RolCtx>(() => {
    if (sessio === PENDENT) return { estat: "pendent", identitat: null };
    if (!sessio) return { estat: "anonim", identitat: null };
    return { estat: "autenticat", identitat: aIdentitat(sessio.usuari) };
  }, [sessio]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Estat de l'accés, per a l'estructura de l'aplicació. */
export function useAcces(): RolCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAcces fora de RolProvider");
  return ctx;
}

/** Identitat de la sessió. Només es fa servir dins de pantalles que requereixen sessió. */
export function useIdentitat(): { identitat: Identitat } {
  const { identitat } = useAcces();
  if (!identitat) throw new Error("useIdentitat sense sessió iniciada");
  return { identitat };
}

/** Identitat de la sessió fora de React (per al client de l'API). */
export function identitatActual(): Identitat | null {
  const s = sessioActual();
  return s ? aIdentitat(s.usuari) : null;
}
