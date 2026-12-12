# TrialFlow

Projecte per a BitsxLaMarató 2026, impulsat pel repte de la Unitat de Memòria de Sant Pau. TrialFlow ajuda l’equip a coordinar assaigs clínics: segueix l’estat de cada participant, programa les visites dins les finestres del protocol i proposa reprogramacions quan hi ha incidències, sempre amb validació humana.

Totes les dades són sintètiques. El prototip no és apte per a decisions clíniques.

## Què fa

- **Tauler de coordinació.** Mostra el recorregut de cada participant sobre el calendari de l’estudi, les alertes prioritzades, les properes jornades i l’ocupació dels recursos.
- **Planificació.** Genera agendes completes que compleixen les regles R01–R12 del protocol amb un model de restriccions (OR-Tools CP-SAT). Compara diverses estratègies (equilibrada, menys dies presencials, primera data i mínims canvis) i deixa validar o rebutjar cada proposta.
- **Incidències.** Registra absències de recursos, cancel·lacions, endarreriments d’informes i canvis de disponibilitat (escenaris E01–E06 i incidències noves). En mesura l’impacte i calcula alternatives que es poden aprovar, escalar o descartar. Quan no hi ha solució, explica per què.
- **Capacitat i recursos.** Compara la demanda amb l’oferta de cada grup de recursos i avisa del risc de saturació. Cada secció confirma la disponibilitat dels seus recursos (E08).
- **Portal del participant.** Mostra la propera visita en un llenguatge planer i permet confirmar l’assistència i demanar un canvi (E10).
- **Registre de visita.** Ofereix plantilles per professional, la revisió dels efectes adversos actius, la medicació i les puntuacions prèvies, i un esborrany del curs clínic per revisar i validar.

Cada persona entra amb el seu compte i veu el que li toca: coordinació, responsable de secció, professional o participant. La pantalla d’accés mostra els comptes de demostració; tots fan servir la contrasenya `tandem2027`. Vegeu `docs/api.md` per a la gestió dels comptes.

## Posada en marxa

Cal tenir [uv](https://docs.astral.sh/uv/) i Node.js 20 o posterior. Les dades sintètiques s’han de trobar a `PROJECT_CONTEXT/02_Dades/`; també es pot indicar una altra carpeta amb `TRIALFLOW_DATA_DIR`.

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

1. Entra com a «Coordinació d’assaigs». Al tauler, prem **Planificar** i calcula les alternatives per als 10 participants. Revisa-les i valida la que prefereixis.
2. A **Incidències**, registra un escenari (per exemple, E01: RM no disponible) i calcula alternatives. Compara-les i aprova’n una.
3. Abans de provar un altre escenari, torna al pla validat amb **Simulació** al peu del tauler.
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
