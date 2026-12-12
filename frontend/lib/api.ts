"use client";

import useSWR, { mutate as globalMutate, type SWRConfiguration } from "swr";
import { identitatActual } from "@/lib/rol";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function headers(): Record<string, string> {
  const i = identitatActual();
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Rol": i.rol,
    "X-Actor": encodeURIComponent(i.nom),
  };
  if (i.seccio) h["X-Seccio"] = encodeURIComponent(i.seccio);
  if (i.participant_id) h["X-Participant"] = i.participant_id;
  return h;
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail)) msg = "Hi ha camps amb valors no vàlids.";
    } catch {
      /* resposta sense JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export async function apiGet<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: headers(), cache: "no-store" });
  } catch {
    throw new ApiError(0, "No es pot connectar amb el servidor de TrialFlow. Comprova que el backend està en marxa al port 8000.");
  }
  return handle<T>(res);
}

export async function apiSend<T>(method: "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers: headers(), body: JSON.stringify(body ?? {}) });
  } catch {
    throw new ApiError(0, "No es pot connectar amb el servidor de TrialFlow.");
  }
  return handle<T>(res);
}

/** Lectura amb SWR. La clau inclou el rol perquè la resposta depèn de qui la demana. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  const i = identitatActual();
  return useSWR<T>(path ? [path, i.id] : null, ([p]: [string]) => apiGet<T>(p), { revalidateOnFocus: true, keepPreviousData: true, ...config });
}

/** Revalida totes les lectures després d'un canvi: l'estat és molt interconnectat. */
export function refrescarTot() {
  return globalMutate(() => true, undefined, { revalidate: true });
}
