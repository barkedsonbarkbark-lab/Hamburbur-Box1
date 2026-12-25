#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$(readlink -f "$0")")"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker Engine and the Docker Compose plugin first."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose v2 is required (docker compose)."
  exit 1
fi

if [[ ! -f .env ]]; then
  cp .env.example .env
fi
chmod 600 .env

if [[ -f .env.tailscale ]] && grep -q '^TS_AUTHKEY=.' .env.tailscale; then
  echo "Using the existing protected Tailscale auth key."
else
  echo "Create a Tailscale auth key at https://login.tailscale.com/admin/settings/keys"
  echo "Use a reusable key if this container must recover after its persistent volume is lost."
  printf "Tailscale auth key: "
  IFS= read -r -s TS_AUTHKEY
  printf "\n"

  if [[ -z "$TS_AUTHKEY" ]]; then
    echo "No auth key entered. Nothing was started."
    exit 1
  fi

  printf 'TS_AUTHKEY=%s\n' "$TS_AUTHKEY" > .env.tailscale
  unset TS_AUTHKEY
fi
chmod 600 .env.tailscale

if grep -q '^COOKIE_SECURE=' .env; then
  sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=1/' .env
else
  printf 'COOKIE_SECURE=1\n' >> .env
fi

mkdir -p logs
docker compose config --quiet

echo "Building and starting HamburburBox + Tailscale..."
docker compose up -d --build

echo "Waiting for Tailscale to authenticate..."
connected=0
for attempt in $(seq 1 30); do
  if docker compose exec -T tailscale tailscale status >/dev/null 2>&1; then
    connected=1
    break
  fi
  sleep 2
done

if [[ "$connected" -ne 1 ]]; then
  echo "Tailscale did not become ready. Check: docker compose logs tailscale"
  exit 1
fi

echo
echo "Enabling public HTTPS Funnel on the HamburburBox web service..."
if docker compose exec -T tailscale tailscale funnel --bg --yes 8080; then
  echo
  funnel_status="$(docker compose exec -T tailscale tailscale funnel status --json 2>/dev/null || docker compose exec -T tailscale tailscale funnel status 2>/dev/null || true)"
  printf '%s\n' "$funnel_status"
  funnel_url="$(printf '%s' "$funnel_status" | grep -Eo 'https://[A-Za-z0-9.-]+\.ts\.net' | head -n 1 || true)"
  if [[ -n "$funnel_url" ]]; then
    if grep -q '^PUBLIC_BASE_URL=' .env; then
      sed -i "s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=$funnel_url|" .env
    else
      printf 'PUBLIC_BASE_URL=%s\n' "$funnel_url" >> .env
    fi
    docker compose up -d
    echo "PUBLIC_BASE_URL set to $funnel_url"
  fi
else
  echo "Funnel was not enabled automatically."
  echo "Check MagicDNS, HTTPS certificates, and the Funnel node attribute in your Tailscale admin policy."
  echo "Then run: docker compose exec tailscale tailscale funnel --bg --yes 8080"
fi

echo
echo "Tailscale device status:"
docker compose exec -T tailscale tailscale status || true
echo
echo "Tailnet-only IP:"
docker compose exec -T tailscale tailscale ip -4 || true
echo
echo "Funnel exposes the app publicly over HTTPS. Copy the https://...ts.net URL shown by 'tailscale funnel status'."
echo "For safety, sign in with a strong password and do not share admin credentials."
