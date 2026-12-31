# TTRPG Session Tool

Jackbox-style D&D for a laptop + TV. The laptop runs the server and shows the table on the TV; players join from their phones by scanning the QR code (same Wi-Fi).

## Run

```bash
npm install
npm start            # PORT=3000 by default
```

The console prints:

| URL | Who | Notes |
|---|---|---|
| `http://localhost:3000/dm` | DM (laptop) | Controls + live preview of the TV. Localhost is auto-authorized as DM. |
| `http://localhost:3000/screen` | TV | Presentation only. Drag to the TV, double-click for fullscreen. If the TV just mirrors the laptop, use `/dm` alone. |
| `http://localhost:3000/pamphlet` | Players | Village pamphlet: a 3D town overview (Sornes pilot) with landmark viewpoints. Share the link; `?town=<id>` picks a town from `public/towns/`. |
| `https://<lan-ip>:3443/play?room=ABCD` | Players | Encoded in the QR on the TV. Short link: `/j/ABCD`. |
| `https://<lan-ip>:3443/dm?key=YYYY` | Co-DM | Private QR under **Co-DM → Invite** on the DM page. A second DM with every DM permission. `/codm?key=YYYY` is a phone soundboard for them. |
| `https://<lan-ip>:3443/dm?key=BBBB` | Battle Master | Private QR under **Co-DM → ⚔️ Battle Master**. Combat, battle map and the DM's creatures only. |
| `https://<lan-ip>:3443/dm?key=SSSS` | Social Master | Private QR under **Co-DM → 💬 Social Master**. NPC dialogue only. |
| `https://<lan-ip>:3443/dm?key=XXXX` | DM from another device | Key printed at startup (or set `DM_KEY`). |

Env: `PORT` (3000), `HTTPS_PORT` (3443), `HTTPS=0` (turn HTTPS off), `HTTPS_CERT` + `HTTPS_KEY` (use your own certificate, e.g. from mkcert), `DM_KEY`, `CODM_KEY`, `BATTLE_KEY`, `SOCIAL_KEY`, `PUBLIC_HOST` (force the address in the QR), `DATA_DIR`, `UPLOAD_DIR`. Allow Node through the OS firewall on first run (both ports).

### Game night routine

1. `npm run doctor`: checks ports, folders, Wi-Fi address, certificate and disk. Fix anything marked FAIL.
2. `npm start`, open `/dm` on the laptop and `/screen` on the TV; click once on the TV to enable sound.
3. Show the join QR (DM settings) and let everyone scan it.
4. At the end, hold **End Session** and make a save point.

Testing alone: **Add test party** (placeholder portraits included) and `npm run bots -- 4` for fake phones that answer rolls, votes, pop-ups, shops, conversations, camp and their own combat turns. `npm run bots -- 4 --tour` also plays the DM through every pillar and prints a pass/fail report, then loads the save point it took first. Placeholder art lives in `public/samples/placeholders/`.

Test tools: `npm run scenario` starts the game on a PLACEHOLDER table (party, town, dungeon, shop, combat ready) kept in `profiles/scenario/`, away from your real save. `npm run record` records a session to `recordings/`; `npm run replay -- <file> --boot` plays it back on a throwaway server to reproduce a bug (see the top of `tools/replay.js`).

### Joining, room codes and reconnects

- The TV shows a 4-letter **room code** next to the QR. Phones need it to sit down, so old tabs and neighbours can't walk in. **New code** in the DM top bar makes a fresh one; phones already seated keep playing.
- A phone that drops (screen lock, Wi-Fi blip, server restart) gets its seat back by itself. Opening a character that another phone is using asks before taking it over.
- **Join address** in the DM top bar picks which network adapter's IP goes into the QR, if the laptop has several (Wi-Fi, Ethernet, VPN, WSL).

### HTTPS and the certificate warning

Phones connect over HTTPS so the microphone can work on them. On first start the server makes a certificate for this laptop. Each phone shows a one-time "connection not private" warning: tap **Advanced → Proceed**. To get rid of the warning, open `http://<lan-ip>:3000/tavern-cert.crt` on the phone and install it (iPhone: Settings → General → VPN & Device Management, then Settings → General → About → Certificate Trust Settings). Or use mkcert and set `HTTPS_CERT`/`HTTPS_KEY`.

### Display settings

The ⚙ button on phones and the DM page sets text size, a color-blind safe or high-contrast palette, and reduced motion for that device. The DM's ⚙ also sets the TV for the whole table.

## Pillars

- **Exploration**: scene title/description/theme, points of interest (players tap to investigate), DM-called skill checks with DC; phones roll and pass/fail shows on the TV. Free-text "What do you do?" actions.
- **Combat**: enemy presets or custom stats, initiative, turn order. On their turn a player's phone shows Attack (target picker) / Dodge / Dash / Hide / Help / Potion. Server rolls d20 vs AC, crits, damage. On an enemy's turn the DM picks a target. HP ± and remove controls for everything.
- **Social (visual novel)**: procedural NPC portrait + dialogue box with typewriter text. 8 emotion buttons (or keys 1–8) change the face and the dialogue styling (color, shake for angry, tremble for fearful, italics for sad, etc.) live on TV and phones. DM can push up to 4 dialogue choices; players can also pick a choice, speak freely, or roll Persuasion/Deception/Intimidation/Insight.

## Characters (persistent)

Characters are saved to `data/characters.json`, and portraits go to `uploads/portraits/`. Both survive restarts, and HP carries over between sessions.

- **Joining:** phones show a "Who are you?" grid of saved characters. Tap yours to claim it, or tap **+ New character**. Phones remember their character and reclaim it automatically. Claiming a character on a second phone takes it over.
- **Player profile** (✎ on the phone): a selfie or uploaded portrait (auto-cropped to 512 px), plus race, played-by, color, catchphrase and backstory.
- **DM Characters panel:** edit everything, including level, HP, AC, hit, damage dice, initiative and all 10 skills. You can also set:
  - a **turn theme**: a built-in or uploaded sound played on their combat turn, intro and crits
  - DM-only **plot hooks** and **secrets**, which never reach phones or the TV
- **⭐ Spotlight:** a full-screen character intro on the TV, with portrait, name, "played by" and catchphrase.
- **🤫 Whisper:** a private message that pops up on just that player's phone and is kept in their whisper log.
- **Automatic moments:**
  - A natural 20 (attack or check) triggers a "NATURAL 20!" spotlight with the catchphrase.
  - Combat shows a "Your move" card with the active character's portrait.
  - When a player speaks in a social scene, their portrait appears opposite the NPC.

To back up or move your party, copy `data/` and `uploads/`.

## Shops (NPC merchants)
- DM card "Shops": paste or choose a price list (CSV, `;`-separated, or a Markdown table). Columns: name, price, stock, note. Price takes `gp`, `sp` or `cp` (default gp). Blank stock means unlimited. A header row is optional.
- Shops pop up when the DM opens one (NPCs tab, or Pop up in the Shops list under Planning Mode): the TV shows the shop and how many are still shopping; phones get Buy and Sell lists. Buying spends the character's gold and adds the item to the pack; merchants buy back what they sell at half price. Gold is private to the owner and the DM, and the DM sets it under "Party gold".
- Closing a shop hides it from phones. Shops are saved with the campaign.

## DM controller

Plug a gamepad into the laptop and press any button with the `/dm` tab in front; its name appears next to "Modes". It needs a pad the browser reports in the Standard Gamepad layout (Xbox, PlayStation, most USB pads). Other devices show "layout not supported" and are ignored.

| Button | Action |
|---|---|
| LB / RB | Previous / next live mode |
| A, B, X, Y | Social: emotions 1-4. Combat: A = next turn |
| D-pad up / down | Social: previous / next emotion |
| Start | Speak the line in the dialogue box |

## Co-DM & atmosphere

A co-DM is a second DM with every DM permission. On the DM page, **Co-DM → Invite** shows a private QR (don't put it on the TV) that opens the DM page on their device. `/codm?key=…` is still there as a phone-sized soundboard with the atmosphere controls.

Two more helpers take work off the DM, each with its own private QR on the same card (permissions in `src/roles.js`; the server refuses every other DM event):
- **⚔️ Battle Master**: sees "Waiting for the DM to activate combat." until the DM switches to combat, then only the combat window. Initiative, turns and ending combat; adding, attacking with, damaging and removing the DM's creatures (conditions, concentration, boss card, creature library and randomizer); the battle map (grid, terrain, map art, fog, tokens, lights). Opens the DM page with only the Combat cards.
- **💬 Social Master**: the NPC dialogue box: NPC name and style, emotions, lines (typed or live voice), tongues and glosses, who is on the scene, sprites, NPC stances and player choices. Opens the DM page with only the NPC cards.

Neither can switch modes, change the scene, send handouts or votes, kick players, or load and save. They see the live table as the DM does, without session plans, save slots or the world library.

**Backdrops & effects**
- Upload PNG/JPG/WebP/GIF images or MP4/WebM looping videos. Click a thumbnail to put it on the TV, or **Scene theme** to revert. ✕ deletes.
- Stackable CSS overlays: Rain, Snow, Fog, Embers, Storm, Dark, Blood, Magic.

**Music & sound**
- Upload MP3/OGG/WAV/M4A. **▶ Music** loops a track with a 1.5 s crossfade. **🔊 SFX** plays it once. Play/pause, stop, and separate music and SFX volume.
- Built-in synthesized SFX (no files needed): Thunder, Sword hit, Spell, Roar, Bell.
- **Where sound plays:** the `/screen` tab (TV). If no `/screen` tab is open, because the TV mirrors the laptop, the `/dm` tab plays it. If the browser blocks autoplay, a "Click to enable sound" button appears; click it once.

Uploads (max 60 MB each) live in `uploads/` and persist across restarts.

## Live voice (placeholder)

DM page → Social → **Live voice**:
- **Record** captures the mic with `MediaRecorder`; each clip is listed with playback plus audio/transcript download.
- Live transcription uses the browser Web Speech API (Chrome/Edge). Interim text streams to the TV as a caption; "Auto-speak" turns each finished sentence into an NPC line.
- Swap `startRecognition()` in `public/stt.js` (DM live voice panel) for a real STT service (Whisper, Deepgram, etc.) later.
- Mic access requires a secure context, so open the DM page as `http://localhost`, not the LAN IP.

## Rules systems

D&D 5e by default. **Rules** in the DM top bar switches to **Daggerheart (preview)**: duality dice (Hope/Fear), traits instead of skills, Evasion instead of AC. New rules systems are one file in `src/rules/`.

## Campaign data and Arthuria

The **Campaign data** card on the DM page exports one `.tavern.json` file with characters, NPCs, places, factions, events and lore (portraits embedded), imports one back, and downloads the session transcript as Markdown. Format: [docs/arthuria-format.md](docs/arthuria-format.md).

## Saving

Everything is saved as you play: the table (scene, mode, combat, NPC dialogue, log, whispers, backdrop, music) in `data/campaign.json`, characters in `data/characters.json`, world entries in `data/entities.json`. Restarting the server picks up where you left off. To back up or move a campaign, copy `data/` and `uploads/`, or use **Export bundle**.

## Uploads

| Kind | Formats | Max |
|---|---|---|
| Backdrop | PNG, JPG, WebP, GIF, MP4, WebM | 60 MB |
| Music / SFX | MP3, OGG, WAV, M4A, AAC, FLAC | 40 MB |
| Portrait | PNG, JPG, WebP, GIF, **animated WebM** | 12 MB |
| Creature art | PNG, JPG, WebP, GIF, animated WebM | 20 MB |
| Map | PNG, JPG, WebP | 25 MB |

If ffmpeg is installed, animated WebM portraits are cropped square and re-encoded small (256 px, creatures 384 px) with transparency kept. Without ffmpeg they're stored as uploaded.

## Battle map (3D)

In combat with a battle map set, the DM stage, the TV and each phone show the map as a 3D isometric view (Three.js) instead of the flat image grid. Creatures are pixel-art sprites that turn to face where they move or attack.

- **Camera**: right-drag or Alt+drag to orbit (snaps to 8 compass views or overhead), wheel to zoom, middle-drag or WASD to pan, Q/E rotate, R overhead. The camera follows the active creature.
- **Terrain**: each tile has a height (0 to 12 steps), a ground (grass, dirt, stone, sand, water, snow, floor) and an optional prop (rock, tree, crate). Walls and difficult ground are painted as before. **Generate terrain** on the Battle map card fills the map with hills, water, ruined walls, trees and rocks; the same seed gives the same map. On the stage, the DM tools Raise, Lower, Paint and Obstacle edit tiles; Teleport moves a creature anywhere.
- **Movement**: each step up costs 5 ft more; a walker climbs at most 2 steps and drops at most 3 in one stride; water and difficult ground cost double. Fliers ignore height and ground cost and pass over rocks and crates. On a phone, tap a lit tile once to see the path and its cost, again to move.
- **Line of sight and cover** (5e): an attack needs line of sight in 3D (walls, trees, rocks and higher ground block); without it nothing is rolled and the turn goes on. A rock or crate next to the target on the attacker's side gives half cover (+2 AC), a wall or tree three-quarters (+5 AC), ground two steps higher half cover. Adjacent attackers ignore cover. Fog of war uses the same line of sight.

The rules system still decides every roll. `src/iso.js` only answers "can it get there", "can it see" and "is it in cover". The view is the `lib/iso-battle` module; `public/js/iso3d.js` turns table state into its view and its clicks into the existing socket events. After changing `lib/iso-battle/src`, run `npm run build:iso` (rebuilds `lib/iso-battle/dist/core.cjs` and `public/iso/iso-battle.js`, both committed).

## Development

```bash
npm test          # rules, visibility, uploads, Arthuria bundle, end-to-end socket test
npm run test:ui   # browser tests (Playwright): DM, TV and phone pages, settings, animated portraits, simulated gamepad
```

Layout:

- `server.js`: wiring only. `src/`: `config`, `net` (LAN IPs), `tls` (HTTPS cert), `state` (live state + broadcast), `store` (saving), `visibility` (who sees what), `session` (room code, seats), `roster` (characters), `game` (combat flow), `dice`, `rules/` (5e, Daggerheart), `assets` + `media` (uploads), `entities` + `bundle` (Arthuria), `routes`, `sockets/` (player, dm, atmo), `iso` + `grid` + `vision` (battle map geometry).
- `public/`: `stage.js` (TV renderer, shared), `anim.js`, `settings.js`, `atmo.js`, `audio.js`, `stt.js` (speech engines and the DM live voice panel); `js/client.js` (the one socket); `js/iso3d.js` (3D battle map adapter); `iso/iso-battle.js` (built view bundle); `js/dm/*` and `js/play/*` feature modules.
- `schema/`: JSON Schemas for the Arthuria bundle. `docs/decisions.md`: Phase 0 choices.


## Running it without a Node install (packaging)

- **Start script:** `./start.sh` (Mac/Linux) or `start.cmd` (Windows). Needs Node.js 20 or newer; installs packages on first run.
- **Docker:** `docker build -t tavern-screen .`, then `docker run -d --name tavern --restart unless-stopped --network host -v tavern-data:/app/data -v tavern-uploads:/app/uploads tavern-screen` (on Docker Desktop, map ports 3000 and 3443 and set `PUBLIC_HOST` instead).
- **Linux server (systemd):** `sudo deploy/install.sh` installs it as the `tavern-screen` service under its own user, with the campaign in `/var/lib/tavern-screen`. The same script upgrades (rolling back by itself if the new release is unhealthy), rolls back, backs up and restores.
- **Health check:** `GET /health` answers 200 when the server can save, 503 when it can't.

[docs/operations.md](docs/operations.md) is the runbook: install, upgrade, logs, rollback, backup and restore. CI builds the Docker image and smoke-tests the running container, and walks the whole systemd runbook on a real systemd host, on every push.
