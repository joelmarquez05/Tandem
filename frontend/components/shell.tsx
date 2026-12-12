"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiSend, refrescarTot, useApi } from "@/lib/api";
import { dataAmbDia, dataHora, hora } from "@/lib/format";
import { IDENTITATS, setIdentitatActual, useIdentitat } from "@/lib/rol";
import type { EstatGeneral, Notificacio, Rol } from "@/types/api";
import { avisar, Boto, Calaix, controlCls, cx, Toasts } from "./ui";

interface Item {
  href: string;
  text: string;
  rols: Rol[];
  compte?: (e: EstatGeneral) => number;
}

const NAV: { grup: string; items: Item[] }[] = [
  {
    grup: "Seguiment",
    items: [
      { href: "/", text: "Tauler", rols: ["coordinacio", "seccio"] },
      { href: "/participants", text: "Participants", rols: ["coordinacio", "professional"] },
      { href: "/agenda", text: "Agenda", rols: ["coordinacio", "seccio", "professional"] },
    ],
  },
  {
    grup: "Planificació",
    items: [
      { href: "/planificacio", text: "Planificar visites", rols: ["coordinacio"], compte: (e) => e.comptes.propostes_pendents },
      { href: "/incidencies", text: "Incidències", rols: ["coordinacio", "seccio"], compte: (e) => e.comptes.incidencies_obertes },
      { href: "/sollicituds", text: "Sol·licituds", rols: ["coordinacio"], compte: (e) => e.comptes.sollicituds_pendents },
      { href: "/capacitat", text: "Capacitat", rols: ["coordinacio", "seccio"] },
    ],
  },
  {
    grup: "Configuració",
    items: [
      { href: "/recursos", text: "Recursos i disponibilitat", rols: ["coordinacio", "seccio"] },
      { href: "/protocol", text: "Protocol", rols: ["coordinacio", "seccio", "professional"] },
      { href: "/historial", text: "Historial de canvis", rols: ["coordinacio"] },
    ],
  },
  {
    grup: "Visita",
    items: [{ href: "/visita", text: "Registre de visita", rols: ["professional", "coordinacio"] }],
  },
];

function inici(rol: Rol): string {
  if (rol === "participant") return "/portal";
  if (rol === "professional") return "/agenda";
  return "/";
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { identitat } = useIdentitat();
  setIdentitatActual(identitat);
  const pathname = usePathname();
  const router = useRouter();
  const { data: estat } = useApi<EstatGeneral>("/api/estat", { refreshInterval: 8000 });
  const [menu, setMenu] = useState(false);

  // Cada rol té la seva porta d'entrada; el participant només veu el portal.
  useEffect(() => {
    if (identitat.rol === "participant" && !pathname.startsWith("/portal")) router.replace("/portal");
  }, [identitat.rol, pathname, router]);

  if (identitat.rol === "participant") {
    return (
      <>
        <div className="min-h-dvh bg-paper">
          <BarraParticipant />
          {children}
        </div>
        <Toasts />
      </>
    );
  }

  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.rols.includes(identitat.rol)) })).filter((g) => g.items.length);
  const actiu = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a href="#contingut" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-superficie focus:px-3 focus:py-2">
        Saltar al contingut
      </a>
      <aside className={cx("no-print border-r border-linia bg-superficie lg:sticky lg:top-0 lg:block lg:h-dvh lg:overflow-y-auto", menu ? "block" : "hidden")}>
        <div className="px-5 pb-4 pt-5">
          <Link href={inici(identitat.rol)} className="flex items-center gap-2.5" onClick={() => setMenu(false)}>
            <Marca />
            <span className="text-lg font-bold tracking-tight">TrialFlow</span>
          </Link>
          {estat && (
            <p className="mt-3 text-sm leading-snug text-tinta-2">
              {estat.protocol.nom} <span className="text-tinta-3">v{estat.protocol.versio}</span>
            </p>
          )}
        </div>
        <nav aria-label="Navegació principal" className="px-3 pb-6">
          {nav.map((g) => (
            <div key={g.grup} className="mt-4">
              <p className="px-2 pb-1 text-xs font-semibold text-tinta-3">{g.grup}</p>
              <ul>
                {g.items.map((i) => {
                  const n = estat && i.compte ? i.compte(estat) : 0;
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        onClick={() => setMenu(false)}
                        aria-current={actiu(i.href) ? "page" : undefined}
                        className={cx(
                          "flex items-center justify-between rounded-[var(--radius-control)] px-2 py-1.5 text-[0.94rem]",
                          actiu(i.href) ? "bg-ruta-clar font-semibold text-ruta" : "text-tinta hover:bg-paper",
                        )}
                      >
                        {i.text}
                        {n > 0 && <span className="tabular min-w-5 rounded-full bg-ruta px-1.5 text-center text-xs font-semibold leading-5 text-white">{n}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <p className="border-t border-linia px-5 py-4 text-xs leading-relaxed text-tinta-3">
          Prototip amb dades sintètiques. No apte per a decisions clíniques.
        </p>
      </aside>
      <div className="min-w-0">
        <BarraSuperior estat={estat} obrirMenu={() => setMenu((m) => !m)} />
        <main id="contingut" className="mx-auto max-w-[96rem] px-5 pb-16 pt-6 lg:px-8">
          {children}
        </main>
      </div>
      <Toasts />
    </div>
  );
}

function Marca() {
  // Una ruta amb parades: el recorregut del participant pel protocol
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <path d="M3 18 C 8 18, 8 8, 13 8 S 18 18, 23 18" fill="none" stroke="var(--color-ruta)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="3" cy="18" r="2.6" fill="var(--color-ruta)" />
      <circle cx="13" cy="8" r="2.6" fill="white" stroke="var(--color-ruta)" strokeWidth="2" />
      <circle cx="23" cy="18" r="2.6" fill="var(--color-ruta)" />
    </svg>
  );
}

function BarraSuperior({ estat, obrirMenu }: { estat?: EstatGeneral; obrirMenu: () => void }) {
  const { identitat } = useIdentitat();
  const [notif, setNotif] = useState(false);
  const { data: notifs } = useApi<Notificacio[]>("/api/notificacions", { refreshInterval: 10000 });
  const noLlegides = (notifs ?? []).filter((n) => !n.llegida).length;
  return (
    <div className="no-print sticky top-0 z-40 border-b border-linia bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-5 gap-y-2 px-5 py-2.5 lg:px-8">
        <button onClick={obrirMenu} className="rounded px-2 py-1 text-sm font-semibold text-ruta lg:hidden">
          Menú
        </button>
        {estat && <Rellotge simNow={estat.sim_now} />}
        <div className="ml-auto flex items-center gap-3">
          <button onClick={() => setNotif(true)} className="relative rounded-[var(--radius-control)] px-2.5 py-1.5 text-sm font-semibold text-tinta hover:bg-superficie">
            Avisos
            {noLlegides > 0 && <span className="tabular ml-1.5 rounded-full bg-conflicte px-1.5 text-xs text-white">{noLlegides}</span>}
          </button>
          <SelectorRol />
        </div>
      </div>
      <Calaix obert={notif} tancar={() => setNotif(false)} titol={`Avisos per a ${identitat.seccio && identitat.rol === "seccio" ? identitat.seccio : identitat.nom}`}>
        <LlistaNotificacions items={notifs ?? []} />
      </Calaix>
    </div>
  );
}

export function LlistaNotificacions({ items }: { items: Notificacio[] }) {
  if (!items.length) return <p className="text-sm text-tinta-2">No hi ha cap avís.</p>;
  return (
    <ul className="divide-y divide-linia">
      {items.map((n) => (
        <li key={n.id} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <p className={cx("font-semibold", n.llegida && "text-tinta-2")}>{n.titol}</p>
            {!n.llegida && (
              <button
                className="shrink-0 text-xs font-semibold text-ruta hover:underline"
                onClick={async () => {
                  await apiSend("POST", `/api/notificacions/${n.id}/llegida`);
                  refrescarTot();
                }}
              >
                Marcar com a llegit
              </button>
            )}
          </div>
          <p className="mt-0.5 text-sm text-tinta-2">{n.cos}</p>
          <p className="mt-1 text-xs text-tinta-3">
            {dataHora(n.at)} · {n.destinatari} · {n.canal}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Rellotge({ simNow }: { simNow: string }) {
  const { identitat } = useIdentitat();
  const [obert, setObert] = useState(false);
  const [valor, setValor] = useState(simNow);
  const [desant, setDesant] = useState(false);
  const pot = identitat.rol === "coordinacio";
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="hidden whitespace-nowrap text-tinta-2 sm:inline">Data de simulació</span>
      {!obert ? (
        <button
          disabled={!pot}
          onClick={() => {
            setValor(simNow);
            setObert(true);
          }}
          className={cx("tabular rounded-[var(--radius-control)] px-2 py-1 font-semibold", pot && "hover:bg-superficie")}
          title={pot ? "Canviar la data de simulació" : undefined}
        >
          {dataAmbDia(simNow, true)}, {hora(simNow)}
        </button>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setDesant(true);
            try {
              await apiSend("POST", "/api/simulacio/rellotge", { at: valor });
              await refrescarTot();
              avisar("Data de simulació actualitzada");
              setObert(false);
            } catch (err) {
              avisar(err instanceof Error ? err.message : "No s'ha pogut canviar la data", "conflicte");
            } finally {
              setDesant(false);
            }
          }}
        >
          <input type="datetime-local" step={300} value={valor} onChange={(e) => setValor(e.target.value)} className={cx(controlCls, "w-auto! py-1.5")} aria-label="Nova data de simulació" />
          <Boto mida="sm" variant="principal" carregant={desant}>
            Aplicar
          </Boto>
          <Boto mida="sm" variant="fantasma" type="button" onClick={() => setObert(false)}>
            Cancel·lar
          </Boto>
        </form>
      )}
    </div>
  );
}

function SelectorRol() {
  const { identitat, canviar } = useIdentitat();
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="hidden whitespace-nowrap text-tinta-2 sm:inline">Veure com a</span>
      <select
        value={identitat.id}
        onChange={(e) => {
          const nova = IDENTITATS.find((i) => i.id === e.target.value)!;
          setIdentitatActual(nova);
          canviar(nova.id);
          router.push(inici(nova.rol));
          refrescarTot();
        }}
        aria-label="Veure com a"
        className={cx(controlCls, "w-auto! max-w-[11rem] py-1.5 font-semibold sm:max-w-none")}
      >
        {IDENTITATS.map((i) => (
          <option key={i.id} value={i.id}>
            {i.nom}
          </option>
        ))}
      </select>
    </label>
  );
}

function BarraParticipant() {
  return (
    <div className="no-print border-b border-linia bg-superficie">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <span className="flex items-center gap-2.5">
          <Marca />
          <span className="text-lg font-bold">Les meves visites</span>
        </span>
        <SelectorRol />
      </div>
    </div>
  );
}
