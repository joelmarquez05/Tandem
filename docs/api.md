# Contracte de l’API

Totes les rutes comencen per `/api`. Les dates i hores són locals (`Europe/Madrid`) en format `YYYY-MM-DD` o `YYYY-MM-DDTHH:MM`. La «data de simulació» substitueix l’hora real i es canvia amb `/api/simulacio/rellotge`.

Els tipus de les respostes es descriuen a `frontend/types/api.ts`.

## Identitat simulada

No hi ha autenticació. La interfície envia la identitat triada amb aquestes capçaleres:

| Capçalera | Valors |
| --- | --- |
| `X-Rol` | `coordinacio`, `seccio`, `professional` o `participant` |
| `X-Actor` | Nom que queda a l’historial (codificat com a URL) |
| `X-Seccio` | Secció del responsable o professional, per exemple `Imatge` |
| `X-Participant` | Codi del participant, per exemple `P001` |

Les accions que modifiquen dades comproven el rol i retornen `403` amb un missatge en català si no hi té permís.

## Rutes

### Estat i simulació
| Mètode | Ruta | Descripció |
| --- | --- | --- |
| GET | `/estat` | Protocol actiu, data de simulació, comptadors, estratègies i instantànies disponibles |
| POST | `/simulacio/rellotge` | `{at}`: canvia la data de simulació |
| POST | `/simulacio/restablir` | `{instantania: "inicial" \| "pla_validat"}` |
| GET | `/estudis`, `/protocols/{id}` | Estudis carregats i protocol amb visites, activitats, SoA, regles i plantilles |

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
