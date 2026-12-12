/** Portades il·lustratives dels assaigs de la demo, pel seu identificador. */
export const IMATGES_ASSAIG: Record<string, string> = {
  "NEURO-RUTA-02": "/assaigs/neuro-ruta-02.jpg",
  "MEMORIA-01": "/assaigs/memoria-01.jpg",
  "HORITZO-03": "/assaigs/horitzo-03.jpg",
};

/** Retrats dels participants de la demo, pel seu codi. */
export const FOTOS_PARTICIPANT: Record<string, string> = {
  P001: "/participants/p001.png",
  P002: "/participants/p002.png",
  P003: "/participants/p003.png",
  P004: "/participants/p004.png",
  P005: "/participants/p005.png",
  P006: "/participants/p006.png",
  P007: "/participants/p007.png",
  P008: "/participants/p008.png",
  P009: "/participants/p009.png",
  P010: "/participants/p010.png",
};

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
