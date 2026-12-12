/**
 * Imatges de l'aplicació.
 *
 * Mentre no n'hi hagi, cada assaig i cada participant es mostren amb un espai reservat.
 * Per afegir-ne una, desa el fitxer a `frontend/public/` i escriu-ne la ruta aquí:
 *
 *   IMATGES_ASSAIG["NEURO-RUTA-02"] = "/assaigs/neuro-ruta-02.jpg";
 *   FOTOS_PARTICIPANT["P001"] = "/participants/p001.jpg";
 */

/** Imatge de portada de cada assaig, pel seu identificador. */
export const IMATGES_ASSAIG: Record<string, string> = {};

/** Foto de cada participant, pel seu codi. Han de ser fotos autoritzades o fictícies. */
export const FOTOS_PARTICIPANT: Record<string, string> = {};

/** Tons de Tàndem. Cada assaig en fa servir un per distingir-se a tota la interfície. */
export type ToAssaig = "blau" | "turquesa" | "lila";

export const TONS: Record<ToAssaig, { fons: string; solid: string; clar: string; text: string }> = {
  blau: {
    fons: "radial-gradient(ellipse at 55% 40%, #4588dd, transparent 61%), linear-gradient(130deg, #4b5ce0, #303db1)",
    solid: "#4b5ce0",
    clar: "#ebeefe",
    text: "#ffffff",
  },
  turquesa: {
    fons: "radial-gradient(ellipse at 63% 55%, #7fe7ae, transparent 65%), linear-gradient(125deg, #4fb5c3, #66d7bf)",
    solid: "#2f8f9c",
    clar: "#e3f5f6",
    text: "#07071a",
  },
  lila: {
    fons: "radial-gradient(ellipse at 68% 51%, #e8a4ec, transparent 58%), linear-gradient(135deg, #d09ce2, #bc70d3)",
    solid: "#9a4fb3",
    clar: "#f6eafa",
    text: "#07071a",
  },
};

const ORDRE: ToAssaig[] = ["blau", "turquesa", "lila"];

/** To d'un assaig: el que indica el catàleg o, si no n'hi ha, un de fix segons la posició. */
export function toAssaig(to: string | undefined, index = 0): ToAssaig {
  return to && to in TONS ? (to as ToAssaig) : ORDRE[index % ORDRE.length];
}
