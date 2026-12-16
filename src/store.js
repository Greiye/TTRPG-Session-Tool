// Campaign persistence: the live table state is saved to data/campaign.json after every change
// (debounced, atomic rename) and restored on startup. Characters stay in data/characters.json.
// JSON over SQLite: the data is small, and a pure-JS store keeps one-click packaging (item 29) simple.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');
const { MIX_MAX, defaultBackdrop } = require('./media');

const FILE = path.join(DATA_DIR, 'campaign.json');
const VERSION = 1;
// Later features register their own durable state keys here (clocks, map, handouts...).
const EXTRA = [];

// On Windows a sync tool, antivirus or an open editor can hold the file for a moment, so the rename
// fails with EPERM/EBUSY. Retry a few times before giving up.
const BUSY = ['EPERM', 'EBUSY', 'EACCES'];
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function writeJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  for (let i = 0; ; i++) {
    try { return fs.renameSync(file + '.tmp', file); } catch (e) {
      if (i >= 4 || !BUSY.includes(e.code)) throw e;
      pause(25 * (i + 1));
    }
  }
}

// A debounced save that never takes the server down: a failed write is logged and tried again
// shortly, so a locked or full disk loses nothing once it clears. flush() writes now (shutdown).
// Files whose last save failed (shown by GET /health, src/health.js).
const failingFiles = new Set();
function saver(file, getData, ms = 300) {
  let timer = null;
  let warned = false;
  const write = (retry) => {
    clearTimeout(timer);
    timer = null;
    try {
      writeJson(file, getData());
      if (warned) console.warn(`  Saved ${path.basename(file)} again.`);
      warned = false;
      failingFiles.delete(file);
      return true;
    } catch (e) {
      if (!warned) console.warn(`  Could not save ${path.basename(file)} (${e.code || e.message}); trying again.`);
      warned = true;
      failingFiles.add(file);
      if (retry) timer = setTimeout(() => write(true), 2000);
      return false;
    }
  };
  return {
    schedule() { clearTimeout(timer); timer = setTimeout(() => write(true), ms); },
    flush: () => write(false),
    pending: () => !!timer,
  };
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') {
      // Keep a corrupt file for inspection instead of silently overwriting it.
      fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
      console.warn(`  Could not read ${path.basename(file)} (${e.message}); starting fresh. A copy was kept.`);
    }
    return null;
  }
}

// Only durable fields; transient ones (spotlight, caption, connections) are rebuilt at runtime.
const OLD_POI = 'Toppled shrine|Cart tracks|Old mill in the fog';

function snapshot(state, seq) {
  return {
    version: VERSION,
    savedAt: new Date().toISOString(),
    seq,
    system: state.system,
    mode: state.mode,
    room: state.room,
    scene: state.scene,
    party: Object.keys(state.players),
    check: state.check,
    combat: state.combat,
    social: { ...state.social, caption: '' },
    backdrop: { image: state.backdrop.image?.id || 'none', effects: state.backdrop.effects },
    audio: { music: state.audio.music?.id || null, playing: state.audio.playing, volume: state.audio.volume, sfxVolume: state.audio.sfxVolume, mix: state.audio.mix.map(({ id, volume, ss }) => ({ id, volume, ...(ss ? { ss } : {}) })), master: state.audio.master, output: state.audio.output },
    settings: state.settings,
    log: state.log,
    ...Object.fromEntries(EXTRA.map((k) => [k, state[k]])),
  };
}

// Apply a saved snapshot onto the live state. Returns the saved id counter.
function restore(state, roster, saved) {
  if (!saved || saved.version !== VERSION) return 0;
  const pick = (k) => { if (saved[k] !== undefined) state[k] = saved[k]; };
  ['system', 'mode', 'room', 'scene', 'check', 'combat', 'social', 'log', ...EXTRA].forEach(pick);
  if (saved.settings) Object.assign(state.settings, saved.settings);
  // Older saves carry the old placeholder points of interest, or blank ones; scenes start with none now.
  if (Array.isArray(state.scene?.poi)) {
    const poi = state.scene.poi.map((p) => String(p ?? '').trim()).filter(Boolean);
    state.scene.poi = poi.join('|') === OLD_POI ? [] : poi;
    state.scene.revealed = (state.scene.revealed || []).filter((p) => state.scene.poi.includes(p));
  }
  if (state.worldMap) require('./worldmap').migrate(state.worldMap);
  state.players = Object.create(null);
  for (const id of saved.party || []) if (roster[id]) state.players[id] = roster[id];
  state.combat.order = (state.combat.order || []).filter((o) => state.players[o.id] || state.combat.enemies.some((e) => e.id === o.id));
  const bd = saved.backdrop || {};
  // 'none' = the DM chose the scene theme. Older saves (null) and missing files fall back to the sample backdrop.
  state.backdrop.image = bd.image === 'none' ? null : state.backdrop.library.find((b) => b.id === bd.image) || defaultBackdrop(state.backdrop.library);
  state.backdrop.effects = bd.effects || [];
  const au = saved.audio || {};
  // Soundscape mood music (state.audio.moods) is built in, so it is found like an uploaded track.
  state.audio.music = [...state.audio.library, ...(state.audio.moods || [])].find((t) => t.id === au.music) || null;
  Object.assign(state.audio, { playing: !!(state.audio.music && au.playing), volume: au.volume ?? state.audio.volume, sfxVolume: au.sfxVolume ?? state.audio.sfxVolume });
  Object.assign(state.audio, { master: au.master ?? state.audio.master ?? 1, output: ['auto', 'tv', 'laptop'].includes(au.output) ? au.output : state.audio.output || 'auto' });
  // Saves from before the soundboard have no mix, so it starts empty. Tracks that no longer exist are dropped.
  const tracks = [...state.audio.loops, ...state.audio.library];
  state.audio.mix = (au.mix || []).flatMap((m) => {
    const t = tracks.find((x) => x.id === m.id);
    return t ? [{ id: t.id, url: t.url, name: t.name, volume: Math.max(0, Math.min(1, Number(m.volume) || 0)), ...(m.ss ? { ss: true } : {}) }] : [];
  });
  // The soundboard's own cap; soundscape layers (ss) have their own (src/soundscape.js).
  state.audio.mix = [...state.audio.mix.filter((m) => !m.ss).slice(0, MIX_MAX), ...state.audio.mix.filter((m) => m.ss)];
  return saved.seq || 0;
}

// A save from another version is never silently overwritten: keep a copy first, then start fresh.
function load() {
  const saved = readJson(FILE);
  if (saved && saved.version !== VERSION) {
    const copy = `${FILE}.v${saved.version}-${Date.now()}.bak`;
    fs.copyFileSync(FILE, copy);
    console.warn(`  campaign.json is version ${saved.version}, expected ${VERSION}. Kept a copy at ${path.basename(copy)}; starting fresh.`);
  }
  return saved;
}

let latest = null;
const campaign = saver(FILE, () => latest());
function scheduleSave(getSnapshot) { latest = getSnapshot; campaign.schedule(); }
function flush(getSnapshot) { latest = getSnapshot; return campaign.flush(); }

const failingSaves = () => [...failingFiles].map((f) => path.basename(f));
module.exports = { EXTRA, FILE, VERSION, snapshot, restore, load, scheduleSave, flush, writeJson, readJson, saver, failingSaves };
