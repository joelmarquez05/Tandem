"use client";

import Link from "next/link";
import { forwardRef, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { To } from "@/lib/etiquetes";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* --- Píndola d'estat: sempre paraula + color ------------------------------------------ */
const TO: Record<To, string> = {
  valid: "bg-valid-clar text-valid",
  pendent: "bg-pendent-clar text-pendent",
  conflicte: "bg-conflicte-clar text-conflicte",
  info: "bg-info-clar text-info",
  neutre: "bg-paper-2 text-tinta-2",
  ruta: "bg-ruta-clar text-ruta",
};
const PUNT: Record<To, string> = {
  valid: "bg-valid",
  pendent: "bg-pendent",
  conflicte: "bg-conflicte",
  info: "bg-info",
  neutre: "bg-tinta-3",
  ruta: "bg-ruta",
};

export function Estat({ to, children, className }: { to: To; children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex self-start items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TO[to], className)}>
      <span aria-hidden className={cx("h-1.5 w-1.5 rounded-full", PUNT[to])} />
      {children}
    </span>
  );
}

/* --- Botons ------------------------------------------------------------------------------ */
type Variant = "principal" | "secundari" | "fantasma" | "perill";
const VARIANT: Record<Variant, string> = {
  principal: "bg-ruta text-white hover:bg-ruta-fosc disabled:bg-ruta-mig",
  secundari: "bg-superficie text-tinta border border-linia-forta hover:border-tinta-3 hover:bg-paper disabled:text-tinta-3",
  fantasma: "text-ruta hover:bg-ruta-clar disabled:text-tinta-3",
  perill: "bg-superficie text-conflicte border border-conflicte/40 hover:bg-conflicte-clar",
};

type BotoProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; mida?: "sm" | "md"; carregant?: boolean };

export const Boto = forwardRef<HTMLButtonElement, BotoProps>(function Boto({ variant = "secundari", mida = "md", carregant, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || carregant}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-semibold transition-colors disabled:cursor-not-allowed",
        mida === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-sm",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {carregant && <Roda />}
      {children}
    </button>
  );
});

export function BotoEnllac({ href, variant = "secundari", mida = "md", className, children }: { href: string; variant?: Variant; mida?: "sm" | "md"; className?: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-semibold transition-colors",
        mida === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-sm",
        VARIANT[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Roda({ className }: { className?: string }) {
  return <span aria-hidden className={cx("inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

/* --- Panells i capçaleres ---------------------------------------------------------------- */
export function Panell({ children, className, titol, accio, id }: { children: React.ReactNode; className?: string; titol?: React.ReactNode; accio?: React.ReactNode; id?: string }) {
  return (
    <section id={id} className={cx("rounded-[var(--radius-panel)] border border-linia bg-superficie", className)}>
      {(titol || accio) && (
        <header className="flex items-center justify-between gap-4 border-b border-linia px-5 py-3">
          {titol && <h2 className="text-base font-semibold">{titol}</h2>}
          {accio}
        </header>
      )}
      {children}
    </section>
  );
}

export function Capcalera({ titol, subtitol, accions, tornar }: { titol: React.ReactNode; subtitol?: React.ReactNode; accions?: React.ReactNode; tornar?: { href: string; text: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {tornar && (
          <Link href={tornar.href} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-ruta hover:underline">
            <span aria-hidden>‹</span> {tornar.text}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-tinta">{titol}</h1>
        {subtitol && <p className="mt-1.5 text-base text-tinta-2">{subtitol}</p>}
      </div>
      {accions && <div className="flex flex-wrap items-center gap-2">{accions}</div>}
    </header>
  );
}

/* --- Estats de càrrega, buits i errors --------------------------------------------------- */
export function Carregant({ text = "Carregant…" }: { text?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 px-5 py-8 text-sm text-tinta-2">
      <Roda /> {text}
    </div>
  );
}

export function Buit({ titol, children, accio }: { titol: string; children?: React.ReactNode; accio?: React.ReactNode }) {
  return (
    <div className="px-5 py-10">
      <p className="font-semibold">{titol}</p>
      {children && <p className="mt-1 max-w-prose text-sm text-tinta-2">{children}</p>}
      {accio && <div className="mt-4">{accio}</div>}
    </div>
  );
}

export function ErrorCaixa({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className={cx("rounded-[var(--radius-control)] border border-conflicte/30 bg-conflicte-clar px-4 py-3 text-sm text-conflicte", className)}>
      {msg}
    </div>
  );
}

export function Avis({ to = "info", titol, children, className }: { to?: To; titol?: string; children: React.ReactNode; className?: string }) {
  const border: Record<To, string> = {
    valid: "border-valid",
    pendent: "border-pendent",
    conflicte: "border-conflicte",
    info: "border-info",
    neutre: "border-linia-forta",
    ruta: "border-ruta",
  };
  return (
    <div className={cx("border-l-4 bg-superficie px-4 py-3 text-sm", border[to], className)}>
      {titol && <p className="font-semibold text-tinta">{titol}</p>}
      <div className="text-tinta-2">{children}</div>
    </div>
  );
}

/* --- Dades ------------------------------------------------------------------------------- */
export function Dada({ etiqueta, valor, detall }: { etiqueta: string; valor: React.ReactNode; detall?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-tinta-2">{etiqueta}</dt>
      <dd className="tabular mt-0.5 text-lg font-semibold">{valor}</dd>
      {detall && <dd className="text-xs text-tinta-3">{detall}</dd>}
    </div>
  );
}

export function Codi({ children }: { children: React.ReactNode }) {
  return <span className="tabular self-start rounded bg-paper-2 px-1.5 py-px text-[0.85em] font-semibold text-tinta-2">{children}</span>;
}

/* --- Formularis -------------------------------------------------------------------------- */
export function Camp({ etiqueta, ajuda, error, children, obligatori }: { etiqueta: string; ajuda?: string; error?: string; children: (id: string) => React.ReactNode; obligatori?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">
        {etiqueta}
        {obligatori && <span className="ml-1 font-normal text-tinta-3">(obligatori)</span>}
      </label>
      {children(id)}
      {ajuda && !error && <p className="text-xs text-tinta-3">{ajuda}</p>}
      {error && <p className="text-xs font-semibold text-conflicte">{error}</p>}
    </div>
  );
}

export const controlCls =
  "block w-full rounded-[var(--radius-control)] border border-linia-forta bg-superficie px-3 py-2 text-sm text-tinta placeholder:text-tinta-3 focus:border-ruta focus:outline-none focus:ring-2 focus:ring-ruta/20 disabled:bg-paper";

/* --- Diàleg lateral ---------------------------------------------------------------------- */
export function Calaix({ obert, tancar, titol, children, amplada = "max-w-xl" }: { obert: boolean; tancar: () => void; titol: string; children: React.ReactNode; amplada?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const tancarAmbEscape = useEffectEvent(tancar);
  useEffect(() => {
    const calaix = ref.current;
    if (!obert || !calaix) return;
    const prev = document.activeElement as HTMLElement | null;
    const focusInicial = calaix.querySelector<HTMLElement>("[data-autofocus]") ?? calaix;
    focusInicial.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") tancarAmbEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (prev?.isConnected) prev.focus();
    };
  }, [obert]);
  if (!obert) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button aria-label="Tancar" className="absolute inset-0 bg-tinta/30" onClick={tancar} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={titol} className={cx("aparicio relative flex h-full w-full flex-col bg-superficie shadow-[-12px_0_40px_rgba(30,43,56,0.18)] outline-none", amplada)}>
        <header className="flex items-center justify-between border-b border-linia px-6 py-4">
          <h2 className="text-lg font-semibold">{titol}</h2>
          <Boto variant="fantasma" mida="sm" onClick={tancar}>
            Tancar
          </Boto>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/* --- Pestanyes simples ------------------------------------------------------------------- */
export function Pestanyes<T extends string>({ opcions, valor, canviar, etiqueta }: { opcions: { id: T; text: string; compte?: number }[]; valor: T; canviar: (v: T) => void; etiqueta: string }) {
  return (
    <div role="tablist" aria-label={etiqueta} className="flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-linia)] [scrollbar-width:none]">
      {opcions.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={valor === o.id}
          onClick={() => canviar(o.id)}
          className={cx(
            "shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition-colors",
            valor === o.id ? "border-ruta text-ruta" : "border-transparent text-tinta-2 hover:text-tinta",
          )}
        >
          {o.text}
          {o.compte != null && <span className="tabular ml-1.5 text-tinta-3">{o.compte}</span>}
        </button>
      ))}
    </div>
  );
}

/* --- Avís transitori (toast) ------------------------------------------------------------ */
let pushToast: ((t: { text: string; to?: To }) => void) | null = null;
export function avisar(text: string, to: To = "valid") {
  pushToast?.({ text, to });
}

export function Toasts() {
  const [items, setItems] = useState<{ id: number; text: string; to: To }[]>([]);
  useEffect(() => {
    pushToast = ({ text, to = "valid" }) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, text, to }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-5 right-5 z-[60] flex max-w-sm flex-col gap-2">
      {items.map((t) => (
        <div key={t.id} className="aparicio pointer-events-auto rounded-[var(--radius-control)] bg-tinta px-4 py-3 text-sm text-white shadow-lg">
          <span className={cx("mr-2 inline-block h-2 w-2 rounded-full", PUNT[t.to])} aria-hidden />
          {t.text}
        </div>
      ))}
    </div>
  );
}
