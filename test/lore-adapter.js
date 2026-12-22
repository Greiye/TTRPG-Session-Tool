// Lore bundle v1 (src/loreadapter.js): the world store as the shared lore format and back, the field map, stable
// shared ids, DM notes, and the /api/lore routes.
const { harness } = require('./helpers');
const L = require('../src/loreadapter');
const h = harness('lore-adapter');
const { ok } = h;

const T = '2026-12-01T10:00:00.000Z';
const WORLD = {
  npc_mirela01: { id: 'npc_mirela01', type: 'npc', name: 'Mirela', race: 'Human', role: 'Innkeeper', mood: 'suspicious', hue: 30, faction: 'faction_ashguild', location: 'location_lantern', knows: ['The cart went to the mill'], body: 'Runs the Lantern Inn.', dmNotes: 'Smuggles salt.', tags: ['ashford'], links: [{ to: 'location_oldmill', rel: 'visits' }, { to: 'npc_gone0000' }], shared: true, sync: { folder: 'x', path: 'x.md' }, createdAt: T, updatedAt: T },
  location_lantern: { id: 'location_lantern', type: 'location', name: 'Lantern Inn', parent: 'location_oldmill', poi: ['Hearth'], updatedAt: T },
  location_oldmill: { id: 'location_oldmill', type: 'location', name: 'Old Mill', region: 'Ashford', updatedAt: T },
  location_crypt01: { id: 'location_crypt01', type: 'location', name: 'The Sunken Crypt', dungeon: true, updatedAt: T },
  faction_ashguild: { id: 'faction_ashguild', type: 'faction', name: 'The Ash Guild', goals: 'Buy the mill.', members: ['npc_mirela01'], updatedAt: T },
  event_fire0001: { id: 'event_fire0001', type: 'event', name: 'The mill fire', when: 'Ten winters ago', session: '2026-11-30', where: 'location_oldmill', who: ['npc_mirela01'], updatedAt: T },
  lore_wight001: { id: 'lore_wight001', type: 'lore', name: 'Salt Wight', category: 'creature', body: 'White footprints.', updatedAt: T },
  lore_codex001: { id: 'lore_codex001', type: 'lore', name: 'The Ashen Codex', category: 'book', secret: true, updatedAt: T },
  lore_key00001: { id: 'lore_key00001', type: 'lore', name: 'Tower Key', category: 'item', updatedAt: T },
};

(async () => {
  // ----- export -----
  const { bundle, ids } = L.toLore(Object.values(WORLD), { world: { id: 'ashford', name: 'Ashford' }, exportedAt: T });
  const v = L.validate(bundle);
  ok(v.ok, `the export passes the shared JSON Schema (${v.errors.join('; ')})`);
  const by = (id) => bundle.entities.find((e) => e.id === id);
  const m = by('character.mirela');
  ok(m && m.role === 'Innkeeper' && m.race === 'Human' && m.location === 'location.lantern-inn' && m.factions[0] === 'faction.the-ash-guild', 'an NPC is a character, with its place and faction as shared ids');
  ok(m.gmNotes === 'Smuggles salt.' && m.facts[0].key === 'knows' && m.xref['tavern-screen'] === 'npc_mirela01', 'DM notes, what the NPC knows and its id here go along');
  ok(m.ext['tavern-screen'].mood === 'suspicious' && m.ext['tavern-screen'].hue === 30 && !('shared' in m) && !('sync' in m), 'table-only fields ride in ext; the Share tick and the repo link stay home');
  ok(m.links.length === 1 && m.links[0].to === 'location.old-mill' && m.links[0].rel === 'visits', 'a link to a record that is gone is left out');
  ok(by('location.the-sunken-crypt').locationType === 'dungeon' && by('location.lantern-inn').parent === 'location.old-mill', 'dungeons and parents map');
  ok(by('creature.salt-wight') && by('item.tower-key') && by('lore.the-ashen-codex').category === 'book', 'lore by category: creatures and items get their own kinds');
  const ev = by('event.the-mill-fire');
  ok(ev.date === '2026-11-30' && ev.at === 'location.old-mill' && ev.participants[0] === 'character.mirela', 'an event keeps its session date, place and people');
  ok(ids.npc_mirela01 === 'character.mirela', 'the pairing of ids is returned to be saved');

  // A rename keeps the shared id; a new record never takes one already given.
  const renamed = { ...WORLD, npc_mirela01: { ...WORLD.npc_mirela01, name: 'Mirela Vance' }, npc_mirela02: { id: 'npc_mirela02', type: 'npc', name: 'Mirela', updatedAt: T } };
  const again = L.toLore(Object.values(renamed), { ids, exportedAt: T }).bundle;
  ok(again.entities.find((e) => e.xref['tavern-screen'] === 'npc_mirela01').id === 'character.mirela' && again.entities.find((e) => e.xref['tavern-screen'] === 'npc_mirela02').id === 'character.mirela-2', 'a renamed record keeps its shared id, and a namesake gets -2');

  const safe = L.toLore(Object.values(WORLD), { includeGmNotes: false, exportedAt: T }).bundle;
  ok(safe.includesGmNotes === false && !safe.entities.some((e) => 'gmNotes' in e) && L.validate(safe).ok, 'the player-safe export carries no DM notes');

  // ----- import: our own export lands on the same records, field for field -----
  const back = L.fromLore(bundle, {});
  const strip = ({ shared, sync, createdAt, ...r }) => r;
  const expect = Object.values(WORLD).map(strip).map((r) => (r.id === 'npc_mirela01' ? { ...r, links: [r.links[0]] } : r));
  const same = expect.every((r) => JSON.stringify(Object.entries(r).sort()) === JSON.stringify(Object.entries(back.records.find((x) => x.id === r.id) || {}).sort()));
  ok(back.records.length === 9 && same, 'export then import gives back every record exactly (less the table-only fields and the dead link)');
  ok(Object.keys(back.dropped).length === 0, 'nothing of ours is dropped on the way back');

  // ----- import from another app -----
  const foreign = {
    format: 'lore-bundle', schemaVersion: 1, world: { id: 'artheria', name: 'Artheria' }, source: { app: 'texttale' }, includesGmNotes: true,
    entities: [
      { id: 'character.oren', kind: 'character', name: 'Oren', aliases: ['The Grey'], pronouns: 'he/him', factions: ['faction.wardens', 'faction.salt-ring'], gmNotes: 'Is the wight.', facts: [{ key: 'age', value: '61' }, { key: 'knows', value: 'Where the key is' }], xref: { texttale: 'oren' } },
      { id: 'faction.wardens', kind: 'faction', name: 'Wardens', members: ['character.oren'] },
      { id: 'faction.salt-ring', kind: 'faction', name: 'Salt Ring' },
      { id: 'lore.ab', kind: 'lore', name: 'AB', category: 'song' },
    ],
  };
  const f = L.fromLore(foreign, {});
  const oren = f.records.find((r) => r.name === 'Oren');
  ok(oren && oren.id === 'npc_oren' && oren.type === 'npc' && oren.faction === 'faction_wardens' && oren.dmNotes === 'Is the wight.' && oren.knows[0] === 'Where the key is', 'a character from another app becomes an NPC with a readable id');
  ok(f.records.find((r) => r.name === 'Wardens').members[0] === 'npc_oren', 'references are rewritten to ids here');
  ok(/^lore_ab-[0-9a-f]{6}$/.test(f.records.find((r) => r.name === 'AB').id) && f.records.find((r) => r.name === 'AB').category === 'song', 'a short slug still makes a valid id');
  ok(f.dropped.aliases === 1 && f.dropped.pronouns === 1 && f.dropped.facts === 1 && f.dropped.factions === 1, 'fields with no place here are counted, not lost silently');
  ok(f.ids.npc_oren === 'character.oren', 'the pairing remembers where Oren came from');
  ok(L.fromLore({ ...foreign, schemaVersion: 2 }, {}).error && L.fromLore({ ...foreign, entities: [foreign.entities[1], foreign.entities[1]] }, {}).error, 'a newer format or a duplicate id is refused');

  // ----- the routes, on a real server -----
  const srv = await h.boot();
  const dm = await h.dm();
  const loc = await h.call(dm, 'dm:entity:save', { type: 'location', name: 'Old Mill' });
  const npc = await h.call(dm, 'dm:entity:save', { type: 'npc', name: 'Mirela', location: loc.id, dmNotes: 'Smuggler' });
  const ex = await (await fetch(`${h.URL}/api/lore/export`)).json();
  ok(L.validate(ex).ok && ex.entities.length === 2 && ex.entities.find((e) => e.kind === 'character').location === 'location.old-mill', 'GET /api/lore/export gives a valid bundle');
  const ex0 = await (await fetch(`${h.URL}/api/lore/export?notes=0`)).json();
  ok(ex0.includesGmNotes === false && !JSON.stringify(ex0).includes('Smuggler'), 'notes=0 leaves the DM notes out');
  const post = (body) => fetch(`${h.URL}/api/lore/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const r1 = await (await post(foreign)).json();
  ok(r1.entities === 4 && r1.skipped.length === 0, `POST /api/lore/import writes the records (${JSON.stringify(r1)})`);
  ok(await h.until(() => dm.last.entities.some((e) => e.id === 'npc_oren' && e.source === 'arthuria')), 'the DM sees the imported NPC');
  ok((await post({ format: 'nope' })).status === 400, 'a bad bundle is a 400');
  const ex2 = await (await fetch(`${h.URL}/api/lore/export`)).json();
  ok(ex2.entities.find((e) => e.xref['tavern-screen'] === npc.id).id === 'character.mirela' && ex2.entities.some((e) => e.id === 'character.oren'), 'the next export keeps every shared id, the imported ones included');

  // Dates: an import keeps the bundle's updatedAt, so this tool's next export is not newer than the lore it came from.
  const OLD = '2026-03-04T05:06:07.000Z';
  const dated = { format: 'lore-bundle', schemaVersion: 1, world: { id: 'artheria', name: 'Artheria' }, source: { app: 'iron-sparrow' }, includesGmNotes: false,
    entities: [{ id: 'lore.the-song', kind: 'lore', name: 'The Song', category: 'codex', body: 'Every machine relays for its neighbours.', updatedAt: OLD }, { id: 'creature.reaver', kind: 'creature', name: 'Reaver', summary: 'Sharp ears.' }] };
  const r2 = await (await post(dated)).json();
  ok(r2.entities === 2, `a dated bundle imports (${JSON.stringify(r2)})`);
  const ex3 = await (await fetch(`${h.URL}/api/lore/export`)).json();
  ok(ex3.entities.find((e) => e.id === 'lore.the-song').updatedAt === OLD, 'the imported record keeps the bundle\'s date');
  ok(Date.parse(ex3.entities.find((e) => e.id === 'creature.reaver').updatedAt) > Date.parse(OLD), 'an entity with no date gets the import time');
  ok(L.toLore([{ id: 'lore_x0000001', type: 'lore', name: 'X', updatedAt: OLD }], { ids: {} }).bundle.entities[0].updatedAt === OLD, 'toLore passes the date through');
  const r3 = await (await post({ ...dated, entities: [{ ...dated.entities[0], body: 'An older text.', updatedAt: '2025-01-01T00:00:00.000Z' }] })).json();
  ok(r3.entities === 0 && r3.skipped.length === 1, 'an older copy never overwrites the table\'s record');

  // File names: <app>-<world>[-players].lore.json, the same pattern as the other games.
  const cd = (await fetch(`${h.URL}/api/lore/export`)).headers.get('content-disposition') || '';
  const cd0 = (await fetch(`${h.URL}/api/lore/export?notes=0`)).headers.get('content-disposition') || '';
  ok(/filename="tavern-screen-[a-z0-9-]+\.lore\.json"/.test(cd) && /filename="tavern-screen-[a-z0-9-]+-players\.lore\.json"/.test(cd0), `export file names follow <app>-<world>.lore.json (${cd} | ${cd0})`);
  await h.done(srv);

  // The DM page: Miscellaneous > Campaign data has the three lore tiles, wired to the routes.
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'dm.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'dm', 'data.js'), 'utf8');
  ok(['loreExportBtn', 'lorePlayersBtn', 'loreImportIn'].every((id) => html.includes(`id="${id}"`)), 'the DM page has Export lore, Export lore for players and Import lore');
  ok(js.includes("$('#loreExportBtn').href = `/api/lore/export") && js.includes('notes=0') && js.includes("fetch('/api/lore/import'"), 'the tiles call the lore routes');
})().catch((e) => { console.error(e); process.exit(1); });
