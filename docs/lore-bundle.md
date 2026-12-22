# Lore bundle v1

The shared lore format for Mike's projects (this tool, MLLM-Texttale, the Artheria 3D prototype and the lore
repo). The schema lives in Greiye/lore-schema; `schema/lore-bundle.v1.schema.json` is a copy of it, so keep the
two the same when the format changes. Code: `src/loreadapter.js`. Routes: `GET /api/lore/export`
(`?notes=0` leaves DM notes out) and `POST /api/lore/import`, both DM only.

## Field map

| World store | Lore bundle |
| --- | --- |
| `npc` | `character` |
| `npc.race`, `role` | `race`, `role` |
| `npc.location` | `location` (shared id) |
| `npc.faction` | `factions[0]` |
| `npc.knows[]` | `facts[]` with key `knows` |
| `location` (`dungeon: true`) | `location` (`locationType: "dungeon"`) |
| `location.region`, `parent` | `region`, `parent` |
| `faction.goals`, `members` | `goals`, `members` |
| `event.when`, `session`, `where`, `who` | `when`, `date`, `at`, `participants` |
| `lore` with category `creature` / `item` | `creature` / `item` |
| other `lore` | `lore` with its `category` |
| `dmNotes` | `gmNotes` |
| `summary`, `body`, `tags`, `links` | the same |
| `mood`, `hue`, `statblock`, `map`, `theme`, `poi`, `secret`, `image` | `ext["tavern-screen"]` |
| record id (`npc_ab12cd`) | `xref["tavern-screen"]` |

`shared`, `sync` and `createdAt` stay at the table. Player characters are not exported.

## Ids

A record keeps its id here and gets a shared id (`character.mirela`) the first time it is exported. The pairing is
saved in `data/lore-ids.json`, so renaming a record never changes its shared id. Importing a bundle lands on the
record named in `xref["tavern-screen"]`, then on the saved pairing, and otherwise makes a readable id from the
shared one (`character.oren` becomes `npc_oren`).

## What an import cannot keep

Aliases, pronouns, a second faction, facts other than `knows`, a creature's habitat and danger, an item's type and
holder, and a faction's base have no field here. The import reply counts them under `dropped`. Imported records
keep the bundle's own `updatedAt`, so the next export from here is not newer than the lore it came from (an entity
with no date gets the import time). A record here that is newer than the incoming copy is skipped, not overwritten.

## On the DM page

Miscellaneous › Campaign data: **Export lore** (with DM notes), **Export lore for players** (no DM notes) and
**Import lore**. Files are named `tavern-screen-<world>.lore.json`, the same `<app>-<world>.lore.json` pattern
Tales of Artheria (`artheria-3d-artheria.lore.json`) and Iron Sparrow (`iron-sparrow-artheria.lore.json`) use.
