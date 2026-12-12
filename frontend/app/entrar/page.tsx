"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { apiGet, apiSend, ApiError } from "@/lib/api";
import { desarSessio, inicials, motiuSortida, type Sessio, type Usuari } from "@/lib/sessio";
import type { Rol } from "@/types/api";
import { Avis, Boto, controlCls, cx } from "@/components/ui";

interface ComptesDemo {
  contrasenya: string;
  comptes: Usuari[];
}

// Cada rol pren un dels tres tons de Tàndem
const TO_ROL: Record<Rol, string> = {
  coordinacio: "var(--color-ruta)",
  seccio: "var(--color-turquesa)",
  professional: "var(--color-lila)",
  participant: "var(--color-tinta)",
};

export default function Entrar() {
  const [usuari, setUsuari] = useState("");
  const [contrasenya, setContrasenya] = useState("");
  const [visible, setVisible] = useState(false);
  const [entrant, setEntrant] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<ComptesDemo | null>(null);
  const [motiu] = useState(motiuSortida);
  const camp = useRef<HTMLInputElement>(null);

  useEffect(() => {
    camp.current?.focus();
    apiGet<ComptesDemo>("/api/auth/comptes-demo")
      .then(setDemo)
      .catch(() => setDemo(null));
  }, []);

  async function entrar(u: string, c: string, origen: string) {
    if (!u.trim() || !c) {
      setError("Escriu l'usuari i la contrasenya.");
      return;
    }
    setError(null);
    setEntrant(origen);
    try {
      desarSessio(await apiSend<Sessio>("POST", "/api/auth/login", { usuari: u.trim(), contrasenya: c }));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 0
          ? "No es pot connectar amb el servidor. Comprova que l'API està en marxa al port 8000."
          : e instanceof Error
            ? e.message
            : "No s'ha pogut iniciar la sessió.",
      );
      setEntrant(null);
    }
  }

  return (
    <main className="acces">
      <section className="acces-form">
        <Image src="/tandem-logo.png" alt="Tàndem" width={611} height={192} priority unoptimized className="h-10 w-auto self-start" />

        <div>
          <h1>Inicia la sessió</h1>
          <p className="mt-3 text-base text-tinta-2">Entra amb el teu usuari de l&apos;equip de l&apos;estudi o amb el teu codi de participant.</p>

          {motiu === "caducada" && (
            <Avis to="pendent" className="mt-6">
              La sessió ha caducat. Torna a entrar per continuar on eres.
            </Avis>
          )}
          {motiu === "tancada" && (
            <Avis to="info" className="mt-6">
              Has tancat la sessió.
            </Avis>
          )}

          <form
            className="mt-7 space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              entrar(usuari, contrasenya, "formulari");
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="usuari" className="block text-sm font-semibold">
                Usuari
              </label>
              <input
                ref={camp}
                id="usuari"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={usuari}
                onChange={(e) => setUsuari(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "error-acces" : undefined}
                className={cx(controlCls, "h-11 text-base")}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="contrasenya" className="block text-sm font-semibold">
                Contrasenya
              </label>
              <div className="relative">
                <input
                  id="contrasenya"
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete="current-password"
                  value={contrasenya}
                  onChange={(e) => setContrasenya(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "error-acces" : undefined}
                  className={cx(controlCls, "h-11 pr-20 text-base")}
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => !v)}
                  aria-pressed={visible}
                  className="absolute inset-y-1 right-1 rounded-[7px] px-3 text-sm font-semibold text-ruta hover:bg-ruta-clar"
                >
                  {visible ? "Amaga" : "Mostra"}
                </button>
              </div>
            </div>

            {error && (
              <p id="error-acces" role="alert" className="text-sm font-semibold text-conflicte">
                {error}
              </p>
            )}

            <Boto variant="principal" className="h-11 w-full text-base" carregant={entrant === "formulari"} disabled={!!entrant}>
              {entrant === "formulari" ? "Entrant…" : "Entra"}
            </Boto>
          </form>

          {demo && demo.comptes.length > 0 && (
            <section className="mt-9 border-t border-linia pt-6" aria-labelledby="comptes-demo">
              <h2 id="comptes-demo" className="text-base font-bold">
                Comptes de demostració
              </h2>
              <p className="mt-1 text-sm text-tinta-2">
                Tria un perfil per entrar-hi directament. Tots fan servir la contrasenya <b className="font-bold text-tinta">{demo.contrasenya}</b>.
              </p>
              <ul className="mt-3">
                {demo.comptes.map((c) => (
                  <li key={c.usuari}>
                    <button
                      type="button"
                      className="compte-demo"
                      disabled={!!entrant}
                      aria-label={`Entra com a ${c.nom}`}
                      onClick={() => {
                        setUsuari(c.usuari);
                        setContrasenya(demo.contrasenya);
                        entrar(c.usuari, demo.contrasenya, c.usuari);
                      }}
                    >
                      <span aria-hidden="true" style={{ background: TO_ROL[c.rol] }}>
                        {inicials(c.nom, c.participant_id)}
                      </span>
                      <span className="min-w-0">
                        <b>{entrant === c.usuari ? "Entrant…" : c.nom}</b>
                        <small>{c.descripcio}</small>
                      </span>
                      <kbd>{c.usuari}</kbd>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <p className="text-xs text-tinta-3">Prototip amb dades sintètiques. No apte per a decisions clíniques.</p>
      </section>

      <section className="acces-art" aria-label="Tàndem">
        <Ones />
        <blockquote>Cada visita, dins de la seva finestra.</blockquote>
        <p>Planificació i reprogramació d&apos;assaigs clínics de la Unitat de Memòria, amb el protocol i la disponibilitat de tothom a la vista.</p>
      </section>
    </main>
  );
}

/** Les tres famílies d'ones de les targetes del tauler, en gran. */
function Ones() {
  const families = [
    (n: number) => `M-20 ${250 + n * 4} C150 ${-90 + n * 12} 260 ${560 - n * 9} 420 ${210 - n * 4} S620 ${330 - n * 6} 760 ${150 + n * 5}`,
    (n: number) => `M-30 ${120 + n * 7} Q140 ${520 - n * 8} 330 ${190 + n * 2} T780 ${250 - n * 5}`,
    (n: number) => `M-20 ${430 - n * 3} C120 ${640 - n * 14} 320 ${60 + n * 11} 470 ${300 + n * 4} S640 ${560 - n * 12} 780 ${330 + n * 3}`,
  ];
  return (
    <svg viewBox="0 0 760 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {families.map((d, f) =>
        Array.from({ length: 16 }, (_, n) => (
          <path
            key={`${f}-${n}`}
            d={d(n)}
            stroke="white"
            strokeWidth="1"
            fill="none"
            opacity={0.1 + n / 70}
            style={{ animationDelay: `${f * 220 + n * 28}ms` }}
          />
        )),
      )}
    </svg>
  );
}
