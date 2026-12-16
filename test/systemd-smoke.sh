#!/usr/bin/env bash
# systemd smoke test (CI job "systemd"; needs root on a throwaway Linux host with systemd, like a CI runner).
# NEVER run this on the game-night machine: it installs, upgrades, rolls back and uninstalls the service.
#   sudo env PATH="$PATH" test/systemd-smoke.sh
# Walks the runbook in docs/operations.md: install, health, upgrade, rollback, backup, restore, uninstall.
set -euo pipefail
cd "$(dirname "$0")/.."

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ "${CI:-}" = true ] || [ "${FORCE:-}" = 1 ] || { echo "refusing to run outside CI (set FORCE=1 on a throwaway host)"; exit 1; }

INSTALL=deploy/install.sh
SVC=tavern-screen
FAIL=0
ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; FAIL=$((FAIL + 1)); }
check() { local msg="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$msg"; else bad "$msg"; fi; }
health() { curl -fsS "http://127.0.0.1:3000/health"; }
release() { basename "$(readlink /opt/tavern-screen/current)"; }
on_exit() {
  if [ "$FAIL" -gt 0 ]; then echo "--- journal"; journalctl -u "$SVC" -n 80 --no-pager || true; fi
}
trap on_exit EXIT

echo "=== systemd smoke"
systemd-analyze verify deploy/tavern-screen.service 2>&1 | grep -v '@' || true # placeholders are filled at install

# Install.
$INSTALL install
check "service is active" systemctl is-active --quiet "$SVC"
check "service starts at boot" systemctl is-enabled --quiet "$SVC"
check "/health says ok" grep -q '"status":"ok"' <<<"$(health)"
check "runs as the tavern user" test "$(systemctl show -p User --value "$SVC")" = tavern
check "server process is not root" test "$(ps -o user= -p "$(systemctl show -p MainPID --value "$SVC")")" = tavern
check "campaign folder is in /var/lib/tavern-screen" test -d /var/lib/tavern-screen/data
check "settings file is not world-readable" test "$(stat -c %a /etc/tavern-screen/tavern-screen.env)" = 640
check "code is not writable by the service user" bash -c "! runuser -u tavern -- touch /opt/tavern-screen/current/server.js"
check "HTTPS port answers" curl -kfsS https://127.0.0.1:3443/health
check "startup banner is in the journal" bash -c "journalctl -u $SVC --no-pager | grep -q 'TTRPG Session Tool running'"
check "DM key from the settings file is used" bash -c "journalctl -u $SVC --no-pager | grep -q \"dm?key=$(sed -n 's/^DM_KEY=//p' /etc/tavern-screen/tavern-screen.env)\""
first="$(release)"
echo "        release $first"
echo "        security exposure: $(systemd-analyze security "$SVC" --no-pager 2>/dev/null | tail -n 1)"

# Make a change the campaign must keep, by restarting (SIGTERM flushes saves).
systemctl restart "$SVC"
sleep 1
for _ in $(seq 1 30); do health >/dev/null 2>&1 && break; sleep 1; done
check "campaign was saved on stop" test -s /var/lib/tavern-screen/data/campaign.json

# Upgrade to the same checkout: a new release, the old one kept, data untouched.
sleep 1
$INSTALL upgrade
second="$(release)"
check "upgrade made a new release" test "$first" != "$second"
check "previous release is kept for rollback" test -d "/opt/tavern-screen/releases/$first"
check "healthy after upgrade" grep -q '"status":"ok"' <<<"$(health)"
check "campaign survived the upgrade" test -s /var/lib/tavern-screen/data/campaign.json

# Rollback, and a second rollback undoes it.
$INSTALL rollback
check "rollback is on the first release" test "$(release)" = "$first"
check "healthy after rollback" grep -q '"status":"ok"' <<<"$(health)"
$INSTALL rollback
check "a second rollback goes forward again" test "$(release)" = "$second"

# A broken release rolls itself back: break the copy in a scratch checkout, then install it.
broken="$(mktemp -d)"
git ls-files -z | tar --null -T - -cf - | tar -xf - -C "$broken"
echo 'process.exit(3);' >"$broken/server.js"
(cd "$broken" && git init -q && git add -A && git -c user.email=ci@example.com -c user.name=ci commit -qm broken)
if HEALTH_WAIT=8 "$broken/deploy/install.sh" upgrade; then bad "a broken release is refused"; else ok "a broken release is refused"; fi
check "and the last good release is live again" test "$(release)" = "$second"
check "healthy after the automatic rollback" grep -q '"status":"ok"' <<<"$(health)"
rm -rf "$broken"

# Backup and restore.
$INSTALL backup
zip="$(ls -1t /var/lib/tavern-screen/data/backups/*.zip | head -n 1)"
check "backup wrote a zip" test -s "$zip"
cp "$zip" /tmp/tavern-backup.zip
echo '{"marker":true}' >/var/lib/tavern-screen/data/after-backup.json
$INSTALL restore /tmp/tavern-backup.zip
check "restore brought back the backup" bash -c "test -s /var/lib/tavern-screen/data/campaign.json && ! test -e /var/lib/tavern-screen/data/after-backup.json"
check "restore kept the replaced data aside" bash -c "ls -d /var/lib/tavern-screen/data.before-restore-* | grep -q ."
check "healthy after restore" grep -q '"status":"ok"' <<<"$(health)"

$INSTALL status

# Uninstall keeps the campaign.
$INSTALL uninstall
check "service is gone" bash -c "! systemctl is-active --quiet $SVC"
check "code is gone" test ! -e /opt/tavern-screen
check "campaign is kept" test -d /var/lib/tavern-screen/data

echo
if [ "$FAIL" -gt 0 ]; then echo "systemd smoke: $FAIL failing"; exit 1; fi
echo "systemd smoke: all passed"
