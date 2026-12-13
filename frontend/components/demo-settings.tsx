"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { avisar, Avis, Boto, Calaix, Codi, ErrorCaixa } from "@/components/ui";
import { apiSend, buidarMemoria, refrescarTot } from "@/lib/api";
import { oblidarAssaig } from "@/lib/assaigs";

export const DEMO_SETTINGS_EVENT = "tandem:demo-settings";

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
  const [fent, setFent] = useState(false);
  const [error, setError] = useState<unknown>(null);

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

  async function reiniciar() {
    setFent(true);
    setError(null);
    try {
      await apiSend("POST", "/api/simulacio/demo", {});
      oblidarAssaig();
      await buidarMemoria();
      setObert(false);
      router.replace("/assaigs");
      await refrescarTot();
      avisar("Demo reiniciada al punt d'inici", "valid");
    } catch (err) {
      setError(err);
    } finally {
      setFent(false);
    }
  }

  return (
    <Calaix obert={obert} tancar={() => !fent && setObert(false)} titol="Configuració de la demo" amplada="max-w-lg">
      <div className="space-y-5">
        <div className="rounded-[var(--radius-panel)] border border-linia bg-paper/60 p-4">
          <p className="mt-2 text-sm text-tinta-2">
            Restableix les dades inicials dels assaigs de la demo i torna a la pantalla de selecció.
            Podràs calcular les agendes de <strong>NEURO-RUTA 02</strong> en directe des de Planificació.
          </p>
          <p className="mt-2 text-sm text-tinta-2">En reiniciar s&apos;eliminen els assaigs creats i les seves dades.</p>
        </div>

        <ErrorCaixa error={error} />

        <Boto variant="principal" className="w-full" carregant={fent} disabled={fent} onClick={() => void reiniciar()}>
          <Sparkles size={16} aria-hidden="true" />
          Reiniciar per a la demo
        </Boto>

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
