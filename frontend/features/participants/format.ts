// Textos de dates propis de les pantalles de participants.

import { diesEntre, mesCurt, mesLlarg, parseData } from "@/lib/format";
import type { Alerta, ParticipantResum, Visita } from "@/types/api";

function deMes(mes: number): string {
  const nom = mesLlarg(mes);
  return /^[aeiouà]/.test(nom) ? `d'${nom}` : `de ${nom}`;
}

function enumera(parts: string[]): string {
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} i ${parts[parts.length - 1]}`;
}

/** "Avui", "Demà", "D'aquí a 5 dies", "D'aquí a 3 setmanes"… */
export function quan(avui: string, data: string): string {
  const n = diesEntre(avui, data.slice(0, 10));
  if (n === 0) return "Avui";
  if (n === 1) return "Demà";
  if (n === -1) return "Ahir";
  if (n < 0) return `Fa ${-n} dies`;
  if (n < 14) return `D'aquí a ${n} dies`;
  if (n < 61) return `D'aquí a ${Math.round(n / 7)} setmanes`;
  return `D'aquí a ${Math.round(n / 30.4)} mesos`;
}

/** Dies d'una visita en curt: "2–5 febr.", "17 març", "28 febr.–1 març". */
export function rangDies(dies: string[]): string | null {
  if (!dies.length) return null;
  const a = parseData(dies[0]);
  const b = parseData(dies[dies.length - 1]);
  const da = a.getUTCDate();
  const db = b.getUTCDate();
  if (dies.length === 1) return `${da} ${mesCurt(a.getUTCMonth())}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${da}–${db} ${mesCurt(a.getUTCMonth())}`;
  return `${da} ${mesCurt(a.getUTCMonth())}–${db} ${mesCurt(b.getUTCMonth())}`;
}

/** Dies d'una visita en llarg: "2, 3 i 5 de febrer", "28 de febrer i 1 de març". */
export function llistaDies(dies: string[]): string {
  const grups: { mes: number; dies: number[] }[] = [];
  for (const d of dies) {
    const x = parseData(d);
    const g = grups[grups.length - 1];
    if (g && g.mes === x.getUTCMonth()) g.dies.push(x.getUTCDate());
    else grups.push({ mes: x.getUTCMonth(), dies: [x.getUTCDate()] });
  }
  if (grups.length === 1) return `${enumera(grups[0].dies.map(String))} ${deMes(grups[0].mes)}`;
  return enumera(grups.map((g) => `${enumera(g.dies.map(String))} ${deMes(g.mes)}`));
}

/** Posició de la visita actual dins del recorregut (o la darrera, si ja ha acabat). */
export function visitaActual(p: Pick<ParticipantResum, "visites" | "visita_actual">): { visita: Visita | null; index: number } {
  const i = p.visites.findIndex((v) => v.visit_id === p.visita_actual);
  if (i >= 0) return { visita: p.visites[i], index: i };
  return { visita: null, index: p.visites.length - 1 };
}

/**
 * Avisos oberts que parlen d'aquest participant. Es deixa fora l'avís general
 * d'activitats sense programar: la targeta ja ho mostra.
 */
export function alertesDe(pid: string, alertes: Alerta[] | undefined): Alerta[] {
  return (alertes ?? []).filter(
    (a) =>
      !a.revisada &&
      a.id !== "op-unplanned" &&
      (a.refs?.participant_id === pid || a.titol.startsWith(`${pid} `) || a.titol.startsWith(`${pid}:`)),
  );
}

/** Treu el codi del participant del començament del títol d'un avís. */
export function senseCodi(pid: string, titol: string): string {
  const t = titol.replace(new RegExp(`^${pid}:?\\s*`), "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
