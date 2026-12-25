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

echo "Create a Tailscale auth key at https://login.tailscale.com/admin/settings/keys"
echo "Use a reusable key if you want this container to reconnect after it is recreated."
printf "Tailscale auth key: "
IFS= read -r -s TS_AUTHKEY
printf "\n"

if [[ -z "$TS_AUTHKEY" ]]; then
  echo "No auth key entered. Nothing was started."
  exit 1
fi

if grep -q '^TS_AUTHKEY=' .env; then
  sed -i '/^TS_AUTHKEY=/d' .env
fi
printf 'TS_AUTHKEY=%s\n' "$TS_AUTHKEY" >> .env
unset TS_AUTHKEY
chmod 600 .env

mkdir -p logs
echo "Building and starting HamburburBox + Tailscale..."
docker compose up -d --build

echo
echo "Container status:"
docker compose ps
echo
echo "Waiting for Tailscale to connect..."
sleep 5
docker compose exec -T tailscale tailscale status || true
echo
echo "HamburburBox is available on your tailnet at:"
docker compose exec -T tailscale tailscale ip -4 2>/dev/null | sed 's/$/:8080/' || true
echo
echo "Open http://<Tailscale-IP>:8080 from a device on your tailnet."
