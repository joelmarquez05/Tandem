"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, ImagePlus, Sparkles, Upload } from "lucide-react";
import { FotoParticipant, ImatgeAssaig } from "@/components/imatges";
import { Avis, Boto, Calaix, Camp, avisar, controlCls, cx } from "@/components/ui";
import { apiSend, useApi } from "@/lib/api";
import type { Assaig } from "@/lib/assaigs";
import { TONS, type ToAssaig } from "@/lib/imatges";

interface OpcioVisita {
  id: string;
  nom: string;
  dia_min: number;
  dia_max: number;
  obligatoria: boolean;
}

interface OpcioParticipant {
  id: string;
  d0_preferit: string;
  preferencia: string;
  estat: string;
}

interface OpcionsCreacio {
  protocol_base: string;
  visites: OpcioVisita[];
  participants: OpcioParticipant[];
  valors_defecte: {
    origen: string;
    versio: string;
    to: ToAssaig;
    marge_recurs_min: number;
    trasllat_diferent_edifici_min: number;
    inici_simulacio: string;
    cites_inicials: boolean;
  };
}

const FASES = ["Fase I", "Fase II", "Fase III", "Fase IV", "Observacional"] as const;

const ETIQUETES_TO: Record<ToAssaig, { nom: string; detall: string }> = {
  blau: { nom: "Blau Tàndem", detall: "Estudis principals" },
  turquesa: { nom: "Turquesa", detall: "Seguiment i capacitat" },
  lila: { nom: "Lila", detall: "Cohorts i simulacions" },
};

const IMATGES_PREDEFINIDES = [
  { id: "cap", label: "Fons Tàndem", src: null },
  { id: "sala", label: "Unitat clínica", src: "/assaigs/neuro-ruta-02.jpg" },
  { id: "lab", label: "Laboratori", src: "/assaigs/memoria-01.jpg" },
  { id: "equip", label: "Equip clínic", src: "/assaigs/horitzo-03.jpg" },
] as const;

const PASSOS = [
  { num: 1, titol: "Informació bàsica" },
  { num: 2, titol: "Protocol i visites" },
  { num: 3, titol: "Participants" },
] as const;

function generarCodi(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase()
    .slice(0, 32);
}

/** Redimensiona i comprimeix una imatge pujada perquè pesi poc al servidor. */
async function comprimirImatge(fitxer: File): Promise<string> {
  const url = URL.createObjectURL(fitxer);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No s'ha pogut llegir la imatge seleccionada."));
      el.src = url;
    });
    const maxW = 960;
    const escala = img.width > maxW ? maxW / img.width : 1;
    const w = Math.max(1, Math.round(img.width * escala));
    const h = Math.max(1, Math.round(img.height * escala));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No s'ha pogut processar la imatge.");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.84);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function NouAssaig({
  obert,
  tancar,
  onCreat,
}: {
  obert: boolean;
  tancar: () => void;
  onCreat: (assaig: Assaig, obrirAra: boolean) => void;
}) {
  const { data: opcions } = useApi<OpcionsCreacio>(obert ? "/api/cataleg/opcions" : null);

  const [pas, setPas] = useState<1 | 2 | 3>(1);
  const [nom, setNom] = useState("");
  const [codiManual, setCodiManual] = useState<string | null>(null);
  const [origen, setOrigen] = useState("Unitat de Memòria · Sant Pau");
  const [fase, setFase] = useState<string>("Fase II");
  const [versio, setVersio] = useState("1.0");
  const [descripcio, setDescripcio] = useState("");

  const [visitesTriades, setVisitesTriades] = useState<string[]>(["S", "B", "W4", "W8", "W12", "W16", "W20", "W24"]);
  const [iniciSimulacio, setIniciSimulacio] = useState("2027-02-01");
  const [margeRecurs, setMargeRecurs] = useState("10");
  const [trasllatEdificis, setTrasllatEdificis] = useState("15");
  const [citesInicials, setCitesInicials] = useState(false);

  const [cohort, setCohort] = useState<string[]>(["P001", "P002", "P003", "P004"]);
  const [to, setTo] = useState<ToAssaig>("blau");
  const [imatge, setImatge] = useState<string | null>(null);
  const [imatgePujadaNom, setImatgePujadaNom] = useState<string | null>(null);
  const [obrirEnCrear, setObrirEnCrear] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [creant, setCreant] = useState(false);

  const codi = generarCodi(codiManual ?? nom);
  const visitesDisponibles = opcions?.visites ?? [
    { id: "S", nom: "Selecció", dia_min: -28, dia_max: -1, obligatoria: true },
    { id: "B", nom: "Basal", dia_min: -2, dia_max: 2, obligatoria: true },
    { id: "W4", nom: "Setmana 4", dia_min: 24, dia_max: 32, obligatoria: false },
    { id: "W8", nom: "Setmana 8", dia_min: 52, dia_max: 60, obligatoria: false },
    { id: "W12", nom: "Setmana 12", dia_min: 77, dia_max: 91, obligatoria: false },
    { id: "W16", nom: "Setmana 16", dia_min: 105, dia_max: 119, obligatoria: false },
    { id: "W20", nom: "Setmana 20", dia_min: 133, dia_max: 147, obligatoria: false },
    { id: "W24", nom: "Setmana 24", dia_min: 158, dia_max: 178, obligatoria: false },
  ];
  const participantsDisponibles = opcions?.participants ?? Array.from({ length: 10 }, (_, i) => ({
    id: `P${String(i + 1).padStart(3, "0")}`,
    d0_preferit: "2027-02-15",
    preferencia: i % 2 === 0 ? "matí" : "tarda",
    estat: "actiu",
  }));

  function reiniciar() {
    setPas(1);
    setNom("");
    setCodiManual(null);
    setOrigen(opcions?.valors_defecte.origen ?? "Unitat de Memòria · Sant Pau");
    setFase("Fase II");
    setVersio("1.0");
    setDescripcio("");
    setVisitesTriades(visitesDisponibles.map((v) => v.id));
    setIniciSimulacio(opcions?.valors_defecte.inici_simulacio ?? "2027-02-01");
    setMargeRecurs(String(opcions?.valors_defecte.marge_recurs_min ?? 10));
    setTrasllatEdificis(String(opcions?.valors_defecte.trasllat_diferent_edifici_min ?? 15));
    setCitesInicials(false);
    setCohort(["P001", "P002", "P003", "P004"]);
    setTo("blau");
    setImatge(null);
    setImatgePujadaNom(null);
    setObrirEnCrear(false);
    setError(null);
    setCreant(false);
  }

  function tancarNet() {
    if (creant) return;
    setError(null);
    tancar();
  }

  function validarPas(actual: 1 | 2 | 3): string | null {
    if (actual === 1) {
      if (nom.trim().length < 2) return "Escriu un nom per a l'assaig (mínim 2 caràcters).";
      if (!/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(codi)) {
        return "El codi ha de tenir entre 2 i 32 caràcters (lletres, números o guions).";
      }
      if (!origen.trim()) return "Indica el centre o promotor de l'assaig.";
      return null;
    }
    if (actual === 2) {
      if (!visitesTriades.includes("S") || !visitesTriades.includes("B")) {
        return "Les visites de Selecció (S) i Basal (B) són obligatòries.";
      }
      const m = Number(margeRecurs);
      const t = Number(trasllatEdificis);
      if (!Number.isInteger(m) || m < 0 || m > 60) return "El marge entre cites ha d'estar entre 0 i 60 minuts.";
      if (!Number.isInteger(t) || t < 0 || t > 60) return "El temps de trasllat ha d'estar entre 0 i 60 minuts.";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iniciSimulacio)) return "Tria una data d'inici vàlida.";
      return null;
    }
    if (cohort.length === 0) return "Selecciona almenys un participant per a l'assaig.";
    return null;
  }

  function seguent() {
    const msg = validarPas(pas);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setPas((p) => (p < 3 ? ((p + 1) as 1 | 2 | 3) : p));
  }

  function toggleVisita(id: string, obligatoria: boolean) {
    if (obligatoria) return;
    setVisitesTriades((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  }

  function toggleParticipant(pid: string) {
    setCohort((prev) => (prev.includes(pid) ? prev.filter((p) => p !== pid) : [...prev, pid]));
  }

  async function pujarFitxer(fitxer: File | undefined) {
    if (!fitxer) return;
    setError(null);
    try {
      const dataUrl = await comprimirImatge(fitxer);
      setImatge(dataUrl);
      setImatgePujadaNom(fitxer.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar la imatge.");
    }
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const msg = validarPas(1) ?? validarPas(2) ?? validarPas(3);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setCreant(true);
    try {
      const creat = await apiSend<Assaig>("POST", "/api/cataleg", {
        nom: nom.trim(),
        id: codi,
        origen: origen.trim(),
        versio: versio.trim() || "1.0",
        fase,
        descripcio: descripcio.trim() || undefined,
        to,
        cohort,
        visites: visitesTriades,
        marge_recurs_min: Number(margeRecurs),
        trasllat_diferent_edifici_min: Number(trasllatEdificis),
        inici_simulacio: iniciSimulacio,
        cites_inicials: citesInicials,
        imatge,
      });
      avisar(`Assaig «${creat.nom}» creat correctament.`);
      const obrirAra = obrirEnCrear;
      reiniciar();
      onCreat(creat, obrirAra);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut crear l'assaig.");
      setCreant(false);
    }
  }

  return (
    <Calaix obert={obert} tancar={tancarNet} titol="Nou assaig clínic" amplada="max-w-2xl">
      <div className="space-y-6">
        {/* Indicador de passos */}
        <ol className="grid grid-cols-3 gap-2" aria-label="Passos de creació">
          {PASSOS.map((p) => {
            const fet = pas > p.num;
            const actiu = pas === p.num;
            return (
              <li key={p.num}>
                <button
                  type="button"
                  onClick={() => {
                    if (p.num < pas) {
                      setError(null);
                      setPas(p.num);
                    } else if (p.num === pas + 1) {
                      seguent();
                    }
                  }}
                  className={cx(
                    "flex w-full items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-left text-sm transition-colors",
                    actiu
                      ? "border-ruta bg-ruta-clar/70 font-bold text-tinta"
                      : fet
                        ? "border-valid/30 bg-valid-clar/60 font-semibold text-tinta"
                        : "border-linia bg-paper-2/60 font-medium text-tinta-2",
                  )}
                >
                  <span
                    className={cx(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold",
                      actiu ? "bg-ruta text-white" : fet ? "bg-valid text-white" : "bg-linia text-tinta-2",
                    )}
                  >
                    {fet ? <Check size={13} aria-hidden="true" /> : p.num}
                  </span>
                  <span className="truncate">{p.titol}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {error && <Avis to="conflicte">{error}</Avis>}

        <form onSubmit={crear} className="space-y-6" noValidate>
          {pas === 1 && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Camp etiqueta="Nom de l'assaig" obligatori ajuda="Nom visible a tota la plataforma.">
                  {(id) => (
                    <input
                      id={id}
                      data-autofocus
                      placeholder="Ex. COGNICIÓ 04"
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      className={controlCls}
                    />
                  )}
                </Camp>

                <Camp etiqueta="Codi identificador" obligatori ajuda="Es genera automàticament, però el pots editar.">
                  {(id) => (
                    <input
                      id={id}
                      placeholder="COGNICIO-04"
                      value={codiManual ?? codi}
                      onChange={(e) => setCodiManual(e.target.value)}
                      onBlur={(e) => {
                        if (codiManual !== null) setCodiManual(generarCodi(e.target.value));
                      }}
                      className={cx(controlCls, "font-mono uppercase")}
                    />
                  )}
                </Camp>
              </div>

              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <Camp etiqueta="Centre o promotor" obligatori>
                  {(id) => (
                    <input
                      id={id}
                      value={origen}
                      onChange={(e) => setOrigen(e.target.value)}
                      placeholder="Unitat de Memòria · Sant Pau"
                      className={controlCls}
                    />
                  )}
                </Camp>

                <Camp etiqueta="Versió del protocol">
                  {(id) => (
                    <input id={id} value={versio} onChange={(e) => setVersio(e.target.value)} placeholder="1.0" className={controlCls} />
                  )}
                </Camp>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold">Fase clínica</span>
                <div className="flex flex-wrap gap-2">
                  {FASES.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFase(f)}
                      aria-pressed={fase === f}
                      className={cx(
                        "rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                        fase === f
                          ? "border-ruta bg-ruta text-white"
                          : "border-linia-forta bg-superficie text-tinta-2 hover:border-tinta-3 hover:text-tinta",
                      )}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <Camp etiqueta="Descripció de l'estudi" ajuda="Objectiu clínic, durada o notes del protocol.">
                {(id) => (
                  <textarea
                    id={id}
                    rows={3}
                    value={descripcio}
                    onChange={(e) => setDescripcio(e.target.value)}
                    placeholder="Ex. Estudi de seguiment cognitiu i biomarcadors en fases inicials de la malaltia d'Alzheimer."
                    className={controlCls}
                  />
                )}
              </Camp>
            </div>
          )}

          {pas === 2 && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-sm font-semibold">Visites del calendari del protocol</span>
                    <p className="text-xs text-tinta-3">Basat en les regles R01–R12 de NEURO-RUTA 02. Selecció i Basal són obligatòries.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setVisitesTriades(["S", "B", "W4", "W8", "W12"])}
                      className="text-xs font-semibold text-ruta hover:underline"
                    >
                      12 setmanes
                    </button>
                    <span className="text-xs text-tinta-3">·</span>
                    <button
                      type="button"
                      onClick={() => setVisitesTriades(visitesDisponibles.map((v) => v.id))}
                      className="text-xs font-semibold text-ruta hover:underline"
                    >
                      Totes (24 setm.)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {visitesDisponibles.map((v) => {
                    const seleccionada = visitesTriades.includes(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={v.obligatoria}
                        onClick={() => toggleVisita(v.id, v.obligatoria)}
                        aria-pressed={seleccionada}
                        className={cx(
                          "rounded-[12px] border p-3 text-left transition-colors",
                          seleccionada
                            ? "border-ruta bg-ruta-clar/70 text-tinta"
                            : "border-linia bg-superficie text-tinta-2 hover:border-linia-forta",
                          v.obligatoria && "cursor-default",
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <strong className="text-sm font-bold">{v.id}</strong>
                          {v.obligatoria ? (
                            <span className="rounded bg-ruta/15 px-1.5 py-0.5 text-[10px] font-bold text-ruta">Fixa</span>
                          ) : (
                            seleccionada && <Check size={14} className="text-ruta" aria-hidden="true" />
                          )}
                        </div>
                        <span className="mt-0.5 block text-xs font-medium">{v.nom}</span>
                        <span className="tabular mt-1 block text-[11px] text-tinta-3">
                          D{v.dia_min >= 0 ? `+${v.dia_min}` : v.dia_min} a D{v.dia_max >= 0 ? `+${v.dia_max}` : v.dia_max}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Camp etiqueta="Data d'inici" ajuda="Inici del rellotge de l'estudi.">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      value={iniciSimulacio}
                      onChange={(e) => setIniciSimulacio(e.target.value)}
                      className={controlCls}
                    />
                  )}
                </Camp>
                <Camp etiqueta="Marge de recurs (min)" ajuda="Entre dues cites seguides.">
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={60}
                      value={margeRecurs}
                      onChange={(e) => setMargeRecurs(e.target.value)}
                      className={cx(controlCls, "tabular")}
                    />
                  )}
                </Camp>
                <Camp etiqueta="Trasllat edificis (min)" ajuda="Entre edificis diferents.">
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={60}
                      value={trasllatEdificis}
                      onChange={(e) => setTrasllatEdificis(e.target.value)}
                      className={cx(controlCls, "tabular")}
                    />
                  )}
                </Camp>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold">Punt de partida de l&apos;agenda</span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCitesInicials(false)}
                    aria-pressed={!citesInicials}
                    className={cx(
                      "rounded-[12px] border p-3.5 text-left transition-colors",
                      !citesInicials ? "border-ruta bg-ruta-clar/70" : "border-linia bg-superficie hover:border-linia-forta",
                    )}
                  >
                    <strong className="block text-sm font-bold">Agenda en blanc</strong>
                    <span className="mt-1 block text-xs text-tinta-2">Comença sense cites prèvies per planificar totes les visites amb el solver.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCitesInicials(true)}
                    aria-pressed={citesInicials}
                    className={cx(
                      "rounded-[12px] border p-3.5 text-left transition-colors",
                      citesInicials ? "border-ruta bg-ruta-clar/70" : "border-linia bg-superficie hover:border-linia-forta",
                    )}
                  >
                    <strong className="block text-sm font-bold">Amb cites inicials</strong>
                    <span className="mt-1 block text-xs text-tinta-2">Inclou les cites confirmades inicials dels participants seleccionats.</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {pas === 3 && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    Participants de l&apos;assaig ({cohort.length} de {participantsDisponibles.length})
                  </span>
                  <div className="flex gap-2 text-xs font-semibold text-ruta">
                    <button type="button" onClick={() => setCohort(participantsDisponibles.slice(0, 4).map((p) => p.id))} className="hover:underline">
                      Primers 4
                    </button>
                    <span className="text-tinta-3">·</span>
                    <button type="button" onClick={() => setCohort(participantsDisponibles.slice(0, 6).map((p) => p.id))} className="hover:underline">
                      Primers 6
                    </button>
                    <span className="text-tinta-3">·</span>
                    <button type="button" onClick={() => setCohort(participantsDisponibles.map((p) => p.id))} className="hover:underline">
                      Tots
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {participantsDisponibles.map((p) => {
                    const triat = cohort.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleParticipant(p.id)}
                        aria-pressed={triat}
                        className={cx(
                          "flex items-center gap-2 rounded-[12px] border p-2 text-left transition-colors",
                          triat
                            ? "border-ruta bg-ruta-clar/80 text-tinta"
                            : "border-linia bg-superficie text-tinta-2 hover:border-linia-forta",
                        )}
                      >
                        <FotoParticipant id={p.id} mida="sm" />
                        <span className="min-w-0">
                          <strong className="block text-xs font-bold">{p.id}</strong>
                          <small className="block truncate text-[11px] text-tinta-3">{p.preferencia}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <span className="block text-sm font-semibold">Color identificatiu de l&apos;assaig</span>
                <div className="grid grid-cols-3 gap-2.5">
                  {(["blau", "turquesa", "lila"] as ToAssaig[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTo(t)}
                      aria-pressed={to === t}
                      className={cx(
                        "rounded-[12px] border p-2.5 text-left transition-all",
                        to === t ? "border-tinta ring-2 ring-tinta/20" : "border-linia hover:border-linia-forta",
                      )}
                    >
                      <span className="block h-8 w-full rounded-[8px]" style={{ background: TONS[t].fons }} />
                      <strong className="mt-2 block text-xs font-bold">{ETIQUETES_TO[t].nom}</strong>
                      <span className="block text-[11px] text-tinta-3">{ETIQUETES_TO[t].detall}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <span className="block text-sm font-semibold">Imatge de portada</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {IMATGES_PREDEFINIDES.map((opt) => {
                    const actiu = imatge === opt.src && !imatgePujadaNom;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setImatge(opt.src);
                          setImatgePujadaNom(null);
                        }}
                        aria-pressed={actiu}
                        className={cx(
                          "overflow-hidden rounded-[12px] border text-left transition-all",
                          actiu ? "border-ruta ring-2 ring-ruta/25" : "border-linia hover:border-linia-forta",
                        )}
                      >
                        <span className="block aspect-video w-full overflow-hidden">
                          {opt.src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={opt.src} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <span className="grid h-full w-full place-items-center" style={{ background: TONS[to].fons, color: TONS[to].text }}>
                              <Sparkles size={16} aria-hidden="true" />
                            </span>
                          )}
                        </span>
                        <span className="block truncate px-2 py-1.5 text-[11px] font-semibold">{opt.label}</span>
                      </button>
                    );
                  })}

                  <label
                    className={cx(
                      "flex cursor-pointer flex-col overflow-hidden rounded-[12px] border text-left transition-all",
                      imatgePujadaNom ? "border-ruta ring-2 ring-ruta/25" : "border-dashed border-linia-forta hover:border-ruta",
                    )}
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => void pujarFitxer(e.target.files?.[0])}
                    />
                    <span className="grid aspect-video w-full place-items-center bg-paper-2 text-tinta-2">
                      {imatgePujadaNom && imatge ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imatge} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Upload size={16} aria-hidden="true" />
                      )}
                    </span>
                    <span className="flex items-center gap-1 truncate px-2 py-1.5 text-[11px] font-semibold text-ruta">
                      <ImagePlus size={12} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{imatgePujadaNom ?? "Puja foto"}</span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Previsualització de la targeta */}
              <div className="rounded-[16px] border border-linia bg-paper-2/60 p-3.5">
                <p className="mb-2 text-xs font-semibold text-tinta-3">Previsualització al catàleg</p>
                <div className="flex items-center gap-3.5 rounded-[14px] bg-superficie p-2.5 shadow-sm">
                  <span className="block h-16 w-24 shrink-0 overflow-hidden rounded-[10px]">
                    <ImatgeAssaig id={codi || "NOU"} nom={nom || "Nou assaig"} to={to} imatge={imatge} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold text-tinta">{nom.trim() || "Nom de l'assaig"}</p>
                    <p className="truncate text-xs text-tinta-2">
                      {origen.trim() || "Unitat de Memòria · Sant Pau"}, protocol {versio || "1.0"}
                      {fase ? ` · ${fase}` : ""}
                    </p>
                    <p className="mt-1 text-xs font-medium text-tinta-3">
                      {cohort.length} {cohort.length === 1 ? "participant" : "participants"} · {visitesTriades.length} visites
                    </p>
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-tinta-2">
                <input
                  type="checkbox"
                  checked={obrirEnCrear}
                  onChange={(e) => setObrirEnCrear(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--color-ruta)]"
                />
                Obre l&apos;assaig automàticament en crear-lo
              </label>
            </div>
          )}

          {/* Barra d'accions dels passos */}
          <div className="flex items-center justify-between gap-3 border-t border-linia pt-4">
            {pas > 1 ? (
              <Boto
                type="button"
                variant="secundari"
                disabled={creant}
                onClick={() => {
                  setError(null);
                  setPas((p) => (p > 1 ? ((p - 1) as 1 | 2 | 3) : p));
                }}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                Enrere
              </Boto>
            ) : (
              <Boto type="button" variant="fantasma" onClick={tancarNet}>
                Cancel·la
              </Boto>
            )}

            {pas < 3 ? (
              <Boto type="button" variant="principal" onClick={seguent}>
                Següent
                <ChevronRight size={16} aria-hidden="true" />
              </Boto>
            ) : (
              <Boto type="submit" variant="principal" carregant={creant} disabled={creant}>
                {creant ? "Creant l'assaig…" : "Crea l'assaig"}
              </Boto>
            )}
          </div>
        </form>
      </div>
    </Calaix>
  );
}
