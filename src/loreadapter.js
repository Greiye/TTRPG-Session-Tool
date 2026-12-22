// Lore bundle v1 (Greiye/lore-schema): the world store as a shared lore bundle, and back.
// The same bundle goes between this tool, MLLM-Texttale, the Artheria 3D prototype and the lore repo, so an NPC
// written at the table can show up in the text adventure without being typed twice. Field map: docs/lore-bundle.md.
//
// Ids: a record keeps its own id here (npc_ab12cd) and gets a shared id there (character.mirela). The pairing is
// kept in data/lore-ids.json so a rename at the table never changes the shared id, and each exported entity also
// carries its id here in xref["tavern-screen"], so importing our own export lands on the same records.
// DM notes travel as gmNotes; the player-safe export leaves them out. Player characters stay home.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const APP = 'tavern-screen';
const FORMAT = 'lore-bundle';
const SCHEMA_VERSION = 1;
const SCHEMA_FILE = path.join(__dirname, '..', 'schema', 'lore-bundle.v1.schema.json');
const NATIVE_RE = /^(npc|location|faction|event|lore)_[A-Za-z0-9-]{4,40}$/;
const LORE_RE = /^(character|location|faction|creature|item|event|lore)\.[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
// Fields with no shared meaning, kept under ext["tavern-screen"] so a round trip through another app loses nothing.
const EXT = { npc: ['mood', 'hue', 'statblock', 'image'], location: ['map', 'theme', 'poi', 'image'], faction: ['image'], event: ['image'], lore: ['secret', 'image'] };

// The same slug rule as lore-schema's slugify(), so both sides name a new record alike.
function slugify(text, max = 80) {
  const s = String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, max).replace(/-+$/g, '') || 'untitled';
}
function uniqueId(kind, name, taken) {
  const base = `${kind}.${slugify(name)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}
const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const nonEmpty = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
function set(o, k, v) { if (nonEmpty(v)) o[k] = v; }

function kindOf(rec) {
  if (rec.type === 'npc') return 'character';
  if (rec.type === 'lore') return rec.category === 'creature' || rec.category === 'item' ? rec.category : 'lore';
  return rec.type; // location, faction, event
}
function nativeOf(kind, e) {
  if (kind === 'character') return ['npc'];
  if (kind === 'creature' || kind === 'item') return ['lore', { category: kind }];
  if (kind === 'lore') return ['lore', { category: clip(e.category, 60) || 'note' }];
  return [kind];
}

// ----- export -----

// records: world store records. ids: the saved pairing { nativeId: loreId } (not changed; the new pairing is
// returned). Returns { bundle, ids }.
function toLore(records, { world = { id: 'tavern', name: 'Tavern Screen campaign' }, includeGmNotes = true, ids = {}, exportedAt = new Date().toISOString() } = {}) {
  const list = records.filter((r) => r && NATIVE_RE.test(r.id) && r.type !== 'pc').sort((a, b) => a.id.localeCompare(b.id));
  const out = {};
  const taken = new Set();
  // Saved pairings first, so a new record never takes an id an old one already holds.
  for (const r of list) { const id = ids[r.id]; if (id && LORE_RE.test(id) && id.startsWith(`${kindOf(r)}.`) && !taken.has(id)) { out[r.id] = id; taken.add(id); } }
  for (const r of list) if (!out[r.id]) out[r.id] = uniqueId(kindOf(r), r.name, taken);
  const ref = (nid) => out[nid];
  const refs = (arr) => [...new Set((arr || []).map(ref).filter(Boolean))];

  const entities = list.map((r) => {
    const kind = kindOf(r);
    const e = { id: out[r.id], kind, name: clip(r.name, 160) };
    set(e, 'summary', clip(r.summary, 1000));
    set(e, 'body', r.body);
    if (includeGmNotes) set(e, 'gmNotes', r.dmNotes);
    set(e, 'tags', r.tags && r.tags.slice(0, 40));
    set(e, 'links', (r.links || []).filter((l) => ref(l.to)).map((l) => (l.rel ? { to: ref(l.to), rel: l.rel } : { to: ref(l.to) })));
    if (r.type === 'npc') {
      set(e, 'role', clip(r.role, 200)); set(e, 'race', clip(r.race, 80));
      set(e, 'location', ref(r.location)); set(e, 'factions', refs(r.faction ? [r.faction] : []));
      set(e, 'facts', (r.knows || []).map((k) => ({ key: 'knows', value: String(k).slice(0, 2000) })));
    } else if (r.type === 'location') {
      if (r.dungeon) e.locationType = 'dungeon';
      set(e, 'region', clip(r.region, 120)); set(e, 'parent', ref(r.parent));
    } else if (r.type === 'faction') {
      set(e, 'goals', clip(r.goals, 4000)); set(e, 'members', refs(r.members));
    } else if (r.type === 'event') {
      set(e, 'when', clip(r.when, 120));
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.session || '')) e.date = r.session;
      set(e, 'at', ref(r.where)); set(e, 'participants', refs(r.who));
    } else if (kind === 'lore') set(e, 'category', clip(r.category, 60));
    e.xref = { [APP]: r.id };
    const ext = {};
    for (const k of EXT[r.type] || []) if (nonEmpty(r[k])) ext[k] = r[k];
    if (Object.keys(ext).length) e.ext = { [APP]: ext };
    e.source = APP;
    if (r.updatedAt) e.updatedAt = r.updatedAt;
    return e;
  });
  const bundle = { format: FORMAT, schemaVersion: SCHEMA_VERSION, world, exportedAt, source: { app: APP }, includesGmNotes: !!includeGmNotes, entities };
  return { bundle, ids: { ...ids, ...out } };
}

// ----- import -----

// Turns a lore bundle into world store records, ready for entities.upsert(). existing: the world store (to land
// on the same records). Returns { records, ids, skipped, dropped } where dropped counts shared fields this tool
// has no place for (aliases, pronouns, facts other than "knows" and so on), by field name.
function fromLore(bundle, { existing = {}, ids = {} } = {}) {
  const v = validate(bundle);
  if (!v.ok) return { error: v.errors.join('; ') };
  const byLore = {};
  for (const [nid, lid] of Object.entries(ids)) if (existing[nid]) byLore[lid] = nid;
  const native = {};
  const used = new Set(Object.keys(existing));
  const skipped = [];
  const dropped = {};
  const drop = (k) => { dropped[k] = (dropped[k] || 0) + 1; };

  // Pass 1: a native id for every entity.
  for (const e of bundle.entities) {
    const [type] = nativeOf(e.kind, e);
    const x = e.xref && e.xref[APP];
    if (x && NATIVE_RE.test(x) && x.startsWith(`${type}_`) && (!existing[x] || existing[x].type === type)) native[e.id] = x;
    else if (byLore[e.id] && existing[byLore[e.id]]?.type === type) native[e.id] = byLore[e.id];
    else {
      let key = slugify(e.id.slice(e.id.indexOf('.') + 1).replace(/\./g, '-'), 40);
      if (key.length < 4) key = `${key}-${crypto.createHash('sha1').update(e.id).digest('hex').slice(0, 6)}`.slice(0, 40);
      let id = `${type}_${key}`;
      if (used.has(id)) id = `${type}_${key.slice(0, 33)}-${crypto.createHash('sha1').update(e.id).digest('hex').slice(0, 6)}`;
      native[e.id] = id;
    }
    used.add(native[e.id]);
  }
  const ref = (lid) => native[lid];
  const refs = (arr) => [...new Set((arr || []).map(ref).filter(Boolean))];

  // Pass 2: the records.
  const records = [];
  const SHARED_ONLY = { character: ['pronouns'], faction: ['base'], creature: ['habitat', 'danger'], item: ['itemType', 'holder'], location: [], event: [], lore: [] };
  for (const e of bundle.entities) {
    const [type, extra] = nativeOf(e.kind, e);
    const r = { id: native[e.id], type, name: clip(e.name, 120), ...(extra || {}) };
    set(r, 'summary', clip(e.summary, 500));
    set(r, 'body', clip(e.body, 50000));
    if (bundle.includesGmNotes !== false) set(r, 'dmNotes', clip(e.gmNotes, 20000));
    set(r, 'tags', e.tags && e.tags.slice(0, 30));
    set(r, 'links', (e.links || []).filter((l) => ref(l.to)).slice(0, 200).map((l) => (l.rel ? { to: ref(l.to), rel: l.rel } : { to: ref(l.to) })));
    const facts = e.facts || [];
    if (e.kind === 'character') {
      set(r, 'role', clip(e.role, 120)); set(r, 'race', clip(e.race, 60));
      set(r, 'location', ref(e.location)); set(r, 'faction', refs(e.factions)[0]);
      if ((e.factions || []).length > 1) drop('factions');
      set(r, 'knows', facts.filter((f) => f.key === 'knows').slice(0, 100).map((f) => f.value.slice(0, 500)));
      if (facts.some((f) => f.key !== 'knows')) drop('facts');
    } else {
      if (facts.length) drop('facts');
      if (e.kind === 'location') {
        if (e.locationType === 'dungeon') r.dungeon = true; else if (e.locationType) drop('locationType');
        set(r, 'region', clip(e.region, 120)); set(r, 'parent', ref(e.parent));
      } else if (e.kind === 'faction') {
        set(r, 'goals', clip(e.goals, 2000)); set(r, 'members', refs(e.members));
      } else if (e.kind === 'event') {
        set(r, 'when', e.when); set(r, 'session', e.date);
        set(r, 'where', ref(e.at)); set(r, 'who', refs(e.participants));
      }
    }
    if (e.aliases && e.aliases.length) drop('aliases');
    for (const k of SHARED_ONLY[e.kind]) if (nonEmpty(e[k])) drop(k);
    const ext = e.ext && e.ext[APP];
    if (ext && typeof ext === 'object') for (const k of EXT[type]) if (ext[k] !== undefined) r[k] = ext[k];
    if (e.updatedAt) r.updatedAt = e.updatedAt;
    records.push(r);
  }
  const newIds = { ...ids };
  for (const [lid, nid] of Object.entries(native)) newIds[nid] = lid;
  return { records, ids: newIds, skipped, dropped };
}

// ----- validation (the vendored JSON Schema, plus the checks the schema cannot make) -----

let schemaCheck;
function validate(bundle) {
  if (!schemaCheck) {
    const Ajv2020 = require('ajv/dist/2020');
    schemaCheck = new Ajv2020({ allErrors: true, strict: false, validateFormats: false }).compile(JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')));
  }
  if (!schemaCheck(bundle)) return { ok: false, errors: (schemaCheck.errors || []).slice(0, 5).map((e) => `${e.instancePath || '/'} ${e.message}`) };
  const seen = new Set();
  const dup = bundle.entities.find((e) => (seen.has(e.id) ? true : (seen.add(e.id), false)));
  if (dup) return { ok: false, errors: [`duplicate id ${dup.id}`] };
  return { ok: true, errors: [] };
}

// ----- the world store -----

const idsFile = () => path.join(require('./config').DATA_DIR, 'lore-ids.json');
const readIds = () => { try { return JSON.parse(fs.readFileSync(idsFile(), 'utf8')); } catch { return {}; } };
const writeIds = (ids) => require('./store').writeJson(idsFile(), ids);

function exportLore({ includeGmNotes = true } = {}) {
  const E = require('./entities');
  const { state } = require('./state');
  const name = (state.scene && state.scene.title) || 'Tavern Screen campaign';
  const { bundle, ids } = toLore(E.all(), { world: { id: slugify(name, 60), name: name.slice(0, 160) }, includeGmNotes, ids: readIds() });
  writeIds(ids);
  return bundle;
}
function importLore(bundle) {
  const E = require('./entities');
  const w = require('./state').state.world;
  const res = fromLore(bundle, { existing: w, ids: readIds() });
  if (res.error) return res;
  const source = bundle.source && bundle.source.app === APP ? 'tavern-screen' : 'arthuria';
  let entities = 0;
  for (const r of res.records) {
    const prev = w[r.id];
    // Newer wins, the same rule as lore-schema's merge(): an older copy never overwrites the table's words.
    if (prev && r.updatedAt && prev.updatedAt && Date.parse(prev.updatedAt) > Date.parse(r.updatedAt)) { res.skipped.push(`${r.id}: the table's copy is newer`); continue; }
    // Keep the bundle's own date, so the next export from here doesn't read as newer than the lore it came from
    // (lore-schema merge() is newest-wins and would carry this tool's dropped fields away).
    const out = E.upsert(r, source, w, { touch: !r.updatedAt });
    if (out.error) res.skipped.push(`${r.id}: ${out.error}`); else entities++;
  }
  writeIds(res.ids);
  return { entities, skipped: res.skipped, dropped: res.dropped };
}

module.exports = { APP, FORMAT, SCHEMA_VERSION, toLore, fromLore, validate, exportLore, importLore, slugify };
