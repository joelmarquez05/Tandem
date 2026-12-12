# Laboratori de Flow AI

Interfície en català per provar les consultes a GPT-6 Luna, les eines deterministes i la integració amb el planificador. La base és NEURO-RUTA 02 a les 00.00 del 31 de gener de 2027, hora de Barcelona. Tot el material és sintètic.

## Inici

1. Descomprimeix el material compartit de l’equip a l’arrel del repositori. Comprova que els CSV siguin a `PROJECT_CONTEXT/02_Dades/` i que el protocol sigui a `PROJECT_CONTEXT/01_Repte/NEURO_RUTA_02_protocol.pdf`. Els materials no es distribueixen amb Git.
2. Per al xat, defineix `OPENAI_API_KEY` a l’entorn del servidor o al fitxer `.env` de l’arrel. Reinicia el servidor si canvies la clau o els CSV. No cal cap base de dades.
3. Amb Python 3.11 o posterior, executa des de l’arrel:

```sh
uv run --with-requirements backend/ai/requirements.txt python -m backend.ai.app
```

Alternativa amb un entorn virtual de Python activat:

```sh
python -m pip install -r backend/ai/requirements.txt
python -m backend.ai.app
```

Obre [Flow AI](http://127.0.0.1:8010/) o la [documentació interactiva](http://127.0.0.1:8010/docs). Atura el servidor amb Ctrl+C.

## Guió de prova

- **Escenaris** → **E01** → **Executa localment**. L’avaria afecta AP002 i redueix els minuts lliures de RM01 de 300 a 120. Revisa les alternatives locals. **Exporta proposta** desa el canvi per al planificador. Cada escenari parteix de la mateixa base.
- **Assistent** → **Canvia la disponibilitat** → **Envia**. P003 passa de 1.440 a 480 minuts setmanals en la proposta. Repeteix la consulta amb «preferiria» en lloc de «només pot» per comprovar la diferència entre preferència i obligació.
- **Assistent** → **Adjunta plans** → **Carrega exemples** → **Envia**. Els exemples són il·lustratius. El pla B requereix un dia més i redueix l’espera en 30 minuts. Obre la traça per veure les mètriques originals.
- Demana «Simula E06 i explica per què falten franges per a l’activitat A06». Cal distingir les cites inicials afectades de les necessitats futures sense cobertura.
- Demana «Què diu la pàgina 4 del protocol sobre els trasllats?» o «Extreu la finestra del fragment: La visita basal es fa entre D0-2 i D0+2». Verifica sempre el fragment i el signe dels desplaçaments.
- **Eines** permet executar cada funció per separat, editar arguments, inspeccionar les dades i descarregar JSON sense gastar tokens. Per a `compara_plans`, adjunta primer els resultats des de l’assistent.

## Contracte HTTP

El laboratori serveix la interfície i l’API des del mateix origen. El frontend definitiu pot fer servir un servidor intermedi que conservi aquest origen. No exposis el laboratori directament a Internet. No té autenticació d’usuaris ni gestió de permisos.

- `GET /api/ai/info` retorna el model, el nivell de raonament, si hi ha una clau configurada, els escenaris i el catàleg d’eines amb esquema i exemple. La presència d’una clau no garanteix saldo.
- `POST /api/ai/tools/simula_escenari` amb `{"args":{"escenari":"E01"}}` retorna el camp `result`. Substitueix el nom i els arguments per qualsevol entrada del catàleg.
- `POST /api/ai/chat` rep un objecte JSON amb `message`, fins a vuit missatges previs a `history` (rols `user` i `assistant`) i fins a dos elements a `plans`. Retorna NDJSON, un objecte per línia. Els esdeveniments `tool` contenen `name`, `args` i `result`. L’esdeveniment final és `answer` amb `text`, `tokens` i `calls`, o bé `error` amb `text`. Comprova també els errors HTTP abans de llegir el flux.

### Del planificador a l’assistent

Cada pla ha de tenir un estat. Els camps opcionals són les mètriques numèriques, els resums de cites i les evidències. El botó **Descarrega plantilla** genera un exemple complet per a dos plans.

```json
{
  "status": "FEASIBLE",
  "appointments": ["P001 · AP002 · 02/02/2027 13:00"],
  "metrics": {"visit_days": 2, "waiting_minutes": 50},
  "evidence": [
    {"rule_id": "R07", "candidate": "13:15", "detail": "La reserva acabaria a les 14:15 i el recurs tanca a les 14:00."}
  ]
}
```

L’estat prové del planificador. `FEASIBLE` indica una solució vàlida, `OPTIMAL` implica optimalitat demostrada, `INFEASIBLE` requereix una prova d’inviabilitat i `UNKNOWN` és indeterminat. El laboratori calcula B menys A només per a mètriques compartides de dues solucions viables. Les evidències importades es tracten com a dades declarades pel planificador.

### De l’assistent al planificador

Llegeix la proposta de l’eina, mai de la prosa generada pel model. A `simula_escenari` es troba dins de `result.simulacio`. El fitxer exportat conté, per exemple:

```json
{
  "patch": {
    "type": "LIMIT_AVAILABILITY",
    "target_id": "P003",
    "days_of_week": [2, 5],
    "start_time": "08:00",
    "end_time": "12:00",
    "strength": "HARD",
    "operation": "replace"
  },
  "requires_review": true,
  "applied": false
}
```

Les dates són inclusives, els dies segueixen la numeració ISO i els intervals horaris són semioberts en hora local. `LIMIT_AVAILABILITY` substitueix la setmana i `PREFER_AVAILABILITY` expressa una preferència. Altres propostes disponibles són `BLOCK_RESOURCE`, `BLOCK_GROUP`, `CANCEL_APPOINTMENT`, `RESULT_DELAY`, `TEMPORAL_WINDOW` i `OPTIMIZATION_PROFILE`. El planificador ha de validar els identificadors i les regles, simular en una còpia i exigir aprovació humana abans de desar canvis.

## Límits i proves

La cerca local fa passos de cinc minuts, comprova disponibilitat simultània, marge de deu minuts, cites inicials i algunes dependències. No resol el conjunt de visites ni totes les regles del protocol. Una llista buida no demostra inviabilitat global. El laboratori no modifica les agendes ni envia comunicacions.

El xat usa [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) amb `reasoning.effort=high`, `store=false`, fins a cinc rondes i deu crides a eines. Pot generar costos. Envia a OpenAI el text de la consulta, l’historial recent i els resultats de les eines utilitzades, que poden incloure fragments del protocol o els plans adjunts. No hi introdueixis dades personals reals. Les converses es mantenen en memòria a la pestanya fins que es recarrega.

Proves locals sense crides a OpenAI:

```sh
uv run --with-requirements backend/ai/requirements.txt --with pytest --with httpx python -m pytest -q tests/test_flow_ai.py
```
