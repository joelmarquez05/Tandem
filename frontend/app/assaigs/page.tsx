"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { FotoParticipant, ImatgeAssaig } from "@/components/imatges";
import { onClicLogoOcult } from "@/components/demo-settings";
import { BotoSortir, desti, inici } from "@/components/shell";
import { Avis } from "@/components/ui";
import { NouAssaig } from "@/features/assaigs/NouAssaig";
import { triarAssaig, useAssaigs, useEstudiTriat } from "@/lib/assaigs";
import { useIdentitat } from "@/lib/rol";

/** Persones que es veuen a cada targeta abans del «+n». */
const CARES = 5;

export default function TriarAssaig() {
  const { identitat } = useIdentitat();
  const { assaigs, error, isLoading, mutate } = useAssaigs();
  const actual = useEstudiTriat();
  const router = useRouter();
  const [creantNou, setCreantNou] = useState(false);
  const potCrear = identitat.rol === "coordinacio";

  function triar(id: string) {
    triarAssaig(id);
    router.replace(desti() ?? inici(identitat.rol));
  }

  return (
    <div className="assaigs">
      <header className="assaigs-top">
        <span onClick={(e) => onClicLogoOcult(e, potCrear)}>
          <Image src="/tandem-logo.png" alt="Tàndem" width={611} height={192} priority unoptimized className="h-[42px] w-auto" />
        </span>
        <BotoSortir />
      </header>

      <main id="contingut" className="assaigs-cos">
        <div className="assaigs-intro">
          <h1>Quin assaig vols veure?</h1>
          <p>Tàndem et mostrarà l&apos;agenda, els participants i les incidències de l&apos;assaig que triïs. El pots canviar quan vulguis.</p>
        </div>

        {error && <Avis to="conflicte">{error.message}</Avis>}

        <ul className="assaigs-graella" aria-busy={isLoading || undefined}>
          {isLoading &&
            Array.from({ length: 3 }, (_, i) => <li key={i} className="assaig-targeta assaig-targeta-buida" aria-hidden="true" />)}
          {assaigs?.map((a) => {
            const n = a.participants.length;
            const esActual = a.id === actual;
            return (
              <li key={a.id}>
                <button className="assaig-targeta" aria-current={esActual || undefined} onClick={() => triar(a.id)}>
                  <span className="assaig-targeta-imatge">
                    <ImatgeAssaig id={a.id} nom={a.nom} to={a.tone} imatge={a.imatge} rotul />
                    {esActual && <span className="assaig-actual">Assaig actual</span>}
                  </span>
                  <span className="assaig-targeta-cos">
                    <span>
                      <span className="assaig-targeta-nom">{a.nom}</span>
                      <span className="assaig-targeta-origen">
                        {a.origen}, protocol {a.versio}
                      </span>
                    </span>
                    <span className="assaig-targeta-peu">
                      <span className="flex items-center gap-3">
                        <span className="assaig-cares" aria-hidden="true">
                          {a.participants.slice(0, CARES).map((p) => (
                            <FotoParticipant key={p} id={p} mida="sm" />
                          ))}
                          {n > CARES && <span className="assaig-cares-mes">+{n - CARES}</span>}
                        </span>
                        <span>
                          {n} {n === 1 ? "participant" : "participants"}
                        </span>
                      </span>
                      {a.pendents > 0 ? (
                        <span className="assaig-pendents">{a.pendents} per decidir</span>
                      ) : (
                        <span className="text-tinta-2">Tot al dia</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}

          {!isLoading && potCrear && (
            <li>
              <button type="button" className="assaig-targeta assaig-targeta-nou" onClick={() => setCreantNou(true)}>
                <span className="assaig-nou-icona" aria-hidden="true">
                  <Plus size={26} strokeWidth={2.2} />
                </span>
                <span className="assaig-nou-titol">Afegeix un assaig nou</span>
                <span className="assaig-nou-text">Defineix el protocol, selecciona els participants i configura l&apos;agenda de visites.</span>
              </button>
            </li>
          )}
        </ul>
      </main>

      {potCrear && (
        <NouAssaig
          obert={creantNou}
          tancar={() => setCreantNou(false)}
          onCreat={(nou, obrirAra) => {
            setCreantNou(false);
            void mutate();
            if (obrirAra) triar(nou.id);
          }}
        />
      )}
    </div>
  );
}
