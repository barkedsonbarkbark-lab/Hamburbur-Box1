from __future__ import annotations

import os
import secrets
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
_DB_LOCK = threading.RLock()


class ManagedConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


def load_dotenv(path: Path | None = None) -> None:
    path = path or ROOT / ".env"
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_dotenv()
DATA_DIR = Path(os.environ.get("DATA_DIR") or ROOT / "data").resolve()
LOG_DIR = Path(os.environ.get("LOG_DIR") or ROOT / "logs").resolve()
DB_PATH = DATA_DIR / "hamburburbox.sqlite3"
LOG_PATH = LOG_DIR / "hamburburbox.log"


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=15, check_same_thread=False, factory=ManagedConnection)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    con.execute("PRAGMA journal_mode=WAL")
    return con


def init_db() -> None:
    with _DB_LOCK, connect() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                discord_id TEXT UNIQUE,
                discord_name TEXT,
                role TEXT NOT NULL DEFAULT 'user',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS inventions (
                id TEXT PRIMARY KEY,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                visibility TEXT NOT NULL DEFAULT 'private',
                content TEXT NOT NULL,
                parent_id TEXT,
                downloads INTEGER NOT NULL DEFAULT 0,
                likes INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_inventions_visibility_updated
                ON inventions(visibility, updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_inventions_owner_updated
                ON inventions(owner_id, updated_at DESC);
            CREATE TABLE IF NOT EXISTS revisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invention_id TEXT NOT NULL REFERENCES inventions(id) ON DELETE CASCADE,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                tags TEXT NOT NULL,
                visibility TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS likes (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                invention_id TEXT NOT NULL REFERENCES inventions(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL,
                PRIMARY KEY(user_id, invention_id)
            );
            CREATE TABLE IF NOT EXISTS courier_orders (
                id TEXT PRIMARY KEY,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                invention_id TEXT NOT NULL REFERENCES inventions(id) ON DELETE CASCADE,
                recipient_name TEXT NOT NULL,
                pin_hash TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'waiting',
                claimed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                created_at TEXT NOT NULL,
                claimed_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_courier_owner_created
                ON courier_orders(owner_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS courier_deliveries (
                id TEXT PRIMARY KEY,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                file_name TEXT NOT NULL,
                recipient_name TEXT NOT NULL,
                target_room TEXT NOT NULL,
                return_room TEXT NOT NULL DEFAULT 'BURGERBOT',
                content TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                stage TEXT NOT NULL DEFAULT 'Waiting for an in-game courier client',
                error_message TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_courier_deliveries_owner_created
                ON courier_deliveries(owner_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS courier_attempts (
                order_id TEXT NOT NULL REFERENCES courier_orders(id) ON DELETE CASCADE,
                actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                attempts INTEGER NOT NULL DEFAULT 0,
                locked_until REAL NOT NULL DEFAULT 0,
                PRIMARY KEY(order_id, actor_id)
            );
            CREATE TABLE IF NOT EXISTS discord_codes (
                code_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS event_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                level TEXT NOT NULL,
                source TEXT NOT NULL,
                message TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_event_logs_created ON event_logs(id DESC);
            """
        )
        user_columns = {row[1] for row in con.execute("PRAGMA table_info(users)").fetchall()}
        if "role" not in user_columns:
            con.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
    (DATA_DIR / ".secret").parent.mkdir(parents=True, exist_ok=True)
    secret_path = DATA_DIR / ".secret"
    if not secret_path.exists():
        secret_path.write_text(secrets.token_urlsafe(48), encoding="utf-8")


def secret_key() -> str:
    configured = os.environ.get("SECRET_KEY", "").strip()
    if configured:
        return configured
    init_db()
    return (DATA_DIR / ".secret").read_text(encoding="utf-8").strip()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def add_log(level: str, source: str, message: str) -> int:
    created = utc_now()
    text = str(message).replace("\x00", "")[:4000]
    with _DB_LOCK, connect() as con:
        cur = con.execute(
            "INSERT INTO event_logs(created_at, level, source, message) VALUES(?,?,?,?)",
            (created, level.upper()[:12], source[:40], text),
        )
        log_id = int(cur.lastrowid)
        con.execute("DELETE FROM event_logs WHERE id < (SELECT COALESCE(MAX(id),0)-5000 FROM event_logs)")
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        log_file = LOG_DIR / "hamburburbox.log"
        with _DB_LOCK:
            if log_file.exists() and log_file.stat().st_size > 2 * 1024 * 1024:
                for index in (3, 2, 1):
                    older = LOG_DIR / f"hamburburbox.log.{index}"
                    newer = LOG_DIR / f"hamburburbox.log.{index + 1}"
                    if older.exists():
                        older.replace(newer)
                log_file.replace(LOG_DIR / "hamburburbox.log.1")
            with log_file.open("a", encoding="utf-8") as handle:
                handle.write(f"{created} [{level.upper()}] [{source}] {text}\n")
    except OSError:
        pass
    return log_id


def get_logs(after: int = 0, limit: int = 100) -> list[dict]:
    with connect() as con:
        rows = con.execute(
            "SELECT id, created_at, level, source, message FROM event_logs WHERE id > ? ORDER BY id ASC LIMIT ?",
            (max(0, int(after)), min(500, max(1, int(limit)))),
        ).fetchall()
    return [dict(row) for row in rows]


def latest_logs(limit: int = 100) -> list[dict]:
    with connect() as con:
        rows = con.execute(
            "SELECT id, created_at, level, source, message FROM event_logs ORDER BY id DESC LIMIT ?",
            (min(500, max(1, int(limit))),),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]
