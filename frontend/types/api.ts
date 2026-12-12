// Contracte de l'API de TrialFlow (backend/api/routes.py). Noms en català, com al servidor.

export type Rol = "coordinacio" | "seccio" | "professional" | "participant";

export type EstatCita = "confirmada" | "proposada" | "realitzada" | "en_curs" | "cancel·lada";

export interface Cita {
  id: string;
  participant_id: string;
  study_id?: string;
  visit_id: string;
  activity_id: string;
  inici: string; // "YYYY-MM-DDTHH:MM" hora local Europe/Madrid
  fi: string;
  recursos: string[];
  estat: EstatCita;
  origen?: string;
  motiu_cancel?: string;
  substitueix?: string | null;
  confirmada_participant?: boolean;
  previa_id?: string | null;
  // Camps enriquits pel servidor
  estat_actual?: EstatCita;
  activitat_nom?: string;
  servei?: string;
  edifici?: string;
  visita_nom?: string;
  recursos_nom?: string[];
}

export interface Finestra {
  inici: string;
  fi: string;
  estimada?: boolean;
}

export type EstatProcediment = "pendent" | "proposat" | "programat" | "realitzat" | "en_curs" | "cancel·lada";

export interface Resultat {
  nom: string;
  disponible_at: string;
  estat: "pendent_prova" | "pendent" | "disponible";
}

export interface Procediment {
  activity_id: string;
  nom: string;
  servei: string;
  durada_min: number;
  estat: EstatProcediment;
  booking: Cita | null;
  resultat: Resultat | null;
  condicional: boolean;
}

export type EstatVisita = "pendent" | "parcialment_programada" | "proposada" | "programada" | "en_curs" | "completada";

export interface Visita {
  visit_id: string;
  nom: string;
  estat: EstatVisita;
  finestra: Finestra;
  dies: string[];
  procediments?: Procediment[];
  programats: number;
  total: number;
}

export type Fase = "seleccio" | "pendent_elegibilitat" | "actiu" | "finalitzat" | "retirat";

export interface Disponibilitat {
  dia_setmana: number;
  inici: string;
  fi: string;
}

export interface ParticipantResum {
  id: string;
  study_id: string;
  fase: Fase;
  visita_actual: string | null;
  d0: string | null;
  d0_preferit: string;
  d0_rang: { inici: string; fi: string };
  accepta_tau: boolean;
  elegible_tau: boolean;
  acompanyant_nps: boolean;
  max_min_actius_dia: number;
  preferencia: string;
  disponibilitat: Disponibilitat[];
  retards_informe: Record<string, number>;
  visites: Visita[];
  pendents_programar: number;
  activitats_total: number;
  dies_presencials: number;
  propera_cita: Cita | null;
}

export interface RegistreClinic {
  id: string;
  participant_id: string;
  visit_id: string;
  tipus: "AE" | "CONMED" | "NPS" | "CONSTANTS" | string;
  record_id: string;
  valor: string;
  estat: string;
}

export interface EntradaHistorial {
  id: string;
  at: string;
  registrat_at?: string;
  actor: string;
  rol: string;
  accio: string;
  entitat: string;
  descripcio: string;
  abans: unknown;
  despres: unknown;
  motiu: string;
  validacio: "no_requerida" | "pendent" | "validada" | "rebutjada";
  refs?: Record<string, unknown>;
}

export interface ParticipantDetall extends ParticipantResum {
  cites: Cita[];
  sollicituds: Sollicitud[];
  registres_clinics: RegistreClinic[];
  historial: EntradaHistorial[];
  franges_no_disponibles: { inici: string; fi: string; motiu?: string }[];
  historial_disponibilitat: { at: string; abans: Disponibilitat[] }[];
}

export interface Recurs {
  id: string;
  grup: string;
  nom: string;
  edifici: string;
  capacitat: number;
  dies_setmana: number[];
  inici_habitual: string;
  fi_habitual: string;
  seccio: string;
  disponibilitat_confirmada_fins: string;
  disponibilitat_confirmada_at: string;
  disponibilitat_estat?: "al_dia" | "per_caducar" | "caducada";
  ocupacio_grup?: { grup: string; disponible_min: number; reservat_min: number; ocupacio: number | null };
  bloquejos?: Bloqueig[];
}

export interface Bloqueig {
  id: string;
  resource_id: string;
  inici: string;
  fi: string;
  motiu: string;
}

export interface Franja {
  data: string;
  inici: string;
  fi: string;
  estat: "FREE" | "BUSY" | "RESERVED";
  referencia: string;
}

export interface Agenda {
  cites: Cita[];
  bloquejos: Bloqueig[];
  tancaments: { data: string; motiu: string }[];
  dies: string[];
}

export type TipusAlerta = "critica" | "conflicte" | "pendent_validacio" | "operativa" | "preventiva" | "informativa";

export interface Alerta {
  id: string;
  tipus: TipusAlerta;
  titol: string;
  detall: string;
  href: string | null;
  accio: string | null;
  refs: Record<string, unknown>;
  seccio: string | null;
  revisada: boolean;
  prioritat: "alta" | "normal" | "baixa";
  nota: string | null;
}

export interface Causa {
  regles: string[];
  tipus: string;
  titol: string;
  detall: string;
  visita?: string;
  activitat?: string;
  periode?: { inici: string; fi: string };
  grups?: string[];
}

export interface Canvi {
  tipus: "mantinguda" | "moguda" | "nova" | "cancel·lada";
  participant_id: string;
  visit_id: string;
  activity_id: string;
  booking_id: string | null;
  estat_previ: string | null;
  abans: { inici: string; fi: string; recursos: string[] } | null;
  despres: { inici: string; fi: string; recursos: string[] } | null;
}

export interface Violacio {
  regla: string;
  missatge: string;
  participant_id: string | null;
  booking_ids: string[];
  gravetat: "conflicte" | "pendent";
}

export interface Metriques {
  dies_presencials: number;
  espera_min: number;
  desviacio_d0_dies: number;
  activitats: number;
  primera_cita: string | null;
  darrera_cita: string | null;
  participants_planificats: number;
  participants_total: number;
  obligatories_dins_finestra: number;
  obligatories_total: number;
  cites_confirmades_canviades: number;
  cites_noves: number;
  cites_mogudes: number;
  recursos_afectats: string[];
  temps_calcul_s: number;
  altres_participants_afectats?: string[];
}

export interface ResultatParticipant {
  participant_id: string;
  estat: "ok" | "inviable";
  d0: string | null;
  causes: Causa[];
  temps_s: number;
  solver: string;
  reserves?: number;
  cascada?: string[];
  mogut_per?: string;
  nota?: string;
}

export interface Alternativa {
  id: string;
  nom: string;
  descripcio?: string;
  estat: "ok" | "parcial" | "inviable";
  metriques: Metriques;
  participants?: ResultatParticipant[];
  canvis?: Canvi[];
  reserves?: Cita[];
  violacions?: Violacio[];
}

export type EstatProposta = "calculant" | "pendent_validacio" | "aprovada" | "rebutjada" | "inviable" | "error" | "obsoleta" | "descartada";

export interface Proposta {
  id: string;
  tipus: "planificacio" | "reprogramacio";
  titol: string;
  estat: EstatProposta;
  incident_id: string | null;
  creat_at: string;
  creat_per: string;
  participants: string[];
  estrategies: string[];
  progres: { fet: number; total: number };
  alternatives: Alternativa[];
  recomanada: string | null;
  efectes: Efecte[];
  context: { impacte?: Impacte };
  now: string;
  alternativa_aprovada?: string;
  aprovada_per?: string;
  motiu?: string;
  error?: string;
}

export interface Efecte {
  tipus: string;
  [k: string]: unknown;
}

export interface CapacitatGrup {
  grup: string;
  recursos: string[];
  periode: { inici: string; fi: string };
  demanda_min: number;
  oferta_min: number;
  ratio: number | null;
  nivell: "ok" | "alerta" | "saturat";
  activitats_pendents: number;
  sense_franja: { participant_id: string; visit_id: string; activity_id: string; min: number; lo: string; hi: string }[];
  mensual: { mes: string; demanda_min: number; oferta_min: number }[];
}

export interface Impacte {
  cites_afectades: string[];
  detall_cites: Cita[];
  participants: string[];
  capacitat: CapacitatGrup[];
}

export type EstatIncidencia = "oberta" | "pendent_validacio" | "resolta" | "escalada" | "descartada";

export interface Incidencia {
  id: string;
  escenari: string | null;
  tipus: string;
  tipus_nom: string;
  titol: string;
  descripcio: string;
  objectiu: string | null;
  trigger_at: string;
  estat: EstatIncidencia;
  creat_per: string;
  creat_rol: string;
  creat_at: string;
  efectes: Efecte[];
  efectes_resum: string[];
  impacte: Impacte;
  proposal_id: string | null;
  historial: { at: string; estat: string; actor: string; nota: string }[];
  proposta?: { id: string; estat: EstatProposta; progres: { fet: number; total: number }; recomanada: string | null } | null;
  request_id?: string;
}

export interface Escenari {
  id: string;
  trigger_at: string;
  tipus: string;
  tipus_nom: string;
  objectiu: string;
  periode: string;
  inici: string;
  fi: string;
  referencia: string;
  accio: string;
  incident_id: string | null;
}

export interface Sollicitud {
  id: string;
  participant_id: string;
  booking_id: string | null;
  tipus: "canvi" | "no_puc_venir" | "consulta";
  motiu: string;
  preferencia: string;
  estat: "pendent" | "en_gestio" | "resolta";
  creat_at: string;
  incident_id: string | null;
  cita?: Cita | null;
}

export interface Notificacio {
  id: string;
  at: string;
  destinatari: string;
  tipus_destinatari: string;
  titol: string;
  cos: string;
  canal: string;
  llegida: boolean;
  refs: Record<string, unknown>;
}

export interface Estrategia {
  id: string;
  nom: string;
  descripcio: string;
}

export interface EstatGeneral {
  sim_now: string;
  zona_horaria: string;
  estudis: { id: string; nom: string; protocol_actiu: string; versions: string[]; estat: string }[];
  protocol: { id: string; study_id: string; nom: string; versio: string; descripcio: string };
  comptes: {
    participants: number;
    recursos: number;
    cites: number;
    incidencies_obertes: number;
    propostes_pendents: number;
    sollicituds_pendents: number;
    /** Incidències obertes, propostes soltes i sol·licituds: el que mostra «Cal decidir». */
    decisions_pendents: number;
  };
  instantanies: { inicial: boolean; pla_validat: boolean };
  estrategies: Estrategia[];
}

export interface ActivitatProtocol {
  id: string;
  nom: string;
  durada_min: number;
  grups: string[];
  servei: string;
  nota: string;
  edifici: string;
  informe: { dies: number; nom: string } | null;
  descans_min: number;
  condicional: { requereix: string[]; descripcio: string } | null;
}

export interface Restriccio {
  regla: string;
  tipus: string;
  [k: string]: unknown;
}

export interface Protocol {
  id: string;
  study_id: string;
  versio: string;
  nom: string;
  descripcio: string;
  visites: { id: string; nom: string; dia_min: number; dia_max: number; ancora: string; ordre: number }[];
  activitats: ActivitatProtocol[];
  soa: Record<string, Record<string, "X" | "O" | "-">>;
  regles: { id: string; tipus: "dura" | "flexible"; descripcio: string }[];
  config: {
    parametres: { marge_recurs_min: number; trasllat_min: { mateix_edifici: number; diferent_edifici: number }; hora_informe: string };
    restriccions: Restriccio[];
    [k: string]: unknown;
  };
  importat_at: string;
  plantilles: Plantilles;
}

export interface CampPlantilla {
  id: string;
  etiqueta: string;
  tipus: "boolea" | "text" | "text_llarg" | "nombre" | "hora" | "opcions" | "revisio_ae" | "llista_ae" | "revisio_conmed" | "revisio_resultats";
  obligatori?: boolean;
  unitat?: string;
  min?: number;
  max?: number;
  decimals?: number;
  ajuda?: string;
  opcions?: string[];
  condicio?: string;
  des_de_visita?: string;
}

export interface Plantilles {
  rols: Record<string, { nom: string; activitats: string[] }>;
  activitats: Record<string, CampPlantilla[]>;
}

export interface SeccioVisita {
  rol: string;
  rol_nom: string;
  activity_id: string;
  nom: string;
  durada_min: number;
  estat: EstatProcediment;
  booking: Cita | null;
  condicional: boolean;
  resultat: Resultat | null;
  camps: CampPlantilla[];
}

export interface PlantillaVisita {
  participant: { id: string; study_id: string; fase: Fase; d0: string | null; acompanyant_nps: boolean; accepta_tau: boolean; elegible_tau: boolean };
  visita: { visit_id: string; nom: string; estat: EstatVisita; finestra: Finestra; dies: string[] };
  visita_anterior: string | null;
  rols_disponibles: { id: string; nom: string }[];
  seccions: SeccioVisita[];
  previ: {
    ae_actius: RegistreClinic[];
    ae_historial: RegistreClinic[];
    medicacio: RegistreClinic[];
    puntuacions_nps: RegistreClinic[];
    constants: RegistreClinic[];
    registres_previs: number;
  };
  registre: { id: string; valors: Record<string, unknown>; curs_clinic?: string; estat: "esborrany" | "validat"; validat_per?: string; validat_at?: string } | null;
  avis: string;
}

export interface Jornada {
  data: string;
  arribada: string;
  sortida: string;
  edificis: string[];
  visita: string;
  visit_id: string;
  activitats: Cita[];
  passada: boolean;
  confirmada: boolean;
  acompanyant: boolean;
}

export interface Portal {
  participant: { id: string; fase: Fase; d0: string | null; acompanyant_nps: boolean; visita_actual: string | null };
  jornades: Jornada[];
  notificacions: Notificacio[];
  sollicituds: Sollicitud[];
  contacte: { telefon: string; horari: string; correu: string };
}
