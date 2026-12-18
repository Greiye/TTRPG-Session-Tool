# Operations runbook: running the TTRPG Session Tool on Linux

Two supported ways to run it on a Linux box that stays on (a mini PC by the TV, a home server):
**systemd** (Node on the host, `deploy/install.sh`) or **Docker** (the `Dockerfile`). Both are tested in CI on
every push: the `systemd` job walks this whole runbook on a real systemd host, and the `docker` job builds the
image and smoke-tests the running container (`test/systemd-smoke.sh`, `test/docker-smoke.sh`).

On a laptop you start for game night, `./start.sh` or `npm start` is still all you need.

| | systemd | Docker |
|---|---|---|
| Code | `/opt/tavern-screen/releases/<release>`, `current` is the live one | the image |
| Campaign | `/var/lib/tavern-screen/data` and `uploads` | volumes `tavern-data`, `tavern-uploads` |
| Settings | `/etc/tavern-screen/tavern-screen.env` | `-e` flags or `--env-file` |
| Runs as | `tavern` (system user, no shell, no home) | `node` (uid 1000) |
| Logs | `journalctl -u tavern-screen` | `docker logs tavern` |
| Health | `curl localhost:3000/health` | same, plus `docker inspect` health status |

## Health check

`GET /health` (also `HEAD`) answers `200 {"status":"ok"}` when the server can save, and `503
{"status":"fail"}` when the data or uploads folder is not writable or a save keeps failing (the server retries
those every 2 s and says so in the log). It needs no key and holds no secrets:

```bash
curl -s localhost:3000/health
# {"status":"ok","version":"1.2.0","uptime":5321,"checks":{"data":"ok","uploads":"ok","saves":"ok"}}
```

Point any uptime monitor at it. The Docker image's `HEALTHCHECK` and `deploy/install.sh` both use it.

## Ports and the phones' address

- `3000` HTTP (the DM page on the same machine), `3443` HTTPS (phones, so the mic works). Open both in the
  firewall for the LAN only, e.g. `sudo ufw allow from 192.168.1.0/24 to any port 3000,3443 proto tcp`.
- The QR code uses the machine's first LAN address. Set `PUBLIC_HOST=<LAN IP or name>` to force it.
- Only requests from `localhost` skip the HTTPS redirect; every other device is sent to
  `https://PUBLIC_HOST:HTTPS_PORT`, so that address must be reachable from the phones.

## Install with systemd

Needs: a systemd distro (Debian, Ubuntu, Fedora, Raspberry Pi OS…), Node.js 20+ installed system-wide (not
nvm in a home folder: the service can't see home folders), `git`, `curl`.

```bash
git clone https://github.com/Greiye/TTRPG-Session-Tool.git && cd TTRPG-Session-Tool
sudo deploy/install.sh
```

What it does: makes the `tavern` user; writes `/etc/tavern-screen/tavern-screen.env` with fixed random keys
(mode 640, so the co-DM and remote DM links survive restarts); copies the checkout into a new release under
`/opt/tavern-screen/releases/`, runs `npm ci --omit=dev` there, points `current` at it; installs
`deploy/tavern-screen.service` with the paths filled in; enables and starts it; waits for `/health`.

The unit is hardened: read-only code and system, no home folders, private `/tmp` and devices, no capabilities,
`@system-service` syscalls only, and write access only to `/var/lib/tavern-screen`. Check with
`systemd-analyze security tavern-screen`.

Settings: edit `/etc/tavern-screen/tavern-screen.env` (`PORT`, `HTTPS_PORT`, `PUBLIC_HOST`, the keys, and any
other variable from the README), then `sudo systemctl restart tavern-screen`. Changing a key revokes that link.

## Install with Docker

On Linux, host networking is simplest: the QR code gets the machine's real LAN address and no ports are mapped.

```bash
docker build -t tavern-screen .
docker run -d --name tavern --restart unless-stopped --network host \
  -v tavern-data:/app/data -v tavern-uploads:/app/uploads \
  -e DM_KEY=pick-one tavern-screen
```

On Docker Desktop (Mac, Windows) or with bridge networking, map the ports and tell it the LAN address. The
HTTPS port must be the same inside and out, because phones are redirected to `PUBLIC_HOST:HTTPS_PORT`:

```bash
docker run -d --name tavern --restart unless-stopped \
  -p 3000:3000 -p 3443:3443 -e PUBLIC_HOST=192.168.1.20 \
  -v tavern-data:/app/data -v tavern-uploads:/app/uploads tavern-screen
```

Without `PUBLIC_HOST` on a bridge network the log says so at startup: the container only sees its own 172.x
address, which phones can't reach. Use named volumes as above; a bind-mounted folder must be writable by uid
1000 (`sudo chown -R 1000:1000 ./data ./uploads`), or `/health` reports `not writable`.

Health: `docker inspect --format '{{.State.Health.Status}}' tavern` (`healthy` within a few seconds).

## Upgrade

systemd: pull and install again. The new release goes live only if it reports healthy; if it doesn't within
30 s, the script puts the previous release back by itself and exits non-zero.

```bash
cd TTRPG-Session-Tool && git pull && sudo deploy/install.sh upgrade
sudo deploy/install.sh status
```

The last three releases are kept (`KEEP=5 sudo deploy/install.sh` keeps more). The campaign is never inside
a release, so an upgrade can't touch it. Back up first anyway if the changelog mentions the save format.

Docker: build the new image, then swap the container. The volumes carry the campaign across; `docker stop`
sends SIGTERM and the server saves before it exits.

```bash
git pull && docker build -t tavern-screen:new .
docker stop tavern && docker rename tavern tavern-old
docker run -d --name tavern … tavern-screen:new        # same flags as the install
docker inspect --format '{{.State.Health.Status}}' tavern
docker rm tavern-old && docker tag tavern-screen:new tavern-screen
```

## Logs

```bash
journalctl -u tavern-screen -f              # follow
journalctl -u tavern-screen --since today   # today's game
journalctl -u tavern-screen -p warning      # only problems (failed saves, port errors)
docker logs -f --since 1h tavern
```

What to look for: `Could not save … trying again` (disk full or permissions: `/health` turns 503 until it
clears), `Port 3000 is already in use` (another copy is running), a restart loop in `systemctl status tavern-screen`.
The DM page's own log is in the game, not here; these logs are the server's.

## Rollback

systemd: one command goes back to the previous release; running it again goes forward again.

```bash
sudo deploy/install.sh rollback
sudo deploy/install.sh status
```

Docker: start the old image again on the same volumes (`docker rm -f tavern && docker start tavern-old`, or
`docker run … tavern-screen:<old tag>`). Tag images by version (`docker build -t tavern-screen:1.2.0 .`) so
there is always an old one to go back to.

A rollback changes the code, not the campaign. If a newer release changed the save format, restore the backup
taken before the upgrade as well.

## Backup and restore

A backup is one zip of `data/` and `uploads/` (campaign, characters, save points, sessions, art, music, maps).
It is safe while the game runs; stop it first for a fully settled copy.

```bash
sudo deploy/install.sh backup                       # to /var/lib/tavern-screen/data/backups
sudo deploy/install.sh backup /mnt/usb/tavern       # anywhere else
docker exec tavern node tools/backup.js /app/data/backups && docker cp tavern:/app/data/backups ./
```

Keep a copy off the machine (USB stick, NAS, cloud folder). A nightly backup with a systemd timer:

```bash
sudo tee /etc/systemd/system/tavern-backup.service >/dev/null <<'EOF'
[Unit]
Description=Back up the TTRPG Session Tool campaign
[Service]
Type=oneshot
ExecStart=/opt/tavern-screen/current/deploy/install.sh backup
EOF
sudo tee /etc/systemd/system/tavern-backup.timer >/dev/null <<'EOF'
[Timer]
OnCalendar=daily
Persistent=true
[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload && sudo systemctl enable --now tavern-backup.timer
```

Old zips are not deleted for you: `find /var/lib/tavern-screen/data/backups -name '*.zip' -mtime +30 -delete`.

Restore (systemd): stops the service, moves the current `data/` and `uploads/` aside to
`*.before-restore-<time>`, unpacks the zip, fixes ownership, starts and waits for `/health`.

```bash
sudo deploy/install.sh restore /mnt/usb/tavern/tavern-backup-2026-12-16.zip
```

Restore (Docker): stop the container, unpack into the volumes, start it.

```bash
docker stop tavern
docker run --rm -v tavern-data:/app/data -v tavern-uploads:/app/uploads -v "$PWD":/b -w /app \
  --user 0 alpine sh -c 'unzip -o /b/tavern-backup.zip && chown -R 1000:1000 data uploads'
docker start tavern
```

The DM page's "Back up everything" tile downloads the same zip.

## Remove

```bash
sudo deploy/install.sh uninstall    # keeps /var/lib/tavern-screen and /etc/tavern-screen
docker rm -f tavern                 # keeps the volumes; docker volume rm tavern-data tavern-uploads deletes them
```
