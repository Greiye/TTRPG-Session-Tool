#!/usr/bin/env bash
# Docker smoke test (CI job "docker"; runs on any Linux host with Docker):
#   docker build -t tavern-screen:ci . && test/docker-smoke.sh tavern-screen:ci
# Starts the image the way docs/operations.md says to, on throwaway volumes and ports, and checks that it
# serves, reports healthy, answers HTTPS, runs as non-root with read-only code, saves to its volume on
# `docker stop`, comes back with the same data, and that the backup tool works inside it.
set -euo pipefail

IMAGE="${1:-tavern-screen:ci}"
NAME="tavern-smoke-$$"
HTTP_PORT="${HTTP_PORT:-13000}"
HTTPS_PORT="${HTTPS_PORT_HOST:-13443}"
DATA_VOL="$NAME-data"
UP_VOL="$NAME-uploads"
FAIL=0

ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; FAIL=$((FAIL + 1)); }
check() { local msg="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$msg"; else bad "$msg"; fi; }

cleanup() {
  if [ "$FAIL" -gt 0 ] || [ "${1:-}" = err ]; then
    echo "--- container logs"; docker logs "$NAME" 2>&1 | tail -n 60 || true
  fi
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker volume rm -f "$DATA_VOL" "$UP_VOL" >/dev/null 2>&1 || true
}
trap 'cleanup err' ERR
trap cleanup EXIT

# Bridge networking with PUBLIC_HOST, as docs/operations.md describes for Docker Desktop. The HTTPS port is the
# same inside and out, because phones are redirected to PUBLIC_HOST:HTTPS_PORT.
start() {
  docker run -d --name "$NAME" "$@" \
    -p "127.0.0.1:$HTTP_PORT:3000" -p "127.0.0.1:$HTTPS_PORT:$HTTPS_PORT" \
    -e HTTPS_PORT="$HTTPS_PORT" -e PUBLIC_HOST=127.0.0.1 \
    -v "$DATA_VOL:/app/data" -v "$UP_VOL:/app/uploads" \
    -e DM_KEY=smokekey "$IMAGE" >/dev/null
}

# Wait for Docker's own HEALTHCHECK (Dockerfile) to call the container healthy. 90 s covers a cold runner.
wait_healthy() {
  local s=""
  for _ in $(seq 1 90); do
    s=$(docker inspect --format '{{.State.Health.Status}}' "$NAME" 2>/dev/null || echo missing)
    [ "$s" = healthy ] && return 0
    [ "$(docker inspect --format '{{.State.Running}}' "$NAME" 2>/dev/null)" = true ] || break
    sleep 1
  done
  echo "  last health status: $s"
  return 1
}

echo "=== docker smoke: $IMAGE"
start
if wait_healthy; then ok "container reports healthy (Dockerfile HEALTHCHECK)"; else bad "container reports healthy (Dockerfile HEALTHCHECK)"; exit 1; fi

BASE="http://127.0.0.1:$HTTP_PORT"
body=$(curl -fsS "$BASE/health")
echo "        /health: $body"
check "GET /health says ok" grep -q '"status":"ok"' <<<"$body"
want=$(node -p "require('./package.json').version")
check "GET /api/version matches package.json ($want)" grep -q "\"$want\"" <<<"$(curl -fsS "$BASE/api/version")"
# Only localhost skips the HTTPS redirect, and a request through Docker's port mapping isn't localhost.
loc=$(curl -sS -o /dev/null -w '%{redirect_url}' "$BASE/play")
check "phones are sent to PUBLIC_HOST over HTTPS ($loc)" test "$loc" = "https://127.0.0.1:$HTTPS_PORT/play"
check "DM page is served" grep -qi '<html' <<<"$(curl -kfsSL "$BASE/dm")"
check "phone page is served" grep -qi '<html' <<<"$(curl -kfsSL "$BASE/play")"
check "no bridge-network warning once PUBLIC_HOST is set" bash -c "! docker logs $NAME 2>&1 | grep -q 'bridge network'"
check "Socket.IO handshake answers" grep -q '"sid"' <<<"$(curl -fsS "$BASE/socket.io/?EIO=4&transport=polling")"
check "HTTPS port answers /health (self-signed cert)" curl -kfsS "https://127.0.0.1:$HTTPS_PORT/health"

uid=$(docker exec "$NAME" id -u)
if [ "$uid" != 0 ]; then ok "runs as a non-root user (uid $uid)"; else bad "runs as a non-root user (uid $uid)"; fi
if docker exec "$NAME" sh -c 'touch /app/server.js' 2>/dev/null; then bad "app code is read-only for the server user"; else ok "app code is read-only for the server user"; fi
check "HTTPS certificate is kept on the data volume" docker exec "$NAME" test -s /app/data/certs/tavern-cert.pem

# Backup inside the container (docs/operations.md). data/backups is skipped by the zip itself.
check "backup tool writes a zip inside the container" docker exec "$NAME" node tools/backup.js /app/data/backups
check "the backup zip is on the data volume" docker exec "$NAME" sh -c 'ls /app/data/backups/*.zip'

# docker stop sends SIGTERM: the server flushes its saves and exits 0 well inside the 10 s grace period.
t0=$(date +%s)
docker stop "$NAME" >/dev/null
secs=$(( $(date +%s) - t0 ))
code=$(docker inspect --format '{{.State.ExitCode}}' "$NAME")
if [ "$code" = 0 ] && [ "$secs" -lt 10 ]; then ok "docker stop is clean (exit $code in ${secs}s)"; else bad "docker stop is clean (exit $code in ${secs}s)"; fi
check "campaign saved to the volume on stop" docker run --rm -v "$DATA_VOL:/d" --entrypoint test "$IMAGE" -s /d/campaign.json

# Upgrade path: a new container on the same volumes comes back healthy with the same data.
docker rm "$NAME" >/dev/null
start
if wait_healthy; then ok "a new container on the same volumes is healthy"; else bad "a new container on the same volumes is healthy"; fi
check "the campaign survived the container swap" docker exec "$NAME" test -s /app/data/campaign.json

echo
if [ "$FAIL" -gt 0 ]; then echo "docker smoke: $FAIL failing"; exit 1; fi
echo "docker smoke: all passed"
