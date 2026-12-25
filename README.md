# HamburburBox

An independent Animal Company invention platform with a Forge JSON editor/preview, community Workshop, remix and revision history, protected Courier claims, optional Discord slash-command helper, and a live `/logs` dashboard.

## Quick start on Windows 10/11

1. Install Python 3.10 or newer and make sure the Python Launcher (`py`) is available.
2. Extract this folder somewhere writable.
3. Double-click `START_HAMBURBURBOX.bat`.
4. The first start creates `.venv`, installs dependencies and opens the HamburburBox launcher.
5. Press **Start HamburburBox**. It starts the web service and the Discord helper if `DISCORD_BOT_TOKEN` is configured.
6. Open the dashboard at `http://127.0.0.1:8765` and create an account. Open live logs at `http://127.0.0.1:8765/logs`.

The launcher includes Start, Stop, Open dashboard, Open logs, Open `.env`, process output and a test-log button. Detailed events are also appended to `logs/hamburburbox.log` and stored in the SQLite database.

## Features in 0.1.0

### Forge
- Import Animal Company invention JSON and multi-invention workspace JSON.
- Validate that a supported `itemID` root can be found before saving.
- Edit original JSON, format it, edit title/description/tags and choose visibility.
- Inspect a structural hierarchy and a generic 3D scene preview.
- Preserve the original uploaded game JSON when saving, downloading and remixing.

The 3D scene uses generic shapes to visualize the hierarchy. It is not a game-model viewer and does not simulate Animal Company physics. Exact model rendering, transform gizmos, attachment editing and timeline actors remain future work.

### Workshop
- Public, unlisted and private builds.
- Search, creator names, tags, likes and download counts.
- Private My Workshop page, direct downloads and remix copies.
- Revision snapshots on every edit.
- Ownership checks on edits and deletes.

### Courier
- Create a package from one of your saved builds for a named in-game recipient.
- Generate a four-digit PIN using digits 1–4 and store only its password hash.
- Require the recipient to sign in, match the supplied game display name and claim once.
- Return the original invention JSON and record the claim.

**Important:** this release implements the web order and claim workflow, not an actual in-game courier. It does not join Photon rooms, verify a player's game account, or spawn items in Animal Company. The native adapter is documented under `native/README.md` and needs implementation and real-headset testing.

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

The `android-app/` folder contains the HamburburBox Android WebView launcher. It connects to a server URL entered in the app; it does not host the server on the headset.

The GitHub Actions workflow in `.github/workflows/build.yml` builds:
- `HamburburBox.apk`: the Android WebView launcher.
- `libHamburburAC.so`: an ARM64 Android native library compiled from the public upstream `barkedsonbarkbark-lab/Hamburbur.AC-main` repository.

Every push to `main` runs backend/browser checks and the Android builds. Both files are uploaded as a 30-day GitHub Actions artifact. Push a version tag such as `v0.1.0` to publish a GitHub Release containing both files. Find downloads under **Actions → Build HamburburBox APK and Hamburbur.AC native library → Artifacts**, or under **Releases** after tagging.

The native `.so` is the upstream Hamburbur.AC binary, not yet extended with a HamburburBox Courier client. See `native/README.md` for the native integration boundary.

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

- No game-specific 3D item model pack; Forge displays a structural placeholder preview.
- No multiplayer live co-editing or timeline actor editor.
- No native game-side Courier bridge yet; the claim system is web-side only.
- No Discord moderation, bans, ban appeals or voice recording.
- Public hosting needs HTTPS, strong secrets, backups and a suitable moderation/anti-abuse policy before inviting users.

See `PLAN.md` for the staged development roadmap.
