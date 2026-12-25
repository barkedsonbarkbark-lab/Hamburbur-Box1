# HamburburBox

An Animal Company invention platform with a Forge JSON editor/preview, community Workshop, remix and revision history, a Courier request queue, optional Discord slash-command helper, and a live `/logs` dashboard.

## Quick start on Windows 10/11

1. Install Python 3.10 or newer and make sure the Python Launcher (`py`) is available.
2. Extract this folder somewhere writable.
3. Double-click `START_HAMBURBURBOX.bat`.
4. The first start creates `.venv`, installs dependencies and opens the HamburburBox launcher.
5. Press **Start HamburburBox**. It starts the web service and the Discord helper if `DISCORD_BOT_TOKEN` is configured.
6. Open the dashboard at `http://127.0.0.1:8765` and create an account. Open live logs at `http://127.0.0.1:8765/logs`.

The launcher includes Start, Stop, Open dashboard, Open Funnel, Open logs, Open `.env`, process output and a test-log button. Detailed events are also appended to `logs/hamburburbox.log` and stored in the SQLite database.

## Features in 0.2.0-dev

### Forge
- Browse the 834 item IDs captured from the supplied Mikeybox editor page, with search and category filters.
- Import game invention JSON or a multi-document workspace and keep its original JSON structure.
- Create a root, attach child parts, select them in the hierarchy and adjust attachment position/rotation with a 3D transform gizmo.
- Edit scale modifier, hue, saturation, state and ammo fields.
- Edit the separate stored-inventory `children` array for supported backpack, quiver, crossbow and pouch-style containers.
- Save builds to Workshop or download the edited JSON.

The supplied ZIPs contained the editor page, CSS and JavaScript, but not the referenced `item_thumbnails/`, exported GLB models, game attachment-frame manifests or supporting rule modules. The current Forge therefore uses primitive 3D stand-ins and links to the captured thumbnail URL when available. It does not yet reproduce Mikeybox's game-specific attachment-frame conversion, exact prefab rendering, advanced validation, timeline or full workspace tools.

### Workshop
- Public, unlisted and private builds.
- Search, creator names, tags, likes and download counts.
- Private My Workshop page, direct downloads and remix copies.
- Revision snapshots on every edit.
- Ownership checks on edits and deletes.

### Courier
- Upload an original `.json` invention file, enter a recipient's in-game name and target room code, then queue a delivery request.
- Set the return room to `BURGERBOT`.
- Validate the JSON before it is stored and retain the original invention structure.
- Show the request's queued status in the Courier history.

**Important:** this is the web request queue only. The current native `.so` does not yet poll the queue, join the target room, wait up to two minutes, spawn the invention or return to `BURGERBOT`. Those game-side steps require the native adapter and private-room headset testing.

### Discord Helper
- Optional Discord bot started automatically by the desktop launcher when a token is configured.
- Slash commands: `/help`, `/workshop`, `/status`, `/connect`, `/mybuilds`, `/ask` and administrator-only `/logs`.
- `/connect` links a website account using an expiring one-time code from Account settings.
- Does not read ordinary channel messages, monitor DMs, or collect voice chat.

### Helper AI
By default, the Helper uses a small built-in response set. For local AI, install Ollama, pull a model, and set `OLLAMA_MODEL` in `.env`, for example `OLLAMA_MODEL=llama3.2:3b`. Prompts go only to the local Ollama URL in `OLLAMA_URL`; there is no paid cloud AI fallback.

### Live logs
- Visit `/logs` while signed in.
- Events stream over Server-Sent Events at `/api/logs/stream`.
- Filter INFO/WARNING/ERROR, pause/resume, clear the view and export text.
- The Discord administrator can also use `/logs`.
- The first account on a fresh database becomes administrator. Only that account can view server logs. Do not expose this page on an untrusted public host without HTTPS and strong account passwords.

## Configuration

On first start, the launcher copies `.env.example` to `.env`. Important settings:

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

Keep `HOST=127.0.0.1` for local-only use. To connect a Quest/phone over your home network, change `HOST=0.0.0.0` and set `PUBLIC_BASE_URL` to your PC's LAN URL. Allow the port only on your trusted LAN and do not port-forward it to the public internet. For public hosting, use HTTPS behind a reverse proxy, set a long random `SECRET_KEY`, set `COOKIE_SECURE=1`, configure `PUBLIC_BASE_URL` to the HTTPS address and protect server/database backups. Do not publish `.env`, `data/`, signing keys or logs.

## Ubuntu Desktop one-liner

From the repository folder:

```bash
sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-tk python3-pip openssl && chmod +x START_HAMBURBURBOX.sh && ./START_HAMBURBURBOX.sh
```

To clone and start from scratch:

```bash
git clone https://github.com/barkedsonbarkbark-lab/Hamburbur-Box1.git && cd Hamburbur-Box1 && sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-tk python3-pip openssl && chmod +x START_HAMBURBURBOX.sh && ./START_HAMBURBURBOX.sh
```

The desktop launcher has Start, Stop, Open dashboard, Open logs, Open `.env` and test-event controls. On a headless server, use Docker Compose instead of Tkinter.

## Android launcher and native build

The `android-app/` folder contains the HamburburBox Android WebView launcher. It opens the public Funnel URL by default and lets you change the server address; it does not host the server on the headset.

The GitHub Actions workflow in `.github/workflows/build.yml` builds:
- `HamburburBox.apk`: the Android WebView launcher.
- `libHamburburAC.so`: an ARM64 Android native library compiled from the public upstream `barkedsonbarkbark-lab/Hamburbur.AC-main` repository.

Every push to `main` runs backend/browser checks and the Android builds. Both files are uploaded as a 30-day GitHub Actions artifact. Push a version tag such as `v0.1.0` to publish a GitHub Release containing both files. Find downloads under **Actions → Build HamburburBox APK and Hamburbur.AC native library → Artifacts**, or under **Releases** after tagging.

The native `.so` is still built from upstream Hamburbur.AC. It has not yet been extended with a HamburburBox Courier client. See `native/README.md` for the native integration boundary.

## Docker hosting

Run the setup script on Ubuntu/Debian with Docker Engine and the Docker Compose plugin installed:

```sh
chmod +x setup.sh && ./setup.sh
```

It securely prompts for a Tailscale auth key (input is hidden), stores it in a separate `.env.tailscale` file with restricted permissions, builds the stack, and attempts to enable a persistent public HTTPS Funnel to the HamburburBox web service. The Docker hostname conflict is avoided by using `TS_HOSTNAME=hamburburbox` rather than setting a Docker `hostname` on a service using `network_mode: service:web`. The web container does not publish port 8080 on the host; the Tailscale sidecar reaches it through the shared network namespace and Funnel is the public entry point. Create an auth key at https://login.tailscale.com/admin/settings/keys. Keep `.env` and `.env.tailscale` private; never commit or share the key.

Funnel requires MagicDNS, HTTPS certificates, and an allowed Funnel node attribute in your tailnet policy. It publishes the site to the public internet over HTTPS, not just to your tailnet. Tailscale serves Funnel on public HTTPS ports 443, 8443, or 10000 and proxies to the local app port 8080. If automatic setup is rejected, enable Funnel for the node in the Tailscale admin console and run:

```sh
docker compose exec tailscale tailscale funnel --bg --yes 8080
docker compose exec tailscale tailscale funnel status
```

The setup script sets `COOKIE_SECURE=1` and attempts to set `PUBLIC_BASE_URL` from the Funnel status output. Use a strong account password, keep admin credentials private, and back up the persistent data volume.

To start without the setup prompt, create `.env` from `.env.example` and create a private `.env.tailscale` file containing `TS_AUTHKEY=your-key`, then run:

```sh
docker compose up -d --build
docker compose exec tailscale tailscale funnel --bg --yes 8080
```

To also run the Discord helper:

```sh
docker compose --profile discord up -d --build
```

The SQLite database and account/build/order data live in the `hamburburbox-data` volume. Back it up before changing versions.

## Tests

With dependencies installed:

```powershell
.\\.venv\\Scripts\\python.exe -m unittest discover -s tests -v
```

## Current limitations

- The game-specific 3D model pack and Mikeybox rule/attachment manifests were not present in the supplied ZIPs, so Forge currently displays editable stand-in geometry.
- No multiplayer live co-editing or timeline actor editor.
- No native game-side Courier bridge yet; the claim system is web-side only.
- No Discord moderation, bans, ban appeals or voice recording.
- Public hosting needs HTTPS, strong secrets, backups and a suitable moderation/anti-abuse policy before inviting users.

See `PLAN.md` for the staged development roadmap.
