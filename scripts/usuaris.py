"""Genera backend/usuaris.json amb els comptes de demostració.

Ús:  cd backend && uv run python ../scripts/usuaris.py [--contrasenya CONTRASENYA]

Cada compte es desa amb la contrasenya resumida amb scrypt (mai en clar).
Per afegir o treure comptes, edita la llista COMPTES i torna a executar el script.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from services.auth import DEMO_PASSWORD, USERS_PATH, hash_password  # noqa: E402

STAFF = [
    {"usuari": "coordinacio", "nom": "Coordinació d'assaigs", "rol": "coordinacio", "descripcio": "Visió global, planificació i validació de canvis"},
    {"usuari": "neuropsicologia", "nom": "Responsable de Neuropsicologia", "rol": "seccio", "seccio": "Neuropsicologia", "descripcio": "Disponibilitat dels recursos de la secció"},
    {"usuari": "imatge", "nom": "Responsable d'Imatge", "rol": "seccio", "seccio": "Imatge", "descripcio": "Disponibilitat de RM i PET"},
    {"usuari": "neurologia", "nom": "Neuròleg/a de l'estudi", "rol": "professional", "seccio": "Neurologia", "professional_rol": "neurologia", "descripcio": "Agenda pròpia i registre de visites"},
    {"usuari": "infermeria", "nom": "Infermeria de l'estudi", "rol": "professional", "seccio": "Infermeria", "professional_rol": "infermeria", "descripcio": "Agenda pròpia i registre de visites"},
]

PARTICIPANTS = [
    {
        "usuari": f"p{n:03d}",
        "nom": f"Participant P{n:03d}",
        "rol": "participant",
        "participant_id": f"P{n:03d}",
        "estudi": "NEURO-RUTA-02",
        "descripcio": "Portal del participant i la família",
    }
    for n in range(1, 11)
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--contrasenya", default=DEMO_PASSWORD, help="contrasenya de tots els comptes de demostració")
    args = parser.parse_args()
    accounts = []
    for acc in STAFF + PARTICIPANTS:
        # Es mostren a la pantalla d'accés el personal i el primer participant
        demo = acc["rol"] != "participant" or acc["participant_id"] == "P001"
        accounts.append({**acc, "demo": demo, "actiu": True, "hash": hash_password(args.contrasenya)})
    accounts.append(
        {
            "usuari": "admin",
            "nom": "Coordinació d'assaigs",
            "rol": "coordinacio",
            "descripcio": "Visió global, planificació i validació de canvis",
            "demo": False,
            "actiu": True,
            "hash": hash_password("admin"),
        }
    )
    USERS_PATH.write_text(json.dumps({"usuaris": accounts}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(accounts)} comptes desats a {USERS_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
