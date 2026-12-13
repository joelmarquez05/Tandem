# Tàndem

Projecte per a BitsxLaMarató 2026, impulsat pel repte de la Unitat de Memòria de Sant Pau. TrialFlow ajuda l’equip a coordinar assaigs clínics: segueix l’estat de cada participant, programa les visites dins les finestres del protocol i proposa reprogramacions quan hi ha incidències, sempre amb validació humana.

Totes les dades són sintètiques. El prototip no és apte per a decisions clíniques.

## Què fa

- **Diversos assaigs.** En entrar, el personal tria l’assaig que vol veure. El color i la imatge de l’assaig actiu acompanyen tota la interfície, i es pot canviar en qualsevol moment.
- **Tauler de coordinació.** Mostra el recorregut de cada participant sobre el calendari de l’estudi, les alertes prioritzades, les properes jornades i l’ocupació dels recursos.
- **Participants.** Com que cada assaig en té pocs, es mostren com a fitxes amb foto. La fitxa de cada persona separa en pestanyes les visites, la disponibilitat, la informació clínica i l’historial.
- **Planificació.** Aplega en una sola pantalla el que espera una decisió (propostes, incidències i sol·licituds), la planificació d’agendes i el registre d’imprevistos. Genera agendes que compleixen les regles R01–R12 del protocol amb un model de restriccions (OR-Tools CP-SAT), compara estratègies i deixa validar o rebutjar cada proposta. Quan no hi ha solució, explica per què.
- **Recursos i capacitat.** Compara la demanda amb l’oferta de cada grup de recursos i avisa del risc de saturació. Cada secció confirma la disponibilitat dels seus recursos (E08).
- **Portal del participant.** Mostra la propera visita en un llenguatge planer i permet confirmar l’assistència i demanar un canvi (E10).
- **Registre de visita.** Ofereix plantilles per professional, la revisió dels efectes adversos actius, la medicació i les puntuacions prèvies, i un esborrany del curs clínic per revisar i validar.
- **TrIA.** Tots els perfils poden fer-hi consultes. Coordinació hi té totes les eines; els participants, un assistent que només veu la seva agenda i deriva els dubtes de salut a l’equip.

Cada persona entra amb el seu compte i veu el que li toca: coordinació, responsable de secció, professional o participant. La pantalla d’accés mostra els comptes de demostració; tots fan servir la contrasenya `tandem2027`. Vegeu `docs/api.md` per a la gestió dels comptes.

Les imatges dels assaigs i les fotos dels participants es configuren a `frontend/lib/imatges.ts`. Mentre no n’hi ha, es mostra un espai reservat.

## Posada en marxa

Cal tenir [uv](https://docs.astral.sh/uv/) i Node.js 20 o posterior. Les dades sintètiques i el protocol de demostració ja venen inclosos a `data/demo/`; també es pot indicar una altra carpeta amb `TRIALFLOW_DATA_DIR`.

```bash
# API (http://localhost:8000)
cd backend
uv sync
uv run uvicorn main:app --reload --port 8000

# Interfície web (http://localhost:3000)
cd frontend
npm install
npm run dev
```

La primera vegada que s’engega, l’API importa les dades i crea `backend/data/trialflow.db`. Per tornar a començar de zero:

```bash
cd backend && uv run python ../scripts/import_data.py
```

### Recorregut de demostració

1. Entra com a «Coordinació d’assaigs» i tria NEURO-RUTA 02. A **Planificació**, calcula les alternatives per als participants sense agenda. Revisa-les i valida la que prefereixis.
2. A la mateixa pantalla, registra un imprevist (per exemple, E01: RM no disponible) i calcula alternatives. Compara-les i aprova’n una.
3. Abans de provar un altre escenari, torna al pla validat des de la data de **Simulació**, a la franja de l’assaig.
4. Tanca la sessió i entra com a «Participant P001» per veure el portal i demanar un canvi de cita. Després torna a entrar com a coordinació i gestiona la sol·licitud.

## Proves

```bash
cd backend && uv run pytest ../tests -q
```

Les proves recorren el flux complet: pla base vàlid, escenaris E01, E02 i E04–E06, registre de visita i sol·licitud del participant.

## Estructura

| Directori | Contingut |
| --- | --- |
| `frontend/app/` | Pàgines de la interfície (App Router de Next.js) |
| `frontend/components/` | Estructura de l’aplicació i components visuals compartits |
| `frontend/features/` | Peces de cada mòdul: tauler, planificació, incidències, participants, visita i portal |
| `frontend/lib/`, `frontend/types/` | Client de l’API, format de dates en català, etiquetes i tipus |
| `backend/api/` | Rutes de l’API (FastAPI) |
| `backend/database/` | Persistència en SQLite |
| `backend/planner/` | Model de restriccions, diagnòstic d’inviabilitat i validador independent de regles |
| `backend/services/` | Importació, planificació, incidències, capacitat, alertes i registre de visites |
| `backend/protocols/` | Regles i plantilles de cada protocol, en format JSON |
| `backend/ai/` | Integració amb l’API d’IA (vegeu `docs/ia.md`) |
| `scripts/` | Importació de dades sintètiques |
| `tests/` | Proves automatitzades |
| `docs/` | Contracte de l’API i notes tècniques |

La interfície i les comunicacions estan en català (`ca-ES`). El fus horari de referència és `Europe/Madrid`.

El fitxer `.env.example` recull les variables d’entorn. Mantén les credencials al servidor i fora del repositori.
