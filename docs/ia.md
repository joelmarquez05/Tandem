# Integració d’IA

La carpeta `backend/ai/` és per a la integració amb l’API d’IA. L’aplicació ja funciona sense IA: on es pot aportar valor, hi ha un punt d’enganxament que fa servir el mòdul si existeix i, si no, una alternativa determinista.

## Esborrany del curs clínic

`backend/services/visits.py` intenta importar aquesta funció:

```python
# backend/ai/curs_clinic.py
def generar_esborrany(context: dict) -> str | None:
    ...
```

- Si el mòdul no existeix, o si la funció retorna `None` o una cadena buida, s’utilitza la plantilla determinista.
- Si llança una excepció, també s’utilitza la plantilla i la visita continua sense error.
- El text sempre el revisa i el valida el professional. No es registra res automàticament.

`context` conté:

| Clau | Contingut |
| --- | --- |
| `plantilla.participant` | Codi, estudi, fase i D0 |
| `plantilla.visita` | Codi, nom i dies de la visita |
| `plantilla.seccions` | Activitats de la visita amb els camps de la plantilla (`id`, `etiqueta`, `tipus`, `unitat`, opcions) |
| `plantilla.previ` | Efectes adversos actius i tancats, medicació concomitant i puntuacions NPS anteriors |
| `valors` | El que el professional ha omplert fins ara (claus = `id` dels camps) |

El text ha d’estar en català i no ha d’inventar dades que no siguin a `valors` o a `previ`.

## Altres punts on la IA pot aportar valor

- **Explicar les propostes de planificació.** Cada alternativa de `/api/propostes/{id}` ja inclou les mètriques, els canvis i les causes d’inviabilitat amb el codi de regla. Es pot redactar un resum en llenguatge planer per a coordinació a partir d’aquestes dades.
- **Missatges per al participant.** Es pot reformular un canvi de cita en un llenguatge entenedor per al portal.
- **Assistent del participant.** `backend/ai/participant.py` respon dubtes logístics amb només la informació de la persona que ha entrat. No dona consells mèdics i deriva els dubtes de salut a l'equip. Es pot ampliar amb noves eines al mateix registre, sempre limitades a dades pròpies.

En tots els casos la clau `OPENAI_API_KEY` es llegeix al servidor i no s’envia mai al navegador.
