"""Persistència en SQLite com a col·leccions de documents JSON.

El volum de dades és petit (un estudi, desenes de participants, milers de franges),
de manera que un magatzem documental simple és suficient i fàcil de migrar.
"""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterable

from config import ACTIVE_STUDY, DATABASE_PATH, DEFAULT_STUDY, STUDIES

_lock = threading.RLock()
_connections: dict[str, sqlite3.Connection] = {}


class StudyNotFoundError(Exception):
    pass


def _study_path(workspace: str, path: Path = DATABASE_PATH) -> Path:
    if workspace == DEFAULT_STUDY:
        return path
    return path.with_name(f"{path.stem}-{workspace}{path.suffix}")


def connect(path: Path = DATABASE_PATH) -> sqlite3.Connection:
    workspace = ACTIVE_STUDY.get()
    with _lock:
        if workspace not in STUDIES:
            raise StudyNotFoundError("Estudi desconegut.")
        if workspace not in _connections:
            path = _study_path(workspace, path)
            path.parent.mkdir(parents=True, exist_ok=True)
            _conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
            _conn.execute("PRAGMA journal_mode=WAL")
            _conn.execute(
                "CREATE TABLE IF NOT EXISTS docs ("
                " collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,"
                " PRIMARY KEY (collection, id))"
            )
            _conn.execute(
                "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
            )
            _connections[workspace] = _conn
        return _connections[workspace]


def delete_study_database(study_id: str) -> None:
    with _lock:
        connection = _connections.pop(study_id, None)
        if connection is not None:
            connection.close()
        _study_path(study_id).unlink(missing_ok=True)


@contextmanager
def transaction():
    """Agrupa les escriptures d'una decisió i evita validacions simultànies."""
    with _lock:
        conn = connect()
        conn.execute("BEGIN IMMEDIATE")
        try:
            yield
            conn.commit()
        except BaseException:
            conn.rollback()
            raise


def put(collection: str, doc_id: str, data: dict[str, Any]) -> None:
    with _lock:
        connect().execute(
            "INSERT INTO docs (collection, id, data) VALUES (?, ?, ?)"
            " ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data",
            (collection, doc_id, json.dumps(data, ensure_ascii=False)),
        )


def put_many(collection: str, items: Iterable[tuple[str, dict[str, Any]]]) -> None:
    with _lock:
        conn = connect()
        conn.execute("SAVEPOINT batch")
        try:
            conn.executemany(
                "INSERT INTO docs (collection, id, data) VALUES (?, ?, ?)"
                " ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data",
                [(collection, i, json.dumps(d, ensure_ascii=False)) for i, d in items],
            )
            conn.execute("RELEASE batch")
        except Exception:
            conn.execute("ROLLBACK TO batch")
            conn.execute("RELEASE batch")
            raise


def get(collection: str, doc_id: str) -> dict[str, Any] | None:
    with _lock:
        row = (
            connect()
            .execute(
                "SELECT data FROM docs WHERE collection = ? AND id = ?",
                (collection, doc_id),
            )
            .fetchone()
        )
    return json.loads(row[0]) if row else None


def all(collection: str) -> list[dict[str, Any]]:
    with _lock:
        rows = (
            connect()
            .execute(
                "SELECT data FROM docs WHERE collection = ? ORDER BY id", (collection,)
            )
            .fetchall()
        )
    return [json.loads(r[0]) for r in rows]


def delete(collection: str, doc_id: str) -> None:
    with _lock:
        connect().execute(
            "DELETE FROM docs WHERE collection = ? AND id = ?", (collection, doc_id)
        )


def clear(collection: str) -> None:
    with _lock:
        connect().execute("DELETE FROM docs WHERE collection = ?", (collection,))


def kv_get(key: str, default: Any = None) -> Any:
    with _lock:
        row = connect().execute("SELECT value FROM kv WHERE key = ?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def kv_set(key: str, value: Any) -> None:
    with _lock:
        connect().execute(
            "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, json.dumps(value, ensure_ascii=False)),
        )


def kv_delete(key: str) -> None:
    with _lock:
        connect().execute("DELETE FROM kv WHERE key = ?", (key,))


def collections_snapshot(names: list[str]) -> dict[str, list[dict[str, Any]]]:
    return {name: all(name) for name in names}


def restore_collections(
    snapshot: dict[str, list[dict[str, Any]]], id_field: str = "id"
) -> None:
    for name, docs in snapshot.items():
        clear(name)
        put_many(name, [(d[id_field], d) for d in docs])
