"use client";

import {
  Activity,
  ClipboardList,
  BookOpen,
  ChartColumn,
  LayoutGrid,
  Users,
  CalendarDays,
  CalendarPlus,
  TriangleAlert,
  Bell,
  Ellipsis,
  Sparkles,
  Menu,
  ChevronDown,
  Layers,
  LogOut,
} from "lucide-react";
import { Copilot } from "@/features/copilot";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { estudiActual, apiSend, buidarMemoria, refrescarTot, useApi } from "@/lib/api";
import { dataAmbDia, dataHora, hora } from "@/lib/format";
import { useAcces, useIdentitat } from "@/lib/rol";
import { esborrarSessio, inicials, motiuSortida, sessioActual } from "@/lib/sessio";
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
      {
        href: "/participants",
        text: "Participants",
        rols: ["coordinacio", "professional"],
      },
      {
        href: "/agenda",
        text: "Agenda",
        rols: ["coordinacio", "seccio", "professional"],
      },
    ],
  },
  {
    grup: "Planificació",
    items: [
      {
        href: "/planificacio",
        text: "Planificar visites",
        rols: ["coordinacio"],
        compte: (e) => e.comptes.propostes_pendents,
      },
      {
        href: "/incidencies",
        text: "Incidències",
        rols: ["coordinacio", "seccio"],
        compte: (e) => e.comptes.incidencies_obertes,
      },
      {
        href: "/sollicituds",
        text: "Sol·licituds",
        rols: ["coordinacio"],
        compte: (e) => e.comptes.sollicituds_pendents,
      },
      {
        href: "/capacitat",
        text: "Capacitat",
        rols: ["coordinacio", "seccio"],
      },
    ],
  },
  {
    grup: "Configuració",
    items: [
      {
        href: "/recursos",
        text: "Recursos i disponibilitat",
        rols: ["coordinacio", "seccio"],
      },
      {
        href: "/protocol",
        text: "Protocol",
        rols: ["coordinacio", "seccio", "professional"],
      },
      {
        href: "/historial",
        text: "Historial de canvis",
        rols: ["coordinacio"],
      },
    ],
  },
  {
    grup: "Visita",
    items: [
      {
        href: "/visita",
        text: "Registre de visita",
        rols: ["professional", "coordinacio"],
      },
    ],
  },
];

function inici(rol: Rol): string {
  if (rol === "participant") return "/portal";
  if (rol === "professional") return "/agenda";
  return "/";
}

function subscribeStudy(change: () => void) {
  window.addEventListener("tandem:study", change);
  return () => window.removeEventListener("tandem:study", change);
}
const ENTRAR = "/entrar";

/** Ruta a la qual tornar després d'iniciar la sessió (només rutes internes). */
function desti(): string | null {
  const t = new URLSearchParams(window.location.search).get("tornar");
  return t && t.startsWith("/") && !t.startsWith("//") && !t.startsWith(ENTRAR) ? t : null;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { estat, identitat } = useAcces();
  const pathname = usePathname();
  const router = useRouter();
  const study = useSyncExternalStore(subscribeStudy, estudiActual, () => "");
  const aEntrar = pathname === ENTRAR;

  // Sense sessió només es pot veure la pantalla d'accés; amb sessió, no cal tornar-hi.
  useEffect(() => {
    if (estat === "anonim" && !aEntrar) {
      // Si la sessió ha caducat es torna al mateix lloc; si s'ha tancat, es comença de nou.
      const tornar =
        pathname === "/" || motiuSortida() === "tancada"
          ? ""
          : `?tornar=${encodeURIComponent(pathname + window.location.search)}`;
      router.replace(ENTRAR + tornar);
    }
    if (estat === "autenticat" && aEntrar && identitat) {
      router.replace(desti() ?? inici(identitat.rol));
    }
  }, [estat, aEntrar, identitat, pathname, router]);

  if (estat === "anonim" && aEntrar) {
    return (
      <>
        {children}
        <Toasts />
      </>
    );
  }
  if (estat !== "autenticat" || aEntrar) {
    return <div className="min-h-dvh bg-paper" aria-busy="true" />;
  }
  return <StudyShell key={study}>{children}</StudyShell>;
}

/** Tanca la sessió al servidor i al navegador. */
async function tancarSessio() {
  try {
    await apiSend("POST", "/api/auth/sortir");
  } catch {
    /* si el servidor no respon, la sessió es tanca igualment al navegador */
  }
  await buidarMemoria();
  esborrarSessio("tancada");
}

function StudyShell({ children }: { children: React.ReactNode }) {
  const { identitat } = useIdentitat();
  const pathname = usePathname();
  const router = useRouter();
  const { data: estat } = useApi<EstatGeneral>(
    identitat.rol === "participant" ? null : "/api/estat",
    { refreshInterval: 8000 },
  );
  const [menu, setMenu] = useState(false);
  const [chat, setChat] = useState(false);
  const closeChat = useCallback(() => setChat(false), []);
  useEffect(() => {
    const open = () => setChat(true);
    window.addEventListener("tandem:copilot", open);
    return () => window.removeEventListener("tandem:copilot", open);
  }, []);
  const coord = identitat.rol === "coordinacio";

  // Cada rol té la seva porta d'entrada; el participant només veu el portal.
  useEffect(() => {
    if (identitat.rol === "participant" && !pathname.startsWith("/portal"))
      router.replace("/portal");
  }, [identitat.rol, pathname, router]);

  if (identitat.rol === "participant") {
    return (
      <>
        <div className="min-h-dvh bg-paper">
          <BarraParticipant />
          {pathname.startsWith("/portal") && children}
        </div>
        <Toasts />
      </>
    );
  }

  const nav = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.rols.includes(identitat.rol)),
  })).filter((g) => g.items.length);
  const actiu = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const all = nav.flatMap((g) => g.items);
  const icons: Record<string, typeof LayoutGrid> = {
    "/": LayoutGrid,
    "/participants": Users,
    "/agenda": CalendarDays,
    "/planificacio": CalendarPlus,
    "/incidencies": TriangleAlert,
    "/capacitat": ChartColumn,
    "/recursos": Layers,
    "/protocol": BookOpen,
    "/visita": ClipboardList,
  };
  const mainItems = all.slice(0, 5);
  const mainLinks = mainItems.map((item) => {
    const Icon = icons[item.href] || LayoutGrid;
    const count = estat && item.compte ? item.compte(estat) : 0;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={actiu(item.href) ? "page" : undefined}
        className="navlink"
      >
        <Icon size={17} />
        {item.href === "/planificacio" ? "Planificació" : item.text}
        {count > 0 && <b>{count}</b>}
      </Link>
    );
  });
  const selected = all.find((i) => actiu(i.href));
  return (
    <div className="min-h-dvh">
      <a href="#contingut" className="sr-only focus:not-sr-only">
        Salta al contingut
      </a>
      <div className="no-print topframe">
        <div className="tandem-bar">
          <Link
            href={inici(identitat.rol)}
            aria-label="Tàndem, inici"
            className="tandem-logo"
          >
            <Marca decoratiu />
          </Link>
          <nav className="desktop-nav" aria-label="Navegació principal">
            {mainLinks}
            {all.length > 5 && (
              <button
                className="navlink"
                aria-current={
                  selected && !mainItems.includes(selected) ? "page" : undefined
                }
                onClick={() => setMenu(true)}
              >
                <Ellipsis size={18} />
                Més
              </button>
            )}
          </nav>
          <div className="bar-buttons">
            <Avisos />
            {coord && (
              <button className="ai-toggle" onClick={() => setChat(true)}>
                <Sparkles size={17} />
                Flow AI
              </button>
            )}
            <button
              className="mobile-nav"
              aria-label="Obre la navegació"
              onClick={() => setMenu(true)}
            >
              <Menu size={21} />
            </button>
          </div>
        </div>
        <div className="tandem-context">
          <SelectorEstudi estat={estat} />
          {estat && <Rellotge simNow={estat.sim_now} />}
          <div className="role-control">
            <MenuUsuari />
          </div>
        </div>
      </div>
      <Calaix
        obert={menu}
        tancar={() => setMenu(false)}
        titol="Navegació"
        amplada="max-w-sm"
      >
        {nav.map((g) => (
          <section key={g.grup} className="mb-5">
            <h3 className="mb-2 text-sm text-tinta-3">{g.grup}</h3>
            {g.items.map((i) => (
              <Link
                className="navlink"
                onClick={() => setMenu(false)}
                key={i.href}
                href={i.href}
                aria-current={actiu(i.href) ? "page" : undefined}
              >
                {i.text}
              </Link>
            ))}
          </section>
        ))}
      </Calaix>
      <main
        key={estudiActual() + identitat.id}
        id="contingut"
        className="mx-auto max-w-[96rem] px-4 pb-14 pt-5 md:px-7 lg:px-10"
      >
        {children}
      </main>
      {coord && (
        <Copilot
          key={pathname + estudiActual()}
          open={chat}
          close={closeChat}
          study={estat?.protocol.nom || ""}
          path={pathname}
        />
      )}
      <Toasts />
    </div>
  );
}

type Estudi = { id: string; nom: string; origen: string };

function SelectorEstudi({ estat }: { estat?: EstatGeneral }) {
  const { data } = useApi<Estudi[]>("/api/cataleg");
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const { identitat } = useIdentitat();
  const current = estat?.protocol.study_id || estudiActual() || data?.[0]?.id;
  function choose(id: string) {
    setOpen(false);
    if (id === current) return;
    sessionStorage.setItem("tandem.estudi", id);
    window.dispatchEvent(new Event("tandem:study"));
    const home = inici(identitat.rol);
    if (pathname !== home) router.replace(home);
  }
  return (
    <>
      <div className="study-tabs" aria-label="Assaigs disponibles">
        {data?.map((s) => (
          <button
            key={s.id}
            aria-pressed={current === s.id}
            title={s.origen}
            onClick={() => choose(s.id)}
          >
            {s.nom}
          </button>
        ))}
      </div>
      <div className="study-select">
        <button
          aria-expanded={open}
          aria-label="Canvia d’assaig"
          onClick={() => setOpen(!open)}
        >
          <Layers size={17} />
          {estat?.protocol.nom || "Assaigs"}
          <span>{data?.length}</span>
          <ChevronDown size={16} />
        </button>
        {open && (
          <>
            <button
              aria-label="Tanca els assaigs"
              className="fixed inset-0 z-30"
              onClick={() => setOpen(false)}
            />
            <div
              className="study-list"
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
            >
              <h3 className="p-3 text-sm text-tinta-2">Assaigs disponibles</h3>
              {data?.map((s) => (
                <button
                  key={s.id}
                  aria-pressed={current === s.id}
                  onClick={() => {
                    choose(s.id);
                  }}
                >
                  <span>
                    {s.nom}
                    <small>{s.origen}</small>
                  </span>
                  {current === s.id && <Activity size={18} />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Marca({ decoratiu = false }: { decoratiu?: boolean }) {
  return (
    <Image
      src="/tandem-logo.png"
      alt={decoratiu ? "" : "Tàndem"}
      aria-hidden={decoratiu || undefined}
      width={611}
      height={192}
      priority
      unoptimized
    />
  );
}

function Avisos() {
  const { identitat } = useIdentitat();
  const [notif, setNotif] = useState(false);
  const { data: notifs } = useApi<Notificacio[]>("/api/notificacions", {
    refreshInterval: 10000,
  });
  const count = notifs?.filter((n) => !n.llegida).length || 0;
  return (
    <>
      <button
        className="bell"
        aria-label={`Avisos (${count} per llegir)`}
        onClick={() => setNotif(true)}
      >
        <Bell size={18} />
        {count > 0 && <span />}
      </button>
      <Calaix
        obert={notif}
        tancar={() => setNotif(false)}
        titol={`Avisos per a ${identitat.seccio || identitat.nom}`}
      >
        <LlistaNotificacions items={notifs ?? []} />
      </Calaix>
    </>
  );
}

export function LlistaNotificacions({ items }: { items: Notificacio[] }) {
  if (!items.length)
    return <p className="text-sm text-tinta-2">No hi ha cap avís.</p>;
  return (
    <ul className="divide-y divide-linia">
      {items.map((n) => (
        <li key={n.id} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <p className={cx("font-semibold", n.llegida && "text-tinta-2")}>
              {n.titol}
            </p>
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
    <div className="simulation-clock flex items-center gap-2 text-sm">
      <span className="hidden whitespace-nowrap text-tinta-2 sm:inline">
        Simulació
      </span>
      {!obert ? (
        <button
          disabled={!pot}
          onClick={() => {
            setValor(simNow);
            setObert(true);
          }}
          className={cx(
            "tabular rounded-[var(--radius-control)] px-2 py-1 font-semibold",
            pot && "hover:bg-superficie",
          )}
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
              avisar(
                err instanceof Error
                  ? err.message
                  : "No s'ha pogut canviar la data",
                "conflicte",
              );
            } finally {
              setDesant(false);
            }
          }}
        >
          <input
            type="datetime-local"
            step={300}
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            className={cx(controlCls, "w-auto! py-1.5")}
            aria-label="Nova data de simulació"
          />
          <Boto mida="sm" variant="principal" carregant={desant}>
            Aplicar
          </Boto>
          <Boto
            mida="sm"
            variant="fantasma"
            type="button"
            onClick={() => setObert(false)}
          >
            Cancel·lar
          </Boto>
        </form>
      )}
    </div>
  );
}

function MenuUsuari() {
  const { identitat } = useIdentitat();
  const [open, setOpen] = useState(false);
  const [sortint, setSortint] = useState(false);
  const usuari = sessioActual()?.usuari.usuari;
  return (
    <div className="user-menu">
      <button aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <span className="user-avatar" aria-hidden="true">
          {inicials(identitat.nom, identitat.participant_id)}
        </span>
        <span className="user-name">{identitat.nom}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <>
          <button aria-label="Tanca el menú" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div
            className="user-panel"
            role="menu"
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
          >
            <div className="px-3 pb-3 pt-2">
              <p className="font-bold">{identitat.nom}</p>
              <p className="text-sm text-tinta-2">{identitat.descripcio}</p>
              {usuari && <p className="mt-1 text-xs text-tinta-3">Usuari {usuari}</p>}
            </div>
            <button
              role="menuitem"
              disabled={sortint}
              onClick={async () => {
                setSortint(true);
                await tancarSessio();
              }}
            >
              <LogOut size={17} aria-hidden="true" />
              {sortint ? "Tancant la sessió…" : "Tanca la sessió"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function BarraParticipant() {
  return (
    <div className="no-print border-b border-linia bg-superficie">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <span className="flex items-center gap-3">
          <span className="tandem-logo tandem-logo-compact">
            <Marca />
          </span>
          <span aria-hidden="true" className="h-5 w-px bg-linia-forta/70" />
          <span className="text-base font-bold text-tinta-2">
            Les meves visites
          </span>
        </span>
        <MenuUsuari />
      </div>
    </div>
  );
}
