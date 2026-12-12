"use client";

import { RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { avisar, Avis, Boto, Calaix, Codi, ErrorCaixa, Estat } from "@/components/ui";
import { Progres } from "@/features/planificacio/comu";
import { apiSend, buidarMemoria, refrescarTot, useApi } from "@/lib/api";
import { oblidarAssaig } from "@/lib/assaigs";

export const DEMO_SETTINGS_EVENT = "tandem:demo-settings";

interface EstatDemo {
  estat: "llest" | "preparant" | "pendent";
  preparada: boolean;
  proposta_id: string | null;
  progres: { fet: number; total: number } | null;
  estudi: string;
}

interface RespostaDemo {
  estat: "llest" | "preparant";
  mode: "demo" | "inicial";
  instantani: boolean;
  proposta_id: string | null;
  progres?: { fet: number; total: number } | null;
  estudi: string;
}

const clicsLogo: number[] = [];

export function obrirConfiguracioDemo() {
  window.dispatchEvent(new Event(DEMO_SETTINGS_EVENT));
}

/**
 * Permet obrir la configuració oculta fent Alt+clic o 5 clics seguits
 * sobre el logotip de Tàndem sense alterar la navegació normal.
 */
export function onClicLogoOcult(e: React.MouseEvent, actiu: boolean) {
  if (!actiu) return;
  if (e.altKey) {
    e.preventDefault();
    clicsLogo.length = 0;
    obrirConfiguracioDemo();
    return;
  }
  const ara = Date.now();
  while (clicsLogo.length && ara - clicsLogo[0] > 2000) clicsLogo.shift();
  clicsLogo.push(ara);
  if (clicsLogo.length >= 5) {
    e.preventDefault();
    clicsLogo.length = 0;
    obrirConfiguracioDemo();
  }
}

/** Calaix ocult per reiniciar la plataforma al punt d'inici de la demo. Només per a coordinació. */
export function ConfiguracioDemo() {
  const router = useRouter();
  const [obert, setObert] = useState(false);
  const [fent, setFent] = useState<string | null>(null);
  const [esperant, setEsperant] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const finalitzat = useRef(false);

  const { data: estat, mutate } = useApi<EstatDemo>(obert ? "/api/simulacio/demo" : null, {
    refreshInterval: (d?: EstatDemo) => (d?.estat === "preparant" || esperant ? 1500 : 0),
  });

  useEffect(() => {
    const obrir = () => {
      setError(null);
      setObert(true);
    };
    const tecla = (e: KeyboardEvent) => {
      const combinacio = (e.ctrlKey && e.altKey) || (e.altKey && e.shiftKey);
      if (combinacio && e.code === "KeyD") {
        e.preventDefault();
        setError(null);
        setObert((v) => !v);
      }
    };
    window.addEventListener(DEMO_SETTINGS_EVENT, obrir);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener(DEMO_SETTINGS_EVENT, obrir);
      window.removeEventListener("keydown", tecla);
    };
  }, []);

  const anarAlPrincipi = useCallback(
    async (missatge: string) => {
      oblidarAssaig();
      await buidarMemoria();
      setEsperant(false);
      setFent(null);
      setObert(false);
      router.replace("/assaigs");
      await refrescarTot();
      avisar(missatge, "valid");
    },
    [router],
  );

  useEffect(() => {
    if (!esperant || !estat || estat.estat === "preparant" || finalitzat.current) return;
    if (estat.estat === "llest") {
      finalitzat.current = true;
      void anarAlPrincipi("Demo reiniciada al punt d'inici");
    } else {
      setEsperant(false);
      setFent(null);
      setError(new Error("No s'ha pogut preparar el punt d'inici de la demo."));
    }
  }, [esperant, estat, anarAlPrincipi]);

  async function executar(clau: "demo" | "inicial" | "recalcular") {
    setFent(clau);
    setError(null);
    finalitzat.current = false;
    try {
      const res = await apiSend<RespostaDemo>("POST", "/api/simulacio/demo", {
        mode: clau === "inicial" ? "inicial" : "demo",
        recalcular: clau === "recalcular",
      });
      if (res.estat === "llest") {
        await anarAlPrincipi(
          clau === "inicial"
            ? "Tots els assaigs han tornat a les dades inicials"
            : "Demo reiniciada al punt d'inici",
        );
      } else {
        setEsperant(true);
        await mutate();
      }
    } catch (err) {
      setError(err);
      setFent(null);
      setEsperant(false);
    }
  }

  const preparant = esperant || estat?.estat === "preparant";

  return (
    <Calaix obert={obert} tancar={() => !preparant && setObert(false)} titol="Configuració de la demo" amplada="max-w-lg">
      <div className="space-y-5">
        <div className="rounded-[var(--radius-panel)] border border-linia bg-paper/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Punt d&apos;inici de la demostració</p>
            {preparant ? (
              <Estat to="info">Preparant…</Estat>
            ) : estat?.preparada ? (
              <Estat to="valid">Desat · reinici instantani</Estat>
            ) : (
              <Estat to="pendent">Sense desar encara</Estat>
            )}
          </div>
          <p className="mt-2 text-sm text-tinta-2">
            Restableix <strong>NEURO-RUTA 02</strong> al 01/02/2027 amb la proposta base dels 10 participants{" "}
            {estat?.proposta_id ? <Codi>{estat.proposta_id}</Codi> : "precalculada"} pendent de validar, neteja la resta
            d&apos;assaigs i torna a la pantalla inicial.
          </p>
          {preparant && estat?.progres && (
            <div className="mt-3 space-y-1.5">
              <p className="text-xs text-tinta-2">Calculant les 3 estratègies base per desar-les (uns 40 s; els següents reinicis seran instantanis)…</p>
              <Progres fet={estat.progres.fet} total={estat.progres.total} />
            </div>
          )}
        </div>

        <ErrorCaixa error={error} />

        <div className="space-y-2.5">
          <Boto
            variant="principal"
            className="w-full"
            carregant={fent === "demo" || (preparant && fent !== "recalcular")}
            disabled={!!fent || preparant}
            onClick={() => void executar("demo")}
          >
            <Sparkles size={16} aria-hidden="true" />
            Reiniciar per a la demo
          </Boto>

          <div className="grid gap-2 sm:grid-cols-2">
            <Boto
              variant="secundari"
              className="w-full"
              carregant={fent === "inicial"}
              disabled={!!fent || preparant}
              onClick={() => void executar("inicial")}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Dades inicials netes
            </Boto>
            <Boto
              variant="fantasma"
              className="w-full"
              carregant={fent === "recalcular" || (preparant && fent === "recalcular")}
              disabled={!!fent || preparant}
              onClick={() => void executar("recalcular")}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Recalcular punt d&apos;inici
            </Boto>
          </div>
        </div>

        <Avis to="neutre" titol="Accés ràpid ocult">
          <p>
            Pots obrir o tancar aquest panell en qualsevol moment amb <Codi>Ctrl + Alt + D</Codi>, <Codi>Alt + Shift + D</Codi>,{" "}
            <Codi>Alt + clic</Codi> o 5 clics seguits sobre el logotip de Tàndem.
          </p>
          <p className="mt-2">
            Comptes de demostració (contrasenya <Codi>tandem2027</Codi>): <Codi>coordinacio</Codi>, <Codi>p001</Codi>,{" "}
            <Codi>neuropsicologia</Codi>, <Codi>imatge</Codi>, <Codi>neurologia</Codi>, <Codi>infermeria</Codi>.
          </p>
        </Avis>
      </div>
    </Calaix>
  );
}
