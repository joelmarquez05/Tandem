// Vocabulari de la interfície: un sol lloc per mantenir les paraules coherents.

import type { EstatCita, EstatIncidencia, EstatProcediment, EstatProposta, EstatVisita, Fase, TipusAlerta } from "@/types/api";

export type To = "valid" | "pendent" | "conflicte" | "info" | "neutre" | "ruta";

export const FASE: Record<Fase, { text: string; to: To }> = {
  seleccio: { text: "En selecció", to: "info" },
  pendent_elegibilitat: { text: "Pendent d'elegibilitat", to: "pendent" },
  actiu: { text: "Actiu", to: "valid" },
  finalitzat: { text: "Finalitzat", to: "neutre" },
  retirat: { text: "Retirat", to: "conflicte" },
};

export const ESTAT_VISITA: Record<EstatVisita, { text: string; to: To }> = {
  pendent: { text: "Pendent", to: "neutre" },
  parcialment_programada: { text: "Parcialment programada", to: "pendent" },
  proposada: { text: "Proposada", to: "pendent" },
  programada: { text: "Programada", to: "info" },
  en_curs: { text: "En curs", to: "ruta" },
  completada: { text: "Completada", to: "valid" },
};

export const ESTAT_PROC: Record<EstatProcediment, { text: string; to: To }> = {
  pendent: { text: "Sense programar", to: "neutre" },
  proposat: { text: "Proposat", to: "pendent" },
  programat: { text: "Programat", to: "info" },
  en_curs: { text: "En curs", to: "ruta" },
  realitzat: { text: "Realitzat", to: "valid" },
  "cancel·lada": { text: "Cancel·lat", to: "conflicte" },
};

export const ESTAT_CITA: Record<EstatCita, { text: string; to: To }> = {
  confirmada: { text: "Confirmada", to: "info" },
  proposada: { text: "Proposada", to: "pendent" },
  realitzada: { text: "Realitzada", to: "valid" },
  en_curs: { text: "En curs", to: "ruta" },
  "cancel·lada": { text: "Cancel·lada", to: "conflicte" },
};

export const ESTAT_PROPOSTA: Record<EstatProposta, { text: string; to: To }> = {
  calculant: { text: "Calculant", to: "ruta" },
  pendent_validacio: { text: "Pendent de validar", to: "pendent" },
  aprovada: { text: "Validada", to: "valid" },
  rebutjada: { text: "Rebutjada", to: "neutre" },
  inviable: { text: "Sense agenda vàlida", to: "conflicte" },
  error: { text: "Error de càlcul", to: "conflicte" },
  obsoleta: { text: "Obsoleta", to: "neutre" },
  descartada: { text: "Descartada", to: "neutre" },
};

export const ESTAT_INCIDENCIA: Record<EstatIncidencia, { text: string; to: To }> = {
  oberta: { text: "Oberta", to: "pendent" },
  pendent_validacio: { text: "Pendent de validar", to: "pendent" },
  resolta: { text: "Resolta", to: "valid" },
  escalada: { text: "Escalada", to: "conflicte" },
  descartada: { text: "Descartada", to: "neutre" },
};

export const TIPUS_ALERTA: Record<TipusAlerta, { text: string; to: To }> = {
  critica: { text: "Crítica", to: "conflicte" },
  conflicte: { text: "Conflicte", to: "conflicte" },
  pendent_validacio: { text: "Pendent de validar", to: "pendent" },
  operativa: { text: "Operativa", to: "info" },
  preventiva: { text: "Preventiva", to: "pendent" },
  informativa: { text: "Informativa", to: "neutre" },
};

export const TIPUS_CANVI: Record<string, { text: string; to: To }> = {
  mantinguda: { text: "Es manté", to: "neutre" },
  moguda: { text: "Es mou", to: "pendent" },
  nova: { text: "Nova", to: "info" },
  "cancel·lada": { text: "S'anul·la", to: "conflicte" },
};

export const SERVEI_COLOR: Record<string, string> = {
  Neurologia: "var(--color-neurologia)",
  Infermeria: "var(--color-infermeria)",
  Neuropsicologia: "var(--color-neuropsicologia)",
  Imatge: "var(--color-imatge)",
};

export const ESTRATEGIA_CURTA: Record<string, string> = {
  equilibrada: "Equilibrada",
  menys_dies: "Menys dies",
  primera_data: "Primera data",
  minims_canvis: "Mínims canvis",
};
