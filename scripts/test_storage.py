import os
import tempfile
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

with tempfile.TemporaryDirectory() as temporary:
    os.environ["DATA_DIR"] = str(Path(temporary) / "data")
    os.environ["LOG_DIR"] = str(Path(temporary) / "logs")
    from storage import add_log, connect, get_logs, init_db, secret_key

    init_db()
    key = secret_key()
    assert len(key) >= 32
    event_id = add_log("INFO", "SmokeTest", "HamburburBox storage smoke test")
    rows = get_logs(after=event_id - 1, limit=1)
    assert len(rows) == 1 and rows[0]["message"] == "HamburburBox storage smoke test"
    with connect() as connection:
        tables = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"users", "inventions", "courier_orders", "courier_attempts", "event_logs"}.issubset(tables)
    assert (Path(temporary) / "logs" / "hamburburbox.log").is_file()
    print("SQLite schema, persistent secret, event stream storage and file log: OK")
