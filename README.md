# Tàndem

Tàndem is an intelligent clinical trial coordination platform developed for BitsxLaMarató 2026 in response to a challenge presented by the Memory Unit at Hospital de Sant Pau.

The platform helps clinical teams coordinate clinical trials by tracking each participant’s progress, scheduling visits within protocol-defined time windows, and proposing scheduling alternatives when unexpected events occur, always subject to human validation.

All data is synthetic. The prototype is not intended for clinical decision-making.

## Features

- **Multiple trials.** Upon signing in, staff select the clinical trial they want to access. The active trial’s color and image are displayed throughout the interface, and users can switch between trials at any time.
- **Coordination dashboard.** Displays each participant’s progress along the study timeline, prioritized alerts, upcoming sessions, and resource utilization.
- **Participants.** Since each trial involves a small number of participants, they are displayed as individual profile cards with photographs. Each participant’s profile is organized into separate tabs for visits, availability, clinical information, and history.
- **Scheduling and optimization.** Brings together pending decisions (proposals, incidents, and requests), appointment scheduling, and unexpected event reporting in a single interface. Generates schedules that comply with protocol rules R01–R12 using a constraint optimization model (OR-Tools CP-SAT), compares different optimization strategies, and allows users to approve or reject each proposal. When no feasible solution exists, the system explains why.
- **Resources and capacity.** Compares demand against available capacity for each resource group and warns of potential resource shortages. Each department confirms the availability of its resources (E08).
- **Participant portal.** Displays upcoming visits in plain language and allows participants to confirm attendance or request rescheduling (E10).
- **Visit documentation.** Provides templates tailored to each professional role, supports the review of active adverse events, medication, and previous assessment scores, and generates a draft clinical progress note for review and validation.
- **TrIA.** An AI assistant available to all user roles. Coordinators have access to the full set of tools, while participants have access to an assistant restricted to their own schedule, which redirects health-related questions to the clinical team.

Each user signs in with their own account and accesses functionality according to their role: trial coordinator, department manager, healthcare professional, or participant. The login screen displays the demonstration accounts, all of which use the password `tandem2027`. See `docs/api.md` for account management.

Trial images and participant photographs are configured in `frontend/lib/imatges.ts`. Placeholders are displayed when images are unavailable.

## Getting Started

[uv](https://docs.astral.sh/uv/) and Node.js 20 or later are required. Synthetic data and the demonstration protocol are included in `data/demo/`. An alternative directory can be specified using `TRIALFLOW_DATA_DIR`.

```bash
# API (http://localhost:8000)
cd backend
uv sync
uv run uvicorn main:app --reload --port 8000

# Web interface (http://localhost:3000)
cd frontend
npm install
npm run dev
```

On the first launch, the API imports the data and creates `backend/data/trialflow.db`. To reset the application:

```bash
cd backend && uv run python ../scripts/import_data.py
```

### Demonstration Walkthrough

1. Sign in as «Coordinació d’assaigs» (Trial Coordination) and select NEURO-RUTA 02. Under **Planificació** (Scheduling), generate scheduling alternatives for participants without an assigned schedule. Review the alternatives and approve your preferred option.
2. On the same screen, report an unexpected event (for example, E01: MRI unavailable) and generate alternative schedules. Compare them and approve one.
3. Before testing another scenario, return to the approved schedule using the **Simulació** (Simulation) date selector in the trial header.
4. Sign out and sign in as «Participant P001» to access the participant portal and request an appointment change. Then sign back in as a coordinator to manage the request.

## Testing

```bash
cd backend && uv run pytest ../tests -q
```

The automated tests cover the complete workflow: a valid baseline schedule, scenarios E01, E02, and E04–E06, visit documentation, and participant rescheduling requests.

## Project Structure

| Directory | Description |
| --- | --- |
| `frontend/app/` | Web application pages (Next.js App Router) |
| `frontend/components/` | Application layout and shared UI components |
| `frontend/features/` | Individual feature modules: dashboard, scheduling, incidents, participants, visits, and participant portal |
| `frontend/lib/`, `frontend/types/` | API client, Catalan date formatting, labels, and type definitions |
| `backend/api/` | API endpoints (FastAPI) |
| `backend/database/` | SQLite data persistence |
| `backend/planner/` | Constraint optimization model, infeasibility diagnostics, and independent protocol rule validator |
| `backend/services/` | Data import, scheduling, incident management, capacity planning, alerts, and visit documentation |
| `backend/protocols/` | Protocol-specific rules and templates in JSON format |
| `backend/ai/` | AI API integration (see `docs/ia.md`) |
| `scripts/` | Synthetic data import scripts |
| `tests/` | Automated tests |
| `docs/` | API contract and technical documentation |

## Localization

The user interface and communications are in Catalan (`ca-ES`). The reference time zone is `Europe/Madrid`.

## Environment Configuration

The `.env.example` file lists the required environment variables. Keep credentials on the server and out of the repository.
