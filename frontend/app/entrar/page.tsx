"use client";

import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiSend, ApiError } from "@/lib/api";
import { desarSessio, motiuSortida, type Sessio } from "@/lib/sessio";
import { Avis, Boto } from "@/components/ui";

const noSubscriure = () => () => {};

export default function Entrar() {
  const [usuari, setUsuari] = useState("coordinacio");
  const [contrasenya, setContrasenya] = useState("tandem2027");
  const [visible, setVisible] = useState(false);
  const [entrant, setEntrant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recuperacio, setRecuperacio] = useState(false);
  const [recuperacioUsuari, setRecuperacioUsuari] = useState("");
  const [recuperacioEnviada, setRecuperacioEnviada] = useState(false);
  const motiu = useSyncExternalStore(noSubscriure, motiuSortida, () => null);
  const titol = useRef<HTMLHeadingElement>(null);
  const recuperacioAnterior = useRef(recuperacio);

  useEffect(() => {
    if (recuperacioAnterior.current !== recuperacio) {
      titol.current?.focus();
      recuperacioAnterior.current = recuperacio;
    }
  }, [recuperacio]);

  async function entrar(u: string, c: string) {
    if (!u.trim() || !c) {
      setError("Escriu l'usuari i la contrasenya.");
      return;
    }
    setError(null);
    setEntrant(true);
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
      setEntrant(false);
    }
  }

  function tornarAlLogin() {
    setRecuperacio(false);
    setRecuperacioEnviada(false);
    setError(null);
  }

  return (
    <main className="acces">
      <section className="acces-esquerra">
        <div className="acces-centre">
          <header className="acces-marca">
            <Image src="/tandem-logo.png" alt="Tàndem" width={611} height={192} priority unoptimized className="acces-logo" />
            <p className="acces-desc">Coordinació de participants, visites i recursos dels assaigs clínics.</p>
          </header>

          <section className="acces-bloc-login" aria-labelledby="titol-acces">
            {recuperacio ? (
              <>
                <div className="text-center">
                  <h1 id="titol-acces" ref={titol} tabIndex={-1}>Has oblidat la contrasenya?</h1>
                  <p className="acces-ajuda">
                    Indica el teu usuari o codi de participant i avisarem la coordinació de l&apos;estudi per restablir-te l&apos;accés.
                  </p>
                </div>

                {recuperacioEnviada ? (
                  <div className="acces-formulari">
                    <Avis to="valid">
                      Hem registrat la sol·licitud per a <b className="font-bold">{recuperacioUsuari.trim()}</b>. L&apos;equip de coordinació de la Unitat de Memòria es posarà en contacte amb tu per restablir la contrasenya.
                    </Avis>
                    <Boto type="button" variant="principal" className="acces-boto" onClick={tornarAlLogin}>
                      Torna a iniciar la sessió
                    </Boto>
                  </div>
                ) : (
                  <form
                    className="acces-formulari"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!recuperacioUsuari.trim()) {
                        setError("Escriu el teu usuari o codi de participant.");
                        return;
                      }
                      setError(null);
                      setRecuperacioEnviada(true);
                    }}
                  >
                    <div>
                      <label htmlFor="recuperacio-usuari" className="acces-label">
                        Usuari o codi de participant
                      </label>
                      <input
                        id="recuperacio-usuari"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={recuperacioUsuari}
                        onChange={(e) => setRecuperacioUsuari(e.target.value)}
                        aria-invalid={!!error}
                        aria-describedby={error ? "error-acces" : undefined}
                        className="acces-input"
                      />
                    </div>

                    {error && (
                      <p id="error-acces" role="alert" className="acces-error">
                        {error}
                      </p>
                    )}

                    <div className="acces-accions">
                      <Boto variant="principal" className="acces-boto">
                        Sol·licita el restabliment
                      </Boto>
                      <button type="button" onClick={tornarAlLogin} className="acces-enllac">
                        Torna a iniciar la sessió
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : (
              <>
                <h1 id="titol-acces" ref={titol} tabIndex={-1}>Inicia la sessió</h1>

                {motiu === "caducada" && (
                  <Avis to="pendent" className="mt-5">
                    La sessió ha caducat. Torna a entrar per continuar on eres.
                  </Avis>
                )}

                <form
                  className="acces-formulari"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    entrar(String(fd.get("username") ?? usuari), String(fd.get("password") ?? contrasenya));
                  }}
                >
                  <div>
                    <label htmlFor="usuari" className="acces-label">
                      Usuari o codi de participant
                    </label>
                    <input
                      id="usuari"
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={usuari}
                      onChange={(e) => setUsuari(e.target.value)}
                      aria-invalid={!!error}
                      aria-describedby={error ? "error-acces" : undefined}
                      className="acces-input"
                    />
                  </div>

                  <div>
                    <label htmlFor="contrasenya" className="acces-label">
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
                        className="acces-input acces-input-clau"
                      />
                      <button
                        type="button"
                        onClick={() => setVisible((v) => !v)}
                        aria-label={visible ? "Amaga la contrasenya" : "Mostra la contrasenya"}
                        className="acces-ull"
                      >
                        {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <p id="error-acces" role="alert" className="acces-error">
                      {error}
                    </p>
                  )}

                  <div className="acces-accions">
                    <Boto variant="principal" className="acces-boto" carregant={entrant} disabled={entrant}>
                      {entrant ? "Entrant…" : "Entra"}
                    </Boto>
                    <button
                      type="button"
                      onClick={() => {
                        setRecuperacio(true);
                        setRecuperacioEnviada(false);
                        setRecuperacioUsuari(usuari);
                        setError(null);
                      }}
                      className="acces-enllac"
                    >
                      Has oblidat la contrasenya?
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      </section>

      <section className="acces-dreta" aria-label="Hospital de la Santa Creu i Sant Pau">
        <Image
          src="/sant-pau-editorial.jpg"
          alt="Façana modernista de l'Hospital de la Santa Creu i Sant Pau"
          fill
          priority
          unoptimized
          className="object-cover object-center"
        />
      </section>
    </main>
  );
}
