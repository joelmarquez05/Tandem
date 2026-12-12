// Format de dates i textos en català. Les dates del servidor són hores locals de Madrid
// sense desplaçament ("2027-02-01T09:00"), així que es tracten com a dates de calendari.

const MESOS = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
const MESOS_CURTS = ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."];
export const DIES = ["dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte", "diumenge"];
const DIES_CURTS = ["dl.", "dt.", "dc.", "dj.", "dv.", "ds.", "dg."];

export function parseData(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function diaSetmanaIso(s: string): number {
  const wd = parseData(s).getUTCDay();
  return wd === 0 ? 7 : wd;
}

function deMes(mes: number): string {
  const nom = MESOS[mes];
  return /^[aeiouà]/.test(nom) ? `d'${nom}` : `de ${nom}`;
}

/** "1 de febrer de 2027" */
export function dataLlarga(s: string, ambAny = true): string {
  const d = parseData(s);
  return `${d.getUTCDate()} ${deMes(d.getUTCMonth())}${ambAny ? ` de ${d.getUTCFullYear()}` : ""}`;
}

/** "dilluns, 1 de febrer" */
export function dataAmbDia(s: string, ambAny = false): string {
  return `${DIES[diaSetmanaIso(s) - 1]}, ${dataLlarga(s, ambAny)}`;
}

/** "dl. 01/02" */
export function dataCurta(s: string): string {
  const d = parseData(s);
  return `${DIES_CURTS[diaSetmanaIso(s) - 1]} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "01/02/2027" */
export function dataNum(s: string, ambAny = true): string {
  const d = parseData(s);
  const base = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return ambAny ? `${base}/${d.getUTCFullYear()}` : base;
}

export function mesCurt(mes: number): string {
  return MESOS_CURTS[mes];
}

export function mesLlarg(mes: number): string {
  return MESOS[mes];
}

export function hora(s: string): string {
  return s.slice(11, 16);
}

/** "01/02 09:00" */
export function dataHora(s: string): string {
  return `${dataNum(s, false)} ${hora(s)}`;
}

export function minuts(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function hores(n: number): string {
  return `${(n / 60).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} h`;
}

export function diesEntre(a: string, b: string): number {
  return Math.round((parseData(b).getTime() - parseData(a).getTime()) / 86400000);
}

export function sumaDies(s: string, n: number): string {
  const d = parseData(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function plural(n: number, singular: string, pluralForm: string): string {
  return `${n.toLocaleString("ca-ES")} ${n === 1 ? singular : pluralForm}`;
}

export function percentatge(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return "—";
  return `${Math.round(x * 100)} %`;
}

/** Majúscula només a la primera lletra ("dilluns, 1 de febrer" → "Dilluns, 1 de febrer"). */
export function capitalitza(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
