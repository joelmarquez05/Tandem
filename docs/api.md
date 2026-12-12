# Contracte de l’API

Totes les rutes comencen per `/api`. Les dates i hores són locals (`Europe/Madrid`) en format `YYYY-MM-DD` o `YYYY-MM-DDTHH:MM`. La «data de simulació» substitueix l’hora real i es canvia amb `/api/simulacio/rellotge`.

Els tipus de les respostes es descriuen a `frontend/types/api.ts`.

## Sessió i identitat

Totes les rutes de `/api` demanen una sessió iniciada, excepte `POST /api/auth/login` i `GET /api/auth/comptes-demo`. Sense sessió vàlida responen `401`.

1. `POST /api/auth/login` amb `{usuari, contrasenya}` retorna `{token, expira, usuari}`.
2. Cada petició envia `Authorization: Bearer <token>`.
3. `POST /api/auth/sortir` tanca la sessió al servidor.

El servidor treu el rol, el nom, la secció i el participant de la sessió. No té en compte cap capçalera de rol que enviï el navegador. Les accions que modifiquen dades comproven el rol i retornen `403` amb un missatge en català si no hi té permís. Un participant només pot veure el seu portal, dins del seu estudi.

| Mètode | Ruta | Descripció |
| --- | --- | --- |
| POST | `/auth/login` | Inicia la sessió. Després de 5 intents fallits, el compte es bloqueja 10 minuts (`429`) |
| GET | `/auth/jo` | Compte de la sessió actual |
| POST | `/auth/sortir` | Tanca la sessió |
| GET | `/auth/comptes-demo` | Comptes de demostració i la seva contrasenya, si `TRIALFLOW_DEMO_ACCOUNTS` no és `0` |

`X-Estudi` indica en quin estudi treballa el personal. Per als participants, el servidor fa servir sempre l'estudi del seu compte.

### Flow AI

Tots els perfils poden fer servir Flow AI (`/api/ai/chat` i `/api/ai/info`).

- **Personal:** té les eines de consulta de l'estudi actiu. Coordinació també hi té el mode d'eines locals i pot adjuntar plans. Cap eina canvia l'agenda; les incidències que proposa s'han de registrar i validar.
- **Participant:** fa servir un assistent a part (`backend/ai/participant.py`) que només llegeix la seva agenda, les seves sol·licituds i el contacte de l'equip. No pot cridar `/api/ai/tools/*`.

### Comptes

Els comptes són a `backend/usuaris.json`, amb la contrasenya resumida amb scrypt. Les sessions es desen a `backend/data/` i només se'n guarda el resum SHA-256. Per regenerar els comptes de demostració o canviar-ne la contrasenya:

```bash
cd backend && uv run python ../scripts/usuaris.py --contrasenya <nova>
```

| Variable | Per defecte | Ús |
| --- | --- | --- |
| `TRIALFLOW_SESSION_HOURS` | `12` | Durada de cada sessió |
| `TRIALFLOW_DEMO_ACCOUNTS` | `1` | Mostra els comptes de prova a la pantalla d'accés. Posa-hi `0` fora de la demostració |
| `TRIALFLOW_DEMO_PASSWORD` | `tandem2027` | Contrasenya que la pantalla d'accés mostra per als comptes de prova |
| `TRIALFLOW_USERS_FILE` | `backend/usuaris.json` | Fitxer de comptes |

## Rutes

### Estat i simulació
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/estat` | Protocol actiu, data de simulació, comptadors, estratègies i instantànies disponibles |
| POST | `/simulacio/rellotge` | `{at}`: canvia la data de simulació |
| POST | `/simulacio/restablir` | `{instantania: "inicial" \| "pla_validat"}` |
| GET | `/estudis`, `/protocols/{id}` | Estudis carregats i protocol amb visites, activitats, SoA, regles i plantilles |
| GET | `/cataleg` | Assaigs disponibles per triar-ne un: nom, origen, to de color, versió del protocol, codis dels participants i decisions pendents. Només per al personal |

### Participants, recursos i agenda
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/participants` | Resum per participant: fase, D0, visites i finestres, progrés i propera cita |
| GET | `/participants/{pid}` | Detall amb cites, sol·licituds, registres clínics i historial |
| GET | `/recursos` | Recursos amb ocupació del grup, estat de la disponibilitat i bloquejos |
| GET | `/recursos/{rid}/calendari?desde&fins` | Franges, cites i bloquejos d’un recurs |
| GET | `/calendari?desde&fins` | Franges de tots els recursos |
| POST | `/recursos/{rid}/confirmar-disponibilitat` | `{fins}` (secció o coordinació) |
| POST | `/recursos/recordatori` | `{seccio}`: avisa la secció perquè confirmi la disponibilitat |
| GET | `/agenda?desde&fins[&recurs&participant&seccio]` | Cites, bloquejos i tancaments del període |
| GET | `/capacitat` | Demanda i oferta per grup de recursos, mes a mes, i ocupació de les 8 setmanes següents |

### Alertes, historial i avisos
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/alertes` | Alertes calculades, ordenades per prioritat |
| PATCH | `/alertes/{id}` | `{revisada?, prioritat?, nota?}` |
| GET | `/historial?limit&entitat` | Registre d’auditoria, del més recent al més antic |
| GET | `/notificacions` | Avisos per al rol actual |
| POST | `/notificacions/{id}/llegida` | Marca un avís com a llegit |

### Planificació
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| POST | `/planificacio` | `{participants?, estrategies?}`: crea una proposta i la calcula en segon pla |
| GET | `/propostes`, `/propostes/{id}` | Propostes amb estat, progrés, alternatives, mètriques, canvis i causes d’inviabilitat |
| POST | `/propostes/{id}/aprovar` | `{alternativa?, motiu}`: aplica l’alternativa triada (o la recomanada) |
| POST | `/propostes/{id}/rebutjar` | `{motiu}` |

### Incidències i sol·licituds
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/escenaris` | Escenaris E01–E06 del repte |
| GET | `/incidencies`, `/incidencies/{id}` | Incidències amb impacte, efectes i historial |
| POST | `/incidencies/escenari/{sid}` | Registra un escenari del repte |
| POST | `/incidencies` | Incidència nova: `RESOURCE_ABSENCE`, `CANCEL_APPOINTMENT`, `RESULT_DELAY` o `LIMIT_AVAILABILITY` |
| POST | `/incidencies/{id}/simular` | Calcula alternatives de reprogramació (crea una proposta) |
| POST | `/incidencies/{id}/escalar`, `/descartar` | `{nota}` |
| GET / POST | `/sollicituds` | Sol·licituds de canvi del participant |
| POST | `/sollicituds/{id}/gestionar` | Converteix la sol·licitud en una incidència per buscar alternatives |
| POST | `/cites/{id}/confirmar` | El participant confirma l’assistència |
| GET | `/portal/{pid}` | Vista del participant: propera visita, jornades, missatges i contacte |

### Registre de visita
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/visites/{pid}/{visita}?rol` | Plantilla per rol, informació prèvia (efectes adversos, medicació, NPS) i registre desat |
| POST | `/visites/{pid}/{visita}/esborrany` | `{valors, rol}`: esborrany del curs clínic |
| POST | `/visites/{pid}/{visita}/desar` | `{valors, curs_clinic, rol}` |
| POST | `/visites/{pid}/{visita}/validar` | `{valors, curs_clinic, rol, activitats_completades}`: valida i actualitza l’estat de les cites |

## Protocol com a entrada

Cada estudi es defineix amb els CSV de `PROJECT_CONTEXT/02_Dades/` i amb dos fitxers a `backend/protocols/`:

- `<estudi>.rules.json`: paràmetres (marges, trasllats, hora dels informes), informes, descansos, activitats condicionals i restriccions R01–R12 en forma declarativa.
- `<estudi>.templates.json`: camps del registre de visita per activitat i rol.

El planificador llegeix aquestes regles i no té cap regla de l’estudi escrita al codi.
