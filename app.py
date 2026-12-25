from __future__ import annotations

import argparse
import hashlib
import io
import json
import logging
import os
import re
import secrets
import sqlite3
import time
import uuid
from functools import wraps
from pathlib import Path
from urllib.parse import quote

from flask import Flask, Response, jsonify, request, send_file, send_from_directory, session, stream_with_context
from werkzeug.security import check_password_hash, generate_password_hash

from helper import local_answer
from storage import DATA_DIR, add_log, connect, get_logs, init_db, load_dotenv, secret_key, utc_now

ROOT = Path(__file__).resolve().parent
load_dotenv()
init_db()

app = Flask(__name__, static_folder="static")
app.config.update(
    SECRET_KEY=secret_key(),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("COOKIE_SECURE", "0").lower() in ("1", "true", "yes"),
    MAX_CONTENT_LENGTH=6 * 1024 * 1024,
)


class EventLogHandler(logging.Handler):
    def emit(self, record):
        if record.levelno < logging.WARNING:
            return
        try:
            add_log(record.levelname, "Server", self.format(record))
        except Exception:
            pass


_event_handler = EventLogHandler()
_event_handler.setLevel(logging.WARNING)
_event_handler.setFormatter(logging.Formatter("%(message)s"))
app.logger.addHandler(_event_handler)

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,24}$")
ID_RE = re.compile(r"^[a-f0-9]{24}$")
MAX_INVENTION_BYTES = 5 * 1024 * 1024
VALID_VISIBILITY = {"public", "unlisted", "private"}


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    with connect() as con:
        row = con.execute(
            "SELECT id, username, discord_id, discord_name, role, created_at FROM users WHERE id=?",
            (user_id,),
        ).fetchone()
    return dict(row) if row else None


def login_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        if not current_user():
            return jsonify({"error": "Sign in to continue"}), 401
        return fn(*args, **kwargs)
    return wrapped


def admin_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify({"error": "Sign in to continue"}), 401
        if user.get("role") != "admin":
            return jsonify({"error": "Administrator access is required."}), 403
        return fn(*args, **kwargs)
    return wrapped


def parse_json_body():
    try:
        payload = request.get_json(force=True)
    except (ValueError, TypeError):
        return None, (jsonify({"error": "Request body must be valid JSON"}), 400)
    if not isinstance(payload, dict):
        return None, (jsonify({"error": "Request body must be a JSON object"}), 400)
    return payload, None


def find_root(document: dict):
    if isinstance(document.get("rootItem"), dict) and document["rootItem"].get("itemID"):
        return document["rootItem"]
    if isinstance(document.get("item"), dict) and document["item"].get("itemID"):
        return document["item"]
    if document.get("itemID"):
        return document
    docs = document.get("documents")
    if isinstance(docs, list) and docs:
        active_id = str(document.get("activeDocumentId", ""))
        selected = next((item for item in docs if isinstance(item, dict) and str(item.get("id", "")) == active_id), None)
        if selected is None:
            selected = next((item for item in docs if isinstance(item, dict)), None)
        if selected:
            root = selected.get("root")
            if isinstance(root, dict) and root.get("itemID"):
                return root
    return None


def validate_invention(raw):
    if isinstance(raw, str):
        if len(raw.encode("utf-8")) > MAX_INVENTION_BYTES:
            raise ValueError("Invention JSON is larger than 5 MiB")
        try:
            document = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}") from exc
    else:
        document = raw
        encoded = json.dumps(document, ensure_ascii=False).encode("utf-8")
        if len(encoded) > MAX_INVENTION_BYTES:
            raise ValueError("Invention JSON is larger than 5 MiB")
    if not isinstance(document, dict):
        raise ValueError("The invention must be a JSON object")
    root = find_root(document)
    if not root:
        raise ValueError("This file has no recognised game item root. Expected itemID, rootItem, item, or a workspace documents[].root item.")
    maximum = min(250, max(1, int(os.environ.get("MAX_BUILD_ITEMS", "100"))))
    pending = [root]
    seen = 0
    while pending and seen <= maximum:
        node = pending.pop()
        if not isinstance(node, dict):
            continue
        seen += 1
        for key in ("children", "stuckChildren"):
            children = node.get(key)
            if isinstance(children, list):
                for child in children:
                    if isinstance(child, dict):
                        pending.append(child.get("item") if isinstance(child.get("item"), dict) else child)
    if seen > maximum:
        raise ValueError(f"This build contains more than {maximum} item nodes. Reduce the build size before uploading.")
    return document


def clean_tags(value):
    if isinstance(value, str):
        values = value.split(",")
    elif isinstance(value, list):
        values = value
    else:
        values = []
    out = []
    for tag in values:
        clean = re.sub(r"[^A-Za-z0-9 _-]", "", str(tag)).strip()[:28]
        if clean and clean.lower() not in {x.lower() for x in out}:
            out.append(clean)
        if len(out) >= 5:
            break
    return out


def invention_row(row, include_content=False):
    result = dict(row)
    try:
        result["tags"] = json.loads(result.get("tags") or "[]")
    except ValueError:
        result["tags"] = []
    if include_content:
        try:
            result["document"] = json.loads(result.pop("content"))
        except ValueError:
            result["document"] = {}
    else:
        result.pop("content", None)
    return result


def can_view(row, user):
    return row and (row["visibility"] in ("public", "unlisted") or (user and row["owner_id"] == user["id"]))


def fetch_invention(invention_id):
    with connect() as con:
        return con.execute(
            "SELECT i.*, u.username AS creator FROM inventions i JOIN users u ON u.id=i.owner_id WHERE i.id=?",
            (invention_id,),
        ).fetchone()


def create_revision(con, row):
    con.execute(
        "INSERT INTO revisions(invention_id, owner_id, title, description, tags, visibility, content, created_at) VALUES(?,?,?,?,?,?,?,?)",
        (row["id"], row["owner_id"], row["title"], row["description"], row["tags"], row["visibility"], row["content"], utc_now()),
    )


def log_api(source: str, message: str, level: str = "INFO"):
    add_log(level, source, message)


@app.after_request
def add_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.errorhandler(413)
def too_large(_error):
    return jsonify({"error": "Upload too large. Maximum invention file size is 5 MiB."}), 413


@app.get("/")
def home():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/logs")
def logs_page():
    user = current_user()
    if not user:
        return send_from_directory(app.static_folder, "logs.html")
    if user.get("role") != "admin":
        return Response("Administrator access is required to view server logs.", status=403, mimetype="text/plain")
    return send_from_directory(app.static_folder, "logs.html")


@app.get("/api/health")
def health():
    try:
        with connect() as con:
            con.execute("SELECT 1").fetchone()
        return jsonify({"ok": True, "service": "HamburburBox", "time": utc_now(), "discordConfigured": bool(os.environ.get("DISCORD_BOT_TOKEN"))})
    except sqlite3.Error as exc:
        return jsonify({"ok": False, "error": str(exc)}), 503


@app.get("/api/me")
def me():
    user = current_user()
    return jsonify({"user": user})


@app.post("/api/register")
def register():
    payload, error = parse_json_body()
    if error:
        return error
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    if not USERNAME_RE.fullmatch(username):
        return jsonify({"error": "Username must be 3–24 letters, numbers or underscores."}), 400
    if len(password) < 8 or len(password) > 160:
        return jsonify({"error": "Password must be 8–160 characters."}), 400
    try:
        with connect() as con:
            first_user = con.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
            cur = con.execute(
                "INSERT INTO users(username,password_hash,role,created_at) VALUES(?,?,?,?)",
                (username, generate_password_hash(password), "admin" if first_user else "user", utc_now()),
            )
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "That username is already taken."}), 409
    session.clear()
    session["user_id"] = user_id
    log_api("Auth", f"Account created: {username}")
    return jsonify({"user": current_user()}), 201


@app.post("/api/login")
def login():
    payload, error = parse_json_body()
    if error:
        return error
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    with connect() as con:
        row = con.execute("SELECT id,username,password_hash FROM users WHERE username=? COLLATE NOCASE", (username,)).fetchone()
    if not row or not check_password_hash(row["password_hash"], password):
        log_api("Auth", f"Failed login for {username or 'empty username'}", "WARNING")
        return jsonify({"error": "Username or password is incorrect."}), 401
    session.clear()
    session["user_id"] = row["id"]
    log_api("Auth", f"Signed in: {row['username']}")
    return jsonify({"user": current_user()})


@app.post("/api/logout")
def logout():
    user = current_user()
    session.clear()
    if user:
        log_api("Auth", f"Signed out: {user['username']}")
    return jsonify({"ok": True})


@app.post("/api/me/discord-code")
@login_required
def discord_code():
    user = current_user()
    code = "".join(str(secrets.randbelow(10)) for _ in range(8))
    code_hash = hashlib.sha256(code.encode("ascii")).hexdigest()
    expiry = time.time() + 300
    with connect() as con:
        con.execute("DELETE FROM discord_codes WHERE user_id=? OR expires_at<?", (user["id"], time.time()))
        con.execute("INSERT INTO discord_codes(code_hash,user_id,expires_at) VALUES(?,?,?)", (code_hash, user["id"], expiry))
    log_api("Auth", f"Discord link code created for {user['username']}")
    return jsonify({"code": code, "expiresIn": 300})


@app.get("/api/inventions")
def list_inventions():
    query = request.args.get("q", "").strip()[:80]
    tag = request.args.get("tag", "").strip()[:28]
    limit = min(60, max(1, request.args.get("limit", default=30, type=int)))
    user = current_user()
    params = []
    where = []
    if request.args.get("mine") == "1":
        if not user:
            return jsonify({"error": "Sign in to see your Workshop"}), 401
        where.append("i.owner_id=?")
        params.append(user["id"])
    else:
        where.append("i.visibility='public'")
    if query:
        where.append("(i.title LIKE ? OR i.description LIKE ? OR i.tags LIKE ?)")
        like = f"%{query}%"
        params.extend([like, like, like])
    if tag:
        where.append("i.tags LIKE ?")
        params.append(f"%{tag}%")
    params.append(limit)
    with connect() as con:
        rows = con.execute(
            "SELECT i.id,i.owner_id,i.title,i.description,i.tags,i.visibility,i.parent_id,i.downloads,i.likes,i.created_at,i.updated_at,u.username AS creator "
            "FROM inventions i JOIN users u ON u.id=i.owner_id WHERE " + " AND ".join(where) + " ORDER BY i.updated_at DESC LIMIT ?",
            params,
        ).fetchall()
    return jsonify({"inventions": [invention_row(row) for row in rows]})


@app.get("/api/inventions/<invention_id>")
def get_invention(invention_id):
    row = fetch_invention(invention_id)
    user = current_user()
    if not can_view(row, user):
        return jsonify({"error": "Invention not found or private"}), 404
    return jsonify({"invention": invention_row(row, include_content=True)})


@app.post("/api/inventions")
@login_required
def create_invention():
    payload, error = parse_json_body()
    if error:
        return error
    try:
        document = validate_invention(payload.get("document"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    title = str(payload.get("title", "Untitled invention")).strip()[:80] or "Untitled invention"
    description = str(payload.get("description", "")).strip()[:1200]
    visibility = str(payload.get("visibility", "private"))
    if visibility not in VALID_VISIBILITY:
        return jsonify({"error": "Visibility must be public, unlisted or private."}), 400
    tags = clean_tags(payload.get("tags"))
    invention_id = uuid.uuid4().hex[:24]
    now = utc_now()
    with connect() as con:
        con.execute(
            "INSERT INTO inventions(id,owner_id,title,description,tags,visibility,content,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (invention_id, current_user()["id"], title, description, json.dumps(tags), visibility, json.dumps(document, ensure_ascii=False, separators=(",", ":")), now, now),
        )
    log_api("Workshop", f"Created invention '{title}' ({visibility})")
    return jsonify({"invention": invention_row(fetch_invention(invention_id))}), 201


@app.put("/api/inventions/<invention_id>")
@login_required
def update_invention(invention_id):
    payload, error = parse_json_body()
    if error:
        return error
    row = fetch_invention(invention_id)
    user = current_user()
    if not row or row["owner_id"] != user["id"]:
        return jsonify({"error": "You do not own this invention."}), 404
    try:
        document = validate_invention(payload.get("document"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    title = str(payload.get("title", row["title"])).strip()[:80] or "Untitled invention"
    description = str(payload.get("description", row["description"])).strip()[:1200]
    visibility = str(payload.get("visibility", row["visibility"]))
    if visibility not in VALID_VISIBILITY:
        return jsonify({"error": "Visibility must be public, unlisted or private."}), 400
    tags = clean_tags(payload.get("tags", row["tags"]))
    encoded = json.dumps(document, ensure_ascii=False, separators=(",", ":"))
    with connect() as con:
        old = con.execute("SELECT * FROM inventions WHERE id=?", (invention_id,)).fetchone()
        create_revision(con, old)
        con.execute(
            "UPDATE inventions SET title=?,description=?,tags=?,visibility=?,content=?,updated_at=? WHERE id=?",
            (title, description, json.dumps(tags), visibility, encoded, utc_now(), invention_id),
        )
    log_api("Workshop", f"Updated invention '{title}' ({invention_id})")
    return jsonify({"invention": invention_row(fetch_invention(invention_id))})


@app.post("/api/inventions/<invention_id>/remix")
@login_required
def remix_invention(invention_id):
    source = fetch_invention(invention_id)
    user = current_user()
    if not can_view(source, user):
        return jsonify({"error": "Invention not found or private"}), 404
    source_doc = json.loads(source["content"])
    new_id = uuid.uuid4().hex[:24]
    now = utc_now()
    title = ("Remix of " + source["title"])[:80]
    with connect() as con:
        con.execute(
            "INSERT INTO inventions(id,owner_id,title,description,tags,visibility,content,parent_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
            (new_id, user["id"], title, source["description"], source["tags"], "private", json.dumps(source_doc, ensure_ascii=False, separators=(",", ":")), source["id"], now, now),
        )
    log_api("Workshop", f"{user['username']} remixed '{source['title']}'")
    return jsonify({"invention": invention_row(fetch_invention(new_id), include_content=True)}), 201


@app.delete("/api/inventions/<invention_id>")
@login_required
def delete_invention(invention_id):
    user = current_user()
    with connect() as con:
        row = con.execute("SELECT title,owner_id FROM inventions WHERE id=?", (invention_id,)).fetchone()
        if not row or row["owner_id"] != user["id"]:
            return jsonify({"error": "You do not own this invention."}), 404
        con.execute("DELETE FROM inventions WHERE id=?", (invention_id,))
    log_api("Workshop", f"Deleted invention '{row['title']}'")
    return jsonify({"ok": True})


@app.get("/api/inventions/<invention_id>/download")
def download_invention(invention_id):
    row = fetch_invention(invention_id)
    if not can_view(row, current_user()):
        return jsonify({"error": "Invention not found or private"}), 404
    with connect() as con:
        con.execute("UPDATE inventions SET downloads=downloads+1 WHERE id=?", (invention_id,))
    filename = re.sub(r"[^A-Za-z0-9_-]+", "_", row["title"]).strip("_")[:60] or "invention"
    body = row["content"].encode("utf-8")
    return send_file(io.BytesIO(body), mimetype="application/json", as_attachment=True, download_name=filename + ".json", max_age=0)


@app.post("/api/inventions/<invention_id>/like")
@login_required
def like_invention(invention_id):
    row = fetch_invention(invention_id)
    if not can_view(row, current_user()):
        return jsonify({"error": "Invention not found"}), 404
    user = current_user()
    with connect() as con:
        cur = con.execute("INSERT OR IGNORE INTO likes(user_id,invention_id,created_at) VALUES(?,?,?)", (user["id"], invention_id, utc_now()))
        if cur.rowcount:
            con.execute("UPDATE inventions SET likes=likes+1 WHERE id=?", (invention_id,))
    latest = fetch_invention(invention_id)
    return jsonify({"likes": latest["likes"]})


@app.get("/api/inventions/<invention_id>/revisions")
@login_required
def invention_revisions(invention_id):
    user = current_user()
    row = fetch_invention(invention_id)
    if not row or row["owner_id"] != user["id"]:
        return jsonify({"error": "You do not own this invention."}), 404
    with connect() as con:
        rows = con.execute("SELECT id,title,description,visibility,created_at FROM revisions WHERE invention_id=? ORDER BY id DESC LIMIT 100", (invention_id,)).fetchall()
    return jsonify({"revisions": [dict(item) for item in rows]})


@app.post("/api/courier/orders")
@login_required
def create_courier_order():
    payload, error = parse_json_body()
    if error:
        return error
    invention_id = str(payload.get("inventionId", ""))
    recipient = str(payload.get("recipient", "")).strip()[:48]
    if len(recipient) < 2:
        return jsonify({"error": "Enter the recipient's full in-game display name."}), 400
    user = current_user()
    row = fetch_invention(invention_id)
    if not row or row["owner_id"] != user["id"]:
        return jsonify({"error": "Courier orders can only be created from your own inventions."}), 403
    pin = "".join(str(secrets.randbelow(4) + 1) for _ in range(4))
    order_id = uuid.uuid4().hex[:20]
    with connect() as con:
        con.execute(
            "INSERT INTO courier_orders(id,owner_id,invention_id,recipient_name,pin_hash,status,created_at) VALUES(?,?,?,?,?,?,?)",
            (order_id, user["id"], invention_id, recipient, generate_password_hash(pin), "waiting", utc_now()),
        )
    log_api("Courier", f"Created order {order_id} for {recipient} ({row['title']})")
    return jsonify({"order": {"id": order_id, "title": row["title"], "recipient": recipient, "status": "waiting", "createdAt": utc_now()}, "pin": pin}), 201


@app.get("/api/courier/orders")
@login_required
def list_courier_orders():
    user = current_user()
    with connect() as con:
        rows = con.execute(
            "SELECT o.id,o.invention_id,o.recipient_name,o.status,o.created_at,o.claimed_at,i.title FROM courier_orders o JOIN inventions i ON i.id=o.invention_id WHERE o.owner_id=? ORDER BY o.created_at DESC LIMIT 100",
            (user["id"],),
        ).fetchall()
    return jsonify({"orders": [dict(row) for row in rows]})


@app.post("/api/courier/deliveries")
@login_required
def create_courier_delivery():
    upload = request.files.get("invention")
    if upload is None:
        return jsonify({"error": "Choose an invention .json file."}), 400
    filename = Path(upload.filename or "invention.json").name
    if Path(filename).suffix.lower() != ".json":
        return jsonify({"error": "Courier only accepts .json invention files."}), 400
    raw = upload.read(MAX_INVENTION_BYTES + 1)
    if not raw:
        return jsonify({"error": "The selected JSON file is empty."}), 400
    if len(raw) > MAX_INVENTION_BYTES:
        return jsonify({"error": "Invention JSON is larger than 5 MiB."}), 413
    try:
        document = validate_invention(raw.decode("utf-8-sig"))
    except UnicodeDecodeError:
        return jsonify({"error": "The JSON file must use UTF-8 encoding."}), 400
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    recipient = request.form.get("recipient", "").strip()[:48]
    target_room = request.form.get("roomCode", "").strip()[:48]
    if len(recipient) < 2 or any(ord(char) < 32 for char in recipient):
        return jsonify({"error": "Enter the recipient's full in-game display name."}), 400
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,48}", target_room):
        return jsonify({"error": "Enter a valid room code using letters, numbers, hyphens or underscores."}), 400
    if request.form.get("confirmed") != "1":
        return jsonify({"error": "Confirm that the recipient has agreed to the delivery."}), 400

    user = current_user()
    delivery_id = uuid.uuid4().hex[:20]
    now = utc_now()
    encoded = json.dumps(document, ensure_ascii=False, separators=(",", ":"))
    with connect() as con:
        con.execute(
            "INSERT INTO courier_deliveries(id,owner_id,file_name,recipient_name,target_room,return_room,content,status,stage,created_at,updated_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (delivery_id, user["id"], filename, recipient, target_room, "BURGERBOT", encoded,
             "queued", "Waiting for an in-game courier client", now, now),
        )
    log_api("Courier", f"Delivery {delivery_id} queued for {recipient} in room {target_room}")
    return jsonify({
        "delivery": {
            "id": delivery_id,
            "fileName": filename,
            "recipient": recipient,
            "targetRoom": target_room,
            "returnRoom": "BURGERBOT",
            "status": "queued",
            "stage": "Waiting for an in-game courier client",
            "createdAt": now,
        },
        "message": "Delivery request queued. The game-side room and spawn adapter is not connected in this build.",
    }), 202


@app.get("/api/courier/deliveries")
@login_required
def list_courier_deliveries():
    user = current_user()
    with connect() as con:
        rows = con.execute(
            "SELECT id,file_name,recipient_name,target_room,return_room,status,stage,error_message,created_at,updated_at "
            "FROM courier_deliveries WHERE owner_id=? ORDER BY created_at DESC LIMIT 50",
            (user["id"],),
        ).fetchall()
    return jsonify({"deliveries": [dict(row) for row in rows]})


@app.delete("/api/courier/deliveries/<delivery_id>")
@login_required
def cancel_courier_delivery(delivery_id):
    user = current_user()
    with connect() as con:
        changed = con.execute(
            "UPDATE courier_deliveries SET status='cancelled',stage='Cancelled by owner',updated_at=? "
            "WHERE id=? AND owner_id=? AND status='queued'",
            (utc_now(), delivery_id, user["id"]),
        ).rowcount
    if not changed:
        return jsonify({"error": "Delivery was not found or is no longer queued."}), 409
    log_api("Courier", f"Delivery {delivery_id} cancelled by {user['username']}")
    return jsonify({"ok": True, "status": "cancelled"})


@app.post("/api/courier/claim")
@login_required
def claim_courier_order():
    payload, error = parse_json_body()
    if error:
        return error
    order_id = str(payload.get("orderId", ""))
    pin = str(payload.get("pin", ""))
    game_name = str(payload.get("gameName", "")).strip()[:48]
    user = current_user()
    if not game_name or len(pin) != 4:
        return jsonify({"error": "Enter the full in-game name and four-digit PIN."}), 400

    pin_failure = None
    with connect() as con:
        order = con.execute(
            "SELECT o.*,i.title,i.content FROM courier_orders o JOIN inventions i ON i.id=o.invention_id WHERE o.id=?",
            (order_id,),
        ).fetchone()
        if not order or order["status"] != "waiting":
            return jsonify({"error": "Order not found or already claimed."}), 404
        if game_name.casefold() != order["recipient_name"].casefold():
            return jsonify({"error": "That in-game name does not match the recipient on this order."}), 403
        attempt = con.execute(
            "SELECT attempts,locked_until FROM courier_attempts WHERE order_id=? AND actor_id=?",
            (order_id, user["id"]),
        ).fetchone()
        now = time.time()
        if attempt and attempt["locked_until"] > now:
            remaining = max(1, int(attempt["locked_until"] - now))
            return jsonify({"error": f"Too many incorrect PIN attempts. Try again in {remaining} seconds."}), 429
        if not check_password_hash(order["pin_hash"], pin):
            attempts = (int(attempt["attempts"]) if attempt else 0) + 1
            locked_until = now + 600 if attempts >= 5 else 0
            con.execute(
                "INSERT INTO courier_attempts(order_id,actor_id,attempts,locked_until) VALUES(?,?,?,?) "
                "ON CONFLICT(order_id,actor_id) DO UPDATE SET attempts=excluded.attempts,locked_until=excluded.locked_until",
                (order_id, user["id"], attempts, locked_until),
            )
            pin_failure = (429, "Too many incorrect PIN attempts. This order is locked for 10 minutes.") if locked_until else (403, "That PIN is incorrect.")
        else:
            changed = con.execute(
                "UPDATE courier_orders SET status='claimed',claimed_by=?,claimed_at=? WHERE id=? AND status='waiting'",
                (user["id"], utc_now(), order_id),
            ).rowcount
            if not changed:
                return jsonify({"error": "This order has already been claimed."}), 409
            con.execute("DELETE FROM courier_attempts WHERE order_id=?", (order_id,))

    if pin_failure:
        log_api("Courier", f"Incorrect or locked PIN attempt for order {order_id} by account {user['username']}", "WARNING")
        return jsonify({"error": pin_failure[1]}), pin_failure[0]
    log_api("Courier", f"Order {order_id} claimed by account {user['username']} for game name {game_name}")
    return jsonify({"ok": True, "status": "claimed", "title": order["title"], "document": json.loads(order["content"]), "notice": "Claimed in HamburburBox. This is not yet a confirmed in-game spawn."})


@app.post("/api/chat")
@login_required
def chat():
    payload, error = parse_json_body()
    if error:
        return error
    message = str(payload.get("message", "")).strip()[:4000]
    history = payload.get("history") if isinstance(payload.get("history"), list) else []
    if not message:
        return jsonify({"error": "Type a message first."}), 400
    log_api("Helper", f"Question received from {current_user()['username']}: {message[:140]}")
    answer = local_answer(message, history)
    log_api("Helper", "Reply sent")
    return jsonify({"reply": answer, "model": os.environ.get("OLLAMA_MODEL") or "local fallback"})


@app.get("/api/logs")
@admin_required
def logs_json():
    after = request.args.get("after", 0, type=int)
    limit = request.args.get("limit", 100, type=int)
    return jsonify({"logs": get_logs(after=after, limit=limit)})


@app.get("/api/logs/stream")
@admin_required
def logs_stream():
    after = request.args.get("after", 0, type=int)

    @stream_with_context
    def generate():
        cursor = max(0, after)
        last_heartbeat = time.monotonic()
        while True:
            rows = get_logs(cursor, 100)
            if rows:
                for row in rows:
                    cursor = row["id"]
                    yield f"id: {cursor}\nevent: log\ndata: {json.dumps(row, ensure_ascii=False)}\n\n"
            elif time.monotonic() - last_heartbeat >= 15:
                yield ": heartbeat\n\n"
                last_heartbeat = time.monotonic()
            time.sleep(0.7)

    return Response(generate(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/discord/status")
@login_required
def discord_status():
    user = current_user()
    return jsonify({"configured": bool(os.environ.get("DISCORD_BOT_TOKEN")), "linked": bool(user.get("discord_id")), "discordName": user.get("discord_name")})


@app.get("/api/version")
def version():
    return jsonify({"name": "HamburburBox", "version": "0.2.0-dev", "features": ["forge-json", "workshop", "remix", "courier-delivery-queue", "live-logs", "discord-helper"]})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="HamburburBox web service")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()
    add_log("INFO", "Server", f"HamburburBox starting at http://{args.host}:{args.port}")
    app.run(host=args.host, port=args.port, debug=False, threaded=True)
