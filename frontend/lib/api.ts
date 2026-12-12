"use client";

import useSWR, { mutate as globalMutate, type SWRConfiguration } from "swr";
import { esborrarSessio, sessioActual } from "@/lib/sessio";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export function estudiActual() {
  return typeof window === "undefined"
    ? ""
    : sessionStorage.getItem("tandem.estudi") || "";
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Capçaleres de cada petició: la sessió identifica qui la fa; l'estudi, on treballa. */
export function headers(study = estudiActual()): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const sessio = sessioActual();
  if (sessio) h.Authorization = `Bearer ${sessio.token}`;
  if (study) h["X-Estudi"] = study;
  return h;
}

async function handle<T>(res: Response): Promise<T> {
  // La sessió ha caducat o s'ha tancat en un altre lloc: es torna a la pantalla d'accés.
  if (res.status === 401) esborrarSessio("caducada");
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail))
        msg = "Hi ha camps amb valors no vàlids.";
    } catch {
      /* resposta sense JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export async function apiGet<T>(
  path: string,
  requestHeaders = headers(),
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: requestHeaders,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "No es pot connectar amb el servidor de Tàndem. Comprova que el backend està en marxa al port 8000.",
    );
  }
  return handle<T>(res);
}

export async function apiSend<T>(
  method: "POST" | "PATCH",
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: headers(),
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, "No es pot connectar amb el servidor de Tàndem.");
  }
  return handle<T>(res);
}

/** Lectura amb SWR. La clau inclou el rol perquè la resposta depèn de qui la demana. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  const usuari = sessioActual()?.usuari.usuari;
  const study = estudiActual();
  return useSWR<T>(
    path && usuari ? [path, usuari, study] : null,
    ([p]: [string]) => apiGet<T>(p, headers(study)),
    { revalidateOnFocus: true, keepPreviousData: false, ...config },
  );
}

/** Revalida totes les lectures després d'un canvi: l'estat és molt interconnectat. */
export function refrescarTot() {
  return globalMutate(() => true, undefined, { revalidate: true });
}

/** Buida la memòria de lectures, per exemple en tancar la sessió. */
export function buidarMemoria() {
  return globalMutate(() => true, undefined, { revalidate: false });
}
