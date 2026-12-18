#!/usr/bin/env bash
# Install, upgrade, roll back, back up and remove the TTRPG Session Tool as a systemd service on Linux.
# Run from a checkout of the repo, as root (docs/operations.md has the full runbook):
#
#   sudo deploy/install.sh              install, or upgrade to this checkout (rolls back by itself if unhealthy)
#   sudo deploy/install.sh rollback     go back to the previous release
#   sudo deploy/install.sh status       release, service state and /health
#   sudo deploy/install.sh backup [dir] zip data/ and uploads/ (default /var/lib/tavern-screen/data/backups)
#   sudo deploy/install.sh restore ZIP  stop, swap in a backup (the old data is kept aside), start
#   sudo deploy/install.sh uninstall    remove the service and code; keeps /var/lib/tavern-screen
#
# Layout: code in /opt/tavern-screen/releases/<release>, /opt/tavern-screen/current points at the live one;
# campaign in /var/lib/tavern-screen/{data,uploads}; settings in /etc/tavern-screen/tavern-screen.env.
# Overrides (mostly for tests): PREFIX, ETC_DIR, SVC_USER, SERVICE, KEEP (releases kept), NODE, HEALTH_WAIT.
set -euo pipefail

SERVICE="${SERVICE:-tavern-screen}"
PREFIX="${PREFIX:-/opt/$SERVICE}"
ETC_DIR="${ETC_DIR:-/etc/$SERVICE}"
ENV_FILE="$ETC_DIR/$SERVICE.env"
STATE_DIR="/var/lib/tavern-screen" # fixed by StateDirectory= in the unit
SVC_USER="${SVC_USER:-tavern}"
KEEP="${KEEP:-3}"
HEALTH_WAIT="${HEALTH_WAIT:-30}"
UNIT="/etc/systemd/system/$SERVICE.service"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

say() { printf '  %s\n' "$*"; }
die() { printf '  error: %s\n' "$*" >&2; exit 1; }

need_root() { [ "$(id -u)" = 0 ] || die "run as root (sudo $0 ${1:-})"; }
need_systemd() { [ -d /run/systemd/system ] || die "systemd is not running on this host; use Docker instead (docs/operations.md)"; }

find_node() {
  NODE="${NODE:-$(command -v node || true)}"
  [ -n "$NODE" ] && [ -x "$NODE" ] || die "Node.js 20+ not found. Install it (e.g. from NodeSource), or set NODE=/path/to/node"
  NODE="$(readlink -f "$NODE")"
  case "$NODE" in
    /home/* | /root/*) die "node is at $NODE; the service can't see home folders (ProtectHome). Install a system-wide Node 20+ or set NODE=" ;;
  esac
  local major
  major="$("$NODE" -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 20 ] || die "Node $("$NODE" -v) is too old; 20 or newer is needed"
  NPM="${NPM:-$(dirname "$NODE")/npm}"
  [ -x "$NPM" ] || NPM="$(command -v npm || true)"
  [ -n "$NPM" ] || die "npm not found next to $NODE"
}

env_value() { # env_value KEY DEFAULT: read a value from the env file
  local v=""
  [ -f "$ENV_FILE" ] && v="$(sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1)"
  printf '%s' "${v:-$2}"
}
health_url() { printf 'http://127.0.0.1:%s/health' "$(env_value PORT 3000)"; }

healthy() { # wait up to HEALTH_WAIT seconds for /health to answer 200
  local url i
  url="$(health_url)"
  for ((i = 0; i < HEALTH_WAIT; i++)); do
    if "$NODE" -e "fetch(process.argv[1]).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" "$url" 2>/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}

current_release() { [ -L "$PREFIX/current" ] && basename "$(readlink "$PREFIX/current")" || true; }
previous_release() { [ -f "$PREFIX/previous" ] && cat "$PREFIX/previous" || true; }

switch_to() { # atomically point current at a release
  ln -sfn "releases/$1" "$PREFIX/current.new"
  mv -Tf "$PREFIX/current.new" "$PREFIX/current"
}

ensure_user() {
  if ! id -u "$SVC_USER" >/dev/null 2>&1; then
    useradd --system --home-dir "$STATE_DIR" --no-create-home --shell /usr/sbin/nologin "$SVC_USER"
    say "made the service user $SVC_USER"
  fi
}

ensure_env_file() {
  install -d -m 0755 "$ETC_DIR"
  if [ ! -f "$ENV_FILE" ]; then
    k() { "$NODE" -e 'process.stdout.write(require("crypto").randomBytes(4).toString("hex"))'; }
    (umask 077; cat >"$ENV_FILE" <<EOF
# TTRPG Session Tool settings (docs/operations.md). After editing: sudo systemctl restart $SERVICE
PORT=3000
HTTPS_PORT=3443
# The address phones use (QR code). Leave unset to use this machine's first LAN address.
# PUBLIC_HOST=192.168.1.20
# Fixed keys, so the co-DM and remote DM links survive restarts. Change one to revoke its link.
DM_KEY=$(k)
CODM_KEY=$(k)
BATTLE_KEY=$(k)
SOCIAL_KEY=$(k)
MUSIC_KEY=$(k)
EOF
    )
    chown "root:$SVC_USER" "$ENV_FILE"
    chmod 0640 "$ENV_FILE"
    say "wrote $ENV_FILE (keys are secrets: root and $SVC_USER can read it)"
  fi
}

copy_source() { # copy the checkout's files (not node_modules, data or uploads) into $1
  mkdir -p "$1"
  if git -C "$SRC" rev-parse --git-dir >/dev/null 2>&1; then
    git -C "$SRC" ls-files -z --cached --others --exclude-standard | (cd "$SRC" && tar --null -T - -cf -) | tar -xf - -C "$1"
  else
    tar -C "$SRC" --exclude=./node_modules --exclude=./data --exclude=./uploads --exclude=./.git -cf - . | tar -xf - -C "$1"
  fi
  rm -rf "$1/data" "$1/uploads"
}

render_unit() {
  sed -e "s#@NODE@#$NODE#g" -e "s#@APP_DIR@#$PREFIX/current#g" -e "s#@ENV_FILE@#$ENV_FILE#g" -e "s#@USER@#$SVC_USER#g" \
    "$PREFIX/current/deploy/tavern-screen.service" >"$UNIT.new"
  mv -f "$UNIT.new" "$UNIT"
  chmod 0644 "$UNIT"
  systemctl daemon-reload
}

prune() { # keep the newest $KEEP releases, and always current and previous
  local cur prev r
  cur="$(current_release)"; prev="$(previous_release)"
  ls -1t "$PREFIX/releases" | tail -n +"$((KEEP + 1))" | while read -r r; do
    [ "$r" = "$cur" ] || [ "$r" = "$prev" ] || { rm -rf "${PREFIX:?}/releases/$r"; say "removed old release $r"; }
  done
}

journal_tail() { journalctl -u "$SERVICE" -n 30 --no-pager 2>/dev/null || true; }

cmd_install() {
  need_root install; need_systemd; find_node
  local version sha release dir old
  version="$("$NODE" -p "require('$SRC/package.json').version")"
  sha="$(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || echo local)"
  release="$version-$(date -u +%Y%m%d%H%M%S)-$sha"
  dir="$PREFIX/releases/$release"
  old="$(current_release)"
  say "installing release $release (node $("$NODE" -v))"

  ensure_user
  ensure_env_file
  install -d -m 0755 "$PREFIX" "$PREFIX/releases"
  copy_source "$dir"
  (cd "$dir" && "$NPM" ci --omit=dev --no-audit --no-fund --loglevel=error)
  chown -R root:root "$dir"
  chmod -R go-w "$dir"

  switch_to "$release"
  [ -n "$old" ] && [ "$old" != "$release" ] && echo "$old" >"$PREFIX/previous"
  render_unit
  systemctl enable "$SERVICE" >/dev/null 2>&1
  systemctl reset-failed "$SERVICE" 2>/dev/null || true
  systemctl restart "$SERVICE"

  if healthy; then
    say "healthy at $(health_url)"
    prune
    say "done: $release is live${old:+ (was $old; roll back with: sudo $0 rollback)}"
    return 0
  fi
  say "$release did not report healthy within ${HEALTH_WAIT}s"
  journal_tail
  if [ -n "$old" ] && [ -d "$PREFIX/releases/$old" ]; then
    say "rolling back to $old"
    switch_to "$old"
    render_unit
    systemctl reset-failed "$SERVICE" 2>/dev/null || true # a crash-looping release may have hit the start limit
    systemctl restart "$SERVICE"
    healthy && say "back on $old and healthy" || say "$old is not healthy either; see journalctl -u $SERVICE"
  fi
  exit 1
}

cmd_rollback() {
  need_root rollback; need_systemd; find_node
  local cur prev
  cur="$(current_release)"; prev="$(previous_release)"
  [ -n "$prev" ] && [ -d "$PREFIX/releases/$prev" ] || die "no previous release to roll back to (releases: $(ls "$PREFIX/releases" 2>/dev/null | tr '\n' ' '))"
  say "rolling back $cur -> $prev"
  switch_to "$prev"
  echo "$cur" >"$PREFIX/previous" # a second rollback undoes the first
  render_unit
  systemctl reset-failed "$SERVICE" 2>/dev/null || true
  systemctl restart "$SERVICE"
  healthy || { journal_tail; die "$prev is not healthy; see journalctl -u $SERVICE"; }
  say "healthy on $prev"
}

cmd_status() {
  find_node
  say "release : $(current_release || true) (previous: $(previous_release || true))"
  say "service : $(systemctl is-active "$SERVICE" 2>/dev/null || true), $(systemctl is-enabled "$SERVICE" 2>/dev/null || true) at boot"
  say "health  : $("$NODE" -e "fetch(process.argv[1]).then(r=>r.text()).then(t=>console.log(t),e=>console.log('no answer ('+e.cause?.code+')'))" "$(health_url)")"
  say "releases: $(ls -1t "$PREFIX/releases" 2>/dev/null | tr '\n' ' ')"
}

cmd_backup() {
  need_root backup; find_node
  local dir="${1:-$STATE_DIR/data/backups}"
  install -d -o "$SVC_USER" -g "$SVC_USER" -m 0750 "$dir"
  runuser -u "$SVC_USER" -- env DATA_DIR="$STATE_DIR/data" UPLOAD_DIR="$STATE_DIR/uploads" \
    "$NODE" "$PREFIX/current/tools/backup.js" "$dir"
}

cmd_restore() {
  need_root restore; need_systemd; find_node
  local zip="${1:-}" stamp
  [ -f "$zip" ] || die "usage: $0 restore /path/to/backup.zip"
  zip="$(readlink -f "$zip")"
  stamp="$(date -u +%Y%m%d%H%M%S)"
  systemctl stop "$SERVICE"
  for d in data uploads; do
    if [ -d "$STATE_DIR/$d" ]; then mv "$STATE_DIR/$d" "$STATE_DIR/$d.before-restore-$stamp"; fi
  done
  if command -v unzip >/dev/null 2>&1; then unzip -q "$zip" -d "$STATE_DIR"; else python3 -m zipfile -e "$zip" "$STATE_DIR"; fi
  mkdir -p "$STATE_DIR/data" "$STATE_DIR/uploads"
  chown -R "$SVC_USER:$SVC_USER" "$STATE_DIR/data" "$STATE_DIR/uploads"
  systemctl start "$SERVICE"
  healthy || { journal_tail; die "not healthy after the restore; the old data is in $STATE_DIR/*.before-restore-$stamp"; }
  say "restored $zip; the data it replaced is in $STATE_DIR/*.before-restore-$stamp"
}

cmd_uninstall() {
  need_root uninstall
  systemctl disable --now "$SERVICE" >/dev/null 2>&1 || true
  rm -f "$UNIT"
  systemctl daemon-reload 2>/dev/null || true
  rm -rf "${PREFIX:?}"
  say "removed the service and $PREFIX. Kept the campaign in $STATE_DIR and settings in $ETC_DIR."
  say "To remove those too: sudo rm -rf $STATE_DIR $ETC_DIR && sudo userdel $SVC_USER"
}

case "${1:-install}" in
  install | upgrade) cmd_install ;;
  rollback) cmd_rollback ;;
  status) cmd_status ;;
  backup) shift; cmd_backup "$@" ;;
  restore) shift; cmd_restore "$@" ;;
  uninstall) cmd_uninstall ;;
  -h | --help | help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "unknown command '$1' (try --help)" ;;
esac
