"use client";

import {
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Ellipsis,
  History,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { Copilot, type PerfilCopilot } from "@/features/copilot";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiSend, buidarMemoria, refrescarTot, useApi } from "@/lib/api";
import { triarAssaig, useAssaigActual, useAssaigs, useEstudiTriat } from "@/lib/assaigs";
import { dataAmbDia, hora, mesCurt, parseData } from "@/lib/format";
import { useAcces, useIdentitat } from "@/lib/rol";
import { esborrarSessio, motiuSortida } from "@/lib/sessio";
import type { EstatGeneral, Rol } from "@/types/api";
import { ImatgeAssaig } from "./imatges";
import { ConfiguracioDemo, obrirConfiguracioDemo, onClicLogoOcult } from "./demo-settings";
import { avisar, Boto, Calaix, controlCls, cx, Toasts } from "./ui";

interface Item {
  href: string;
  text: string;
  icona: typeof LayoutGrid;
  rols: Rol[];
  compte?: (e: EstatGeneral) => number;
}

// Pocs apartats: la planificació aplega propostes, incidències i sol·licituds,
// i els recursos inclouen la capacitat.
const NAV: Item[] = [
  { href: "/", text: "Tauler", icona: LayoutGrid, rols: ["coordinacio", "seccio"] },
  { href: "/participants", text: "Participants", icona: Users, rols: ["coordinacio", "professional"] },
  { href: "/agenda", text: "Agenda", icona: CalendarDays, rols: ["coordinacio", "seccio", "professional"] },
  {
    href: "/planificacio",
    text: "Planificació",
    icona: CalendarPlus,
    rols: ["coordinacio", "seccio"],
    compte: (e) => e.comptes.decisions_pendents,
  },
  { href: "/recursos", text: "Recursos", icona: Layers, rols: ["coordinacio", "seccio"] },
  { href: "/visita", text: "Visita", icona: ClipboardList, rols: ["professional", "coordinacio"] },
  { href: "/protocol", text: "Protocol", icona: BookOpen, rols: ["coordinacio", "seccio", "professional"] },
  { href: "/historial", text: "Historial", icona: History, rols: ["coordinacio"] },
];

/** Apartats que caben a la barra; la resta van a «Més». */
const A_LA_BARRA = 5;

const ENTRAR = "/entrar";
const ASSAIGS = "/assaigs";

export function inici(rol: Rol): string {
  if (rol === "participant") return "/portal";
  if (rol === "professional") return "/agenda";
  return "/";
}

/** Ruta a la qual tornar després d'iniciar la sessió o de triar l'assaig (només rutes internes). */
export function desti(): string | null {
  const t = new URLSearchParams(window.location.search).get("tornar");
  return t && t.startsWith("/") && !t.startsWith("//") && !t.startsWith(ENTRAR) && !t.startsWith(ASSAIGS)
    ? t
    : null;
}

function perfil(rol: Rol): PerfilCopilot {
  if (rol === "coordinacio") return "coordinacio";
  return rol === "participant" ? "participant" : "equip";
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { estat, identitat } = useAcces();
  const pathname = usePathname();
  const router = useRouter();
  const study = useEstudiTriat();
  const aEntrar = pathname === ENTRAR;
  const aAssaigs = pathname === ASSAIGS;
  const personal = identitat && identitat.rol !== "participant";
  // El personal tria primer l'assaig; el participant només en té un.
  const calTriar = estat === "autenticat" && personal && !study && !aAssaigs;

  useEffect(() => {
    if (estat === "anonim" && !aEntrar) {
      // Si la sessió ha caducat es torna al mateix lloc; si s'ha tancat, es comença de nou.
      const tornar =
        pathname === "/" || pathname === ASSAIGS || motiuSortida() === "tancada"
          ? ""
          : `?tornar=${encodeURIComponent(pathname + window.location.search)}`;
      router.replace(ENTRAR + tornar);
      return;
    }
    if (estat !== "autenticat" || !identitat) return;
    if (aEntrar) {
      const t = desti();
      if (personal && !study) router.replace(ASSAIGS + (t ? `?tornar=${encodeURIComponent(t)}` : ""));
      else router.replace(t ?? inici(identitat.rol));
    } else if (calTriar) {
      const t = pathname === "/" ? "" : `?tornar=${encodeURIComponent(pathname + window.location.search)}`;
      router.replace(ASSAIGS + t);
    } else if (aAssaigs && !personal) {
      router.replace(inici(identitat.rol));
    }
  }, [estat, aEntrar, aAssaigs, calTriar, personal, study, identitat, pathname, router]);

  if (estat === "anonim" && aEntrar) {
    return (
      <>
        {children}
        <Toasts />
      </>
    );
  }
  if (estat !== "autenticat" || aEntrar || calTriar || (aAssaigs && !personal)) {
    return <div className="min-h-dvh bg-paper" aria-busy="true" />;
  }
  const esCoord = identitat?.rol === "coordinacio";

  return (
    <>
      {aAssaigs ? (
        <>
          {children}
          <Toasts />
        </>
      ) : (
        <StudyShell key={study}>{children}</StudyShell>
      )}
      {esCoord && <ConfiguracioDemo />}
    </>
  );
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

/** Botó per tancar la sessió. Als mòbils només mostra la icona. */
export function BotoSortir({ className }: { className?: string }) {
  const [sortint, setSortint] = useState(false);
  return (
    <button
      className={cx("logout", className)}
      disabled={sortint}
      aria-label="Tanca la sessió"
      onClick={async () => {
        setSortint(true);
        await tancarSessio();
      }}
    >
      <LogOut size={17} aria-hidden="true" />
      <span>{sortint ? "Tancant…" : "Tanca la sessió"}</span>
    </button>
  );
}

function useCopilot() {
  const [obert, setObert] = useState(false);
  const tancar = useCallback(() => setObert(false), []);
  useEffect(() => {
    const obrir = () => setObert(true);
    window.addEventListener("tandem:copilot", obrir);
    return () => window.removeEventListener("tandem:copilot", obrir);
  }, []);
  return { obert, obrir: () => setObert(true), tancar };
}

function StudyShell({ children }: { children: React.ReactNode }) {
  const { identitat } = useIdentitat();
  const pathname = usePathname();
  const router = useRouter();
  const participant = identitat.rol === "participant";
  const { data: estat } = useApi<EstatGeneral>(participant ? null : "/api/estat", { refreshInterval: 8000 });
  const [menu, setMenu] = useState(false);
  const chat = useCopilot();
  const assaig = useAssaigActual(!participant);

  // Cada rol té la seva porta d'entrada; el participant només veu el portal.
  useEffect(() => {
    if (participant && !pathname.startsWith("/portal")) router.replace("/portal");
  }, [participant, pathname, router]);

  if (participant) {
    return (
      <>
        <div className="min-h-dvh bg-paper">
          <BarraParticipant obrirAjuda={chat.obrir} />
          {pathname.startsWith("/portal") && children}
        </div>
        <Copilot open={chat.obert} close={chat.tancar} study="Les meves visites" path={pathname} perfil="participant" />
        <Toasts />
      </>
    );
  }

  const items = NAV.filter((i) => i.rols.includes(identitat.rol));
  const actiu = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const barra = items.length > A_LA_BARRA + 1 ? items.slice(0, A_LA_BARRA) : items;
  const seleccionat = items.find((i) => actiu(i.href));

  return (
    <div className="min-h-dvh">
      <a href="#contingut" className="sr-only focus:not-sr-only">
        Salta al contingut
      </a>
      <div className="no-print topframe">
        <div className="tandem-bar">
          <div className="bar-brand">
            <Link
              href={inici(identitat.rol)}
              aria-label="Tàndem, inici"
              className="tandem-logo"
              onClick={(e) => onClicLogoOcult(e, identitat.rol === "coordinacio")}
            >
              <Marca decoratiu />
            </Link>
            <span className="brand-sep" aria-hidden="true">
              /
            </span>
            <SelectorAssaig />
          </div>
          <nav className="desktop-nav" aria-label="Navegació principal">
            {barra.map((item) => {
              const count = estat && item.compte ? item.compte(estat) : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={actiu(item.href) ? "page" : undefined}
                  className="navlink"
                >
                  <item.icona size={17} aria-hidden="true" />
                  {item.text}
                  {count > 0 && <b aria-label={`${count} per decidir`}>{count}</b>}
                </Link>
              );
            })}
            {barra.length < items.length && (
              <button
                className="navlink"
                aria-current={seleccionat && !barra.includes(seleccionat) ? "page" : undefined}
                onClick={() => setMenu(true)}
              >
                <Ellipsis size={18} aria-hidden="true" />
                Més
              </button>
            )}
          </nav>
          <div className="bar-buttons">
            {estat && <Rellotge estat={estat} />}
            <button className="ai-toggle" onClick={chat.obrir}>
              <Sparkles size={17} aria-hidden="true" />
              Flow AI
            </button>
            <BotoSortir />
            <button className="mobile-nav" aria-label="Obre la navegació" onClick={() => setMenu(true)}>
              <Menu size={21} />
            </button>
          </div>
        </div>
      </div>
      <Calaix obert={menu} tancar={() => setMenu(false)} titol="Navegació" amplada="max-w-sm">
        <div className="flex min-h-full flex-col justify-between gap-6">
          <nav aria-label="Tots els apartats" className="grid gap-1">
            {items.map((i) => (
              <Link
                className="navlink"
                onClick={() => setMenu(false)}
                key={i.href}
                href={i.href}
                aria-current={actiu(i.href) ? "page" : undefined}
              >
                <i.icona size={17} aria-hidden="true" />
                {i.text}
              </Link>
            ))}
            <Link className="navlink mt-3" href={ASSAIGS} onClick={() => setMenu(false)}>
              <ArrowLeftRight size={17} aria-hidden="true" />
              Canvia d&apos;assaig
            </Link>
          </nav>

          {identitat.rol === "coordinacio" && (
            <div className="border-t border-linia pt-4">
              <button
                type="button"
                className="navlink w-full text-tinta-2 hover:bg-paper-2 hover:text-tinta"
                onClick={() => {
                  setMenu(false);
                  obrirConfiguracioDemo();
                }}
              >
                <RotateCcw size={17} aria-hidden="true" />
                Reinicia la demo
              </button>
            </div>
          )}
        </div>
      </Calaix>
      <main id="contingut" className="mx-auto max-w-[96rem] px-4 pb-14 pt-5 md:px-7 lg:px-10">
        {children}
      </main>
      <Copilot
        key={pathname}
        open={chat.obert}
        close={chat.tancar}
        study={assaig?.nom ?? estat?.protocol.nom ?? ""}
        path={pathname}
        perfil={perfil(identitat.rol)}
      />
      <Toasts />
    </div>
  );
}

/** Selector d'assaig integrat al costat del logotip, sense duplicar la capçalera. */
function SelectorAssaig() {
  const { assaigs } = useAssaigs();
  const actual = useAssaigActual();
  const [obert, setObert] = useState(false);

  if (!actual) return <span className="study-switcher study-switcher-buit" aria-hidden="true" />;

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        className="study-switcher"
        aria-haspopup="menu"
        aria-expanded={obert}
        onClick={() => setObert((v) => !v)}
        title={`${actual.nom} · ${actual.origen}, protocol ${actual.versio}`}
      >
        <span className="truncate">{actual.nom}</span>
        <ChevronDown size={15} aria-hidden="true" className={cx("shrink-0 text-tinta-2 transition-transform", obert && "rotate-180")} />
      </button>

      {obert && (
        <>
          <button aria-label="Tanca el selector d'assaigs" className="fixed inset-0 z-30 cursor-default" onClick={() => setObert(false)} />
          <div
            role="menu"
            aria-label="Assaigs disponibles"
            className="study-popover"
            onKeyDown={(e) => {
              if (e.key === "Escape") setObert(false);
            }}
          >
            <p className="study-popover-titol">Assaigs disponibles</p>
            <div className="grid gap-1">
              {assaigs?.map((a) => {
                const esActual = a.id === actual.id;
                const n = a.participants.length;
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={esActual}
                    className="study-option"
                    onClick={() => {
                      setObert(false);
                      if (!esActual) triarAssaig(a.id);
                    }}
                  >
                    <span className="study-option-img">
                      <ImatgeAssaig id={a.id} nom={a.nom} to={a.tone} imatge={a.imatge} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-bold text-tinta">{a.nom}</strong>
                      <small className="block truncate text-xs text-tinta-2">
                        {a.origen} · {n} {n === 1 ? "participant" : "participants"}
                      </small>
                    </span>
                    {esActual && <Check size={16} aria-hidden="true" className="shrink-0 text-ruta" />}
                  </button>
                );
              })}
            </div>
            <Link href={ASSAIGS} role="menuitem" className="study-popover-tots" onClick={() => setObert(false)}>
              <ArrowLeftRight size={15} aria-hidden="true" />
              <span>Tots els assaigs</span>
            </Link>
          </div>
        </>
      )}
    </div>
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

function dataSimulacioCurta(iso: string): string {
  const d = parseData(iso);
  return `${d.getUTCDate()} ${mesCurt(d.getUTCMonth())} ${d.getUTCFullYear()}`;
}

/** Data de la simulació. Coordinació la pot canviar i pot tornar a un estat desat. */
function Rellotge({ estat }: { estat: EstatGeneral }) {
  const { identitat } = useIdentitat();
  const [obert, setObert] = useState(false);
  const [valor, setValor] = useState(estat.sim_now);
  const [fent, setFent] = useState<string | null>(null);
  const pot = identitat.rol === "coordinacio";

  async function fer(clau: string, accio: () => Promise<unknown>, ok: string) {
    setFent(clau);
    try {
      await accio();
      await refrescarTot();
      avisar(ok);
      setObert(false);
    } catch (err) {
      avisar(err instanceof Error ? err.message : "No s'ha pogut completar l'acció", "conflicte");
    } finally {
      setFent(null);
    }
  }

  return (
    <div className="relative">
      <button
        disabled={!pot}
        aria-expanded={pot ? obert : undefined}
        onClick={() => {
          setValor(estat.sim_now);
          setObert(!obert);
        }}
        className="simulation-clock"
        title={`Simulació: ${dataAmbDia(estat.sim_now, true)}, ${hora(estat.sim_now)}`}
      >
        <Clock size={15} aria-hidden="true" className="shrink-0 text-tinta-2" />
        <span className="tabular">{dataSimulacioCurta(estat.sim_now)}</span>
      </button>
      {obert && (
        <>
          <button aria-label="Tanca la simulació" className="fixed inset-0 z-30 cursor-default" onClick={() => setObert(false)} />
          <div
            className="simulation-panel"
            onKeyDown={(e) => {
              if (e.key === "Escape") setObert(false);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fer("data", () => apiSend("POST", "/api/simulacio/rellotge", { at: valor }), "Data de simulació actualitzada");
              }}
            >
              <label htmlFor="data-simulacio" className="mb-1.5 block text-sm font-semibold">
                Data i hora de la simulació
              </label>
              <div className="flex gap-2">
                <input
                  id="data-simulacio"
                  type="datetime-local"
                  step={300}
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  className={cx(controlCls, "min-w-0 flex-1 py-1.5")}
                />
                <Boto mida="sm" variant="principal" carregant={fent === "data"}>
                  Aplica
                </Boto>
              </div>
            </form>
            <div className="mt-4 border-t border-linia pt-4">
              <p className="text-sm text-tinta-2">
                Els escenaris del repte són independents. Abans de provar-ne un altre, torna al pla validat.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Boto
                  mida="sm"
                  disabled={!estat.instantanies.pla_validat}
                  carregant={fent === "pla_validat"}
                  onClick={() =>
                    fer("pla_validat", () => apiSend("POST", "/api/simulacio/restablir", { instantania: "pla_validat" }), "Has tornat al pla validat")
                  }
                >
                  Torna al pla validat
                </Boto>
                <Boto
                  mida="sm"
                  variant="fantasma"
                  carregant={fent === "inicial"}
                  onClick={() =>
                    fer("inicial", () => apiSend("POST", "/api/simulacio/restablir", { instantania: "inicial" }), "Has tornat a les dades inicials")
                  }
                >
                  Torna a les dades inicials
                </Boto>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function BarraParticipant({ obrirAjuda }: { obrirAjuda: () => void }) {
  return (
    <div className="no-print border-b border-linia bg-superficie">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <span className="flex items-center gap-3">
          <span className="tandem-logo tandem-logo-compact">
            <Marca />
          </span>
          <span aria-hidden="true" className="hidden h-5 w-px bg-linia-forta/70 sm:block" />
          <span className="hidden text-base font-bold text-tinta-2 sm:inline">Les meves visites</span>
        </span>
        <span className="flex items-center gap-2">
          <button className="ai-toggle" onClick={obrirAjuda}>
            <Sparkles size={17} aria-hidden="true" />
            Tens dubtes?
          </button>
          <BotoSortir />
        </span>
      </div>
    </div>
  );
}
