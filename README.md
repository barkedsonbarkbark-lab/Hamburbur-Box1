# HamburburBox

An independent Animal Company invention platform with a Forge JSON editor/preview, community Workshop, remix and revision history, protected Courier claims, optional Discord slash-command helper, and a live `/logs` dashboard.

## Quick start on Windows 10/11

1. Install Python 3.10 or newer and make sure the Python Launcher (`py`) is available.
2. Extract this folder somewhere writable.
3. Double-click `START_HAMBURBURBOX.bat`.
4. The first start creates `.venv`, installs dependencies and opens the HamburburBox launcher.
5. Press **Start HamburburBox**. It starts the web service and the Discord helper if `DISCORD_BOT_TOKEN` is configured.
6. Open the dashboard at `http://127.0.0.1:8765` and create an account. Open live logs at `http://127.0.0.1:8765/logs`.

The launcher includes Start, Stop, Open dashboard, Open `/logs`, Open `.env`, process output and a test-log button. Detailed events are also appended to `logs/hamburburbox.log` and stored in the SQLite database.

## Features in 0.1.0

### Forge

- Import Animal Company invention JSON and multi-invention workspace JSON.
- Validate that a supported `itemID` root can be found before saving.
- Edit the original JSON, format it, edit title/description/tags and choose visibility.
- Inspect a structural hierarchy and a generic 3D scene preview.
- Preserve the original uploaded game JSON when saving, downloading and remixing.

The 3D scene uses generic shapes to visualize the hierarchy. It is not a game-model viewer and does not simulate Animal Company physics. Exact model rendering, transform gizmos, attachment editing and timeline actors need the matching game model/attachment data and are later milestones.

### Workshop

- Public, unlisted and private builds.
- Search, creator names, tags, likes and download counts.
- Private My Workshop page, direct downloads and remix copies.
- Revision snapshots on every edit.
- Ownership checks on edits and deletes.

### Courier

- Create a package from one of your saved builds for a named in-game recipient.
- Generate a four-digit PIN using digits 1–4 and store only its password hash.
- Recipient must sign in, match the exact supplied game display name and claim once.
- Claim returns the original invention JSON and is recorded in the orders list.

**Important:** this release implements the web order and claim workflow, not an actual in-game courier. It does not join Photon rooms, verify a player's game account, or spawn items in Animal Company. The native adapter is documented under `native/README.md` and must be implemented and device-tested before calling a package “delivered”.

### Discord Helper

- Optional Discord bot started automatically by the desktop launcher when a token is configured.
- Slash commands: `/help`, `/workshop`, `/status`, `/connect`, `/mybuilds`, `/ask` and administrator-only `/logs`.
- `/connect` links a website account using an expiring one-time code from Account settings.
- It does not read ordinary channel messages, monitor DMs, or collect voice chat.

Create a Discord application and bot in the Discord Developer Portal, enable the bot, invite it with the `applications.commands` and `bot` scopes, then place the token in `.env`. Set `DISCORD_ADMIN_ID` to your numeric Discord user ID to allow `/logs`. Restart the desktop launcher after changing `.env`.

### Helper AI

By default, the Helper uses a small built-in response set. For local AI, install Ollama, pull a model, and set `OLLAMA_MODEL` in `.env`, for example `OLLAMA_MODEL=llama3.2:3b`. The server sends prompts only to the local Ollama URL in `OLLAMA_URL`; it does not call a paid cloud AI service.

### Live logs

- Visit `/logs` while signed in.
- Events stream over Server-Sent Events at `/api/logs/stream`.
- Filter INFO/WARNING/ERROR, pause/resume, clear the view and export text.
- Logs are also available to the Discord administrator through `/logs`.
- The first account created on a fresh database becomes the administrator; only that account can view the live logs page. Other registered users cannot read server logs. Do not expose it on an untrusted public host without HTTPS and strong account passwords.

## Configuration

On first start, the launcher copies `.env.example` to `.env`. Edit `.env` with a text editor. Important settings:

```env
HOST=127.0.0.1
PORT=8765
PUBLIC_BASE_URL=http://127.0.0.1:8765
SECRET_KEY=replace-this-with-a-long-random-secret
COOKIE_SECURE=0
DISCORD_BOT_TOKEN=
DISCORD_ADMIN_ID=0
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=
```

Keep the default `HOST=127.0.0.1` for local-only use. To connect a Quest/phone over your home network, change `HOST=0.0.0.0` and set `PUBLIC_BASE_URL` to your PC's LAN URL, for example `http://192.168.1.20:8765`; then enter that same URL in the Android launcher. Allow the port only on your trusted LAN and do not port-forward it to the public internet. For public hosting, use HTTPS behind a reverse proxy, set a long random `SECRET_KEY`, set `COOKIE_SECURE=1`, configure `PUBLIC_BASE_URL` to the HTTPS address and protect server/database backups. Do not publish `.env`, `data/`, signing keys or logs.

## Quick start on Ubuntu Desktop

Install the launcher prerequisites and start the desktop UI from the extracted project folder:

```bash
sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-tk python3-pip openssl && chmod +x START_HAMBURBURBOX.sh && ./START_HAMBURBURBOX.sh
```

The Ubuntu launcher has the same Start, Stop, Open dashboard, Open `/logs`, Open `.env` and test-event controls as Windows.

## Android launcher and native build

The `android-app/` folder contains the HamburburBox Android WebView launcher. It connects to a server URL entered in the app; it does not host the server on the headset. The GitHub Actions workflow builds this APK and an ARM64 `libHamburburAC.so` from the public upstream `Hamburbur.AC-main` source. On each push to `main`, both files are uploaded as a 30-day workflow artifact. Pushing a `v*` tag also publishes a GitHub Release.

The native `.so` in this first build is the upstream Hamburbur.AC binary, not yet extended with a HamburburBox Courier client. See `native/README.md` for the native integration boundary.

## Docker hosting

```sh
cp .env.example .env
```

Edit `.env` first. Then:

```sh
docker compose up -d --build
```

The web service listens on port `8080`. To also run the Discord helper:

```sh
docker compose --profile discord up -d --build
```

The SQLite database and account/build/order data live in the `hamburburbox-data` volume. Back it up before changing versions.

## Tests

With dependencies installed:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

## Repository split and Hamburbur.AC compatibility

This folder is designed to become a separate repository named `Hamburbur-Box`. It does not modify the existing Hamburbur.AC repository. The native loader compatibility notes refer to `src/Mods/Inventions.cpp` in Hamburbur.AC; see `native/README.md` before implementing any game-side adapter. The web app keeps source files and runtime data separate so the app can be deployed without exposing your original mod build/signing environment.

## Current limitations

- No game-specific 3D item model pack is included; Forge displays a structural placeholder preview.
- No multiplayer live co-editing or timeline actor editor yet.
- No native game-side Courier bridge yet; the claim system is web-side only.
- No Discord moderation, bans, ban appeals or voice recording.
- Public hosting needs HTTPS, strong secrets, backups and suitable moderation/anti-abuse policy before inviting users.

See `PLAN.md` for the staged development roadmap.

## Publishing the separate repository

Follow `GITHUB_SETUP.md` to create the `Hamburbur-Box` repository, push this project and trigger the APK + native `.so` build. The existing `Hamburbur.AC-main` repository is not modified by this package.
