# TrialFlow

Projecte per a BitsxLaMarató 2026, impulsat pel repte de la Unitat de Memòria de Sant Pau. L’objectiu és ajudar els equips a coordinar assaigs clínics i reprogramar visites quan hi ha incidències, respectant el protocol i la disponibilitat de participants i recursos.

El repositori conté l’estructura inicial. Encara no hi ha cap aplicació executable.

## On treballar

| Directori | Contingut previst |
| --- | --- |
| `frontend/app/` | Rutes, pàgines i navegació |
| `frontend/components/` | Components visuals compartits |
| `frontend/features/` | Tauler de control, calendari, participants i incidències |
| `frontend/hooks/`, `frontend/lib/`, `frontend/types/` | Hooks, client de l’API, utilitats i tipus compartits |
| `backend/api/` | Rutes de l’API |
| `backend/models/`, `backend/database/` | Models de dades i persistència |
| `backend/services/` | Coordinació de les operacions i validació dels canvis |
| `backend/planner/` | Planificació de visites, restriccions i detecció de conflictes |
| `backend/ai/` | Integració amb l’API d’IA i explicació de les propostes |
| `scripts/` | Importació de dades sintètiques i automatitzacions |
| `tests/` | Proves automatitzades |
| `docs/` | Contractes de l’API i documentació tècnica |

La interfície i les comunicacions han d’estar en català (`ca-ES`). El fus horari de referència és `Europe/Madrid`.

El fitxer `.env.example` recull les variables previstes. Mantén les credencials al servidor i fora del repositori.
