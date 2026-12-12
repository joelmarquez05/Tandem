"""Importa (o reimporta) les dades sintètiques del repte a la base de dades local.

Ús:  cd backend && uv run python ../scripts/import_data.py [--dades RUTA]
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from config import DATA_DIR  # noqa: E402
from services.importer import import_study  # noqa: E402

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--dades", type=Path, default=DATA_DIR, help="Carpeta amb els CSV del repte")
args = parser.parse_args()
print(import_study(args.dades))
