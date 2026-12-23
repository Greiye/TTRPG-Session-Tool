// Draw Steel-inspired mechanics (Mike, Nov 30), each its own module under Planning › Modules:
//   negotiation   Interest and Patience meters with hidden Motivations and Pitfalls (src/negotiation.js)
//   montageTests  group skill challenges, tied to road legs and town places (src/montagetest.js)
//   victories     banked victories, cashed in at a long rest in Camp (src/victories.js)
//   forcedMove    push, pull and slide on the 3D map, and triggered actions by drag (src/forced.js)
// Bookkeeping only. Every automatic step has a one-tap DM override on its card or menu.
const { state, log, broadcast } = require('../state');
const roles = require('../roles');
const control = require('../control');
const { roster, saveRoster } = require('../roster');
const N = require('../negotiation');
const M = require('../montagetest');
const V = require('../victories');
const F = require('../forced');
const cast = require('../cast');

// The NPC the DM is speaking as: its key for a negotiation profile.
const speaker = () => {
  const npc = state.social?.npc || {};
  const c = (state.social?.cast || []).find((x) => x.id === npc.id) || (state.social?.pool || []).find((x) => x.id === npc.id);
  return { key: npc.id || (npc.name ? `name:${npc.name.toLowerCase()}` : ''), name: npc.name, npc: c || npc };
};

// Mood follows Interest: the visual novel box wears the expression for the live NPC's Interest, if the DM is
// speaking as that NPC. The emotion buttons still work; they win until the next pip change.
function followMood() {
  const p = N.live(state.negotiation);
  const mood = N.moodOf(p);
  if (!mood || speaker().key !== state.negotiation.live) return;
  state.social.npc.emotion = mood;
  if (!state.social.line.player) state.social.line.emotion = mood;
  if (state.social.npc.sprite) state.social.npc.sprite = { ...state.social.npc.sprite, state: mood };
  cast.mirror(state.social);
}

// Victories bank only while the Victories module is on (as the camp and combat hooks in dm.js).
const victoriesOn = () => require('../features').on(state, 'victories');

function endTalk(outcome) {
  const p = N.end(state.negotiation, outcome);
  if (!p) return;
  log('npc', `The talk with ${p.name} ends: ${p.outcome}.`, { tone: 'call' });
  // One deal per NPC: going back to an NPC already at Yes does not bank it again.
  if (p.interest >= 4 && !p.banked && victoriesOn()) {
    const e = V.earn(state.victories, 'negotiation', `a deal with ${p.name}`);
    if (e) { p.banked = true; log('system', `Victory banked: a deal with ${p.name}.`, { tone: 'good' }); }
  }
}

// Montage tests: the characters taking part are the seated ones.
const party = () => Object.keys(state.players).length;
// Runs once per result: more marks after the end, or calling the same result again, change nothing.
// Reopen (call with no result) clears it. The victory banks once per test, even if it is reopened and won again.
function settleMontage(m) {
  if (!m.result || m.settled === m.result) return;
  m.settled = m.result;
  log('narrate', `${m.title}: ${{ success: 'success', partial: 'partial success', failure: 'failure' }[m.result]}.`, { tone: m.result === 'failure' ? 'bad' : 'good' });
  if (m.result === 'success' && !m.banked && victoriesOn()) {
    const e = V.earn(state.victories, 'montage', m.title);
    if (e) { m.banked = true; log('system', `Victory banked: ${m.title}.`, { tone: 'good' }); }
  }
  // A failure on the road or in town loses time: one extra clock segment (the DM can untick it first, or Undo).
  if (m.result === 'failure' && m.lostTime && ['road', 'town'].includes(m.source?.kind) && !m.spent) {
    if (require('../clock').spend(state, 1, `lost time: ${m.title}`, log)) m.spent = 1;
  }
}

// Respite: ending camp with a long rest cashes in the banked victories (or asks, or does nothing).
function cashIn() {
  const chars = Object.keys(state.players).map((id) => roster[id] || state.players[id]).filter(Boolean);
  const r = V.cashIn(state.victories, chars);
  if (!r) return null;
  for (const c of chars) if (state.players[c.id] && state.players[c.id] !== c) state.players[c.id].xp = c.xp;
  saveRoster();
  log('system', `Respite: ${r.amount} victor${r.amount === 1 ? 'y' : 'ies'} cashed in. ${r.names.join(', ')} gain ${r.amount} experience.`, { tone: 'good' });
  return r;
}
function onRest(kind) {
  const v = state.victories;
  if (kind !== 'long' || !v.count || v.respite === 'off') return;
  if (v.respite === 'ask') { v.pending = true; log('system', `Respite: ${v.count} victor${v.count === 1 ? 'y' : 'ies'} ready to cash in (Victories card).`, { vis: 'dm' }); return; }
  cashIn();
}
function onCombatEnd(won) {
  if (!won) return;
  const e = V.earn(state.victories, 'combat', 'a won fight');
  if (e) log('system', 'Victory banked: a won fight.', { tone: 'good' });
}

function sockets(socket) {
  const dm = (event, fn) => socket.on(event, (payload = {}, ack) => {
    if (!roles.can(socket.data.role, event)) return typeof ack === 'function' && ack({ error: 'DM only.' });
    const r = fn(payload || {});
    broadcast();
    if (typeof ack === 'function') ack(r || { ok: true });
  });

  // ----- Negotiation -----
  dm('dm:nego:start', () => {
    const s = speaker();
    const r = N.start(state.negotiation, s);
    if (r.error) return r;
    log('npc', `The party negotiates with ${r.profile.name}.`, { tone: 'call' });
    followMood();
    return { ok: true, key: r.key };
  });
  dm('dm:nego:end', ({ outcome } = {}) => endTalk(outcome));
  dm('dm:nego:meter', ({ which, value, delta } = {}) => { if (N.setMeter(state.negotiation, which, { value, delta })) followMood(); });
  dm('dm:nego:argue', ({ kind, result, id } = {}) => {
    const r = N.argue(state.negotiation, { kind, result, id });
    if (!r) return { error: 'No live negotiation.' };
    followMood();
    if (r.ended) endTalk();
    return { ok: true, delta: r.delta, ended: r.ended };
  });
  dm('dm:nego:item', ({ list, text, key } = {}) => (N.addItem(state.negotiation, list, text, key) ? { ok: true } : { error: 'Write it first (six at most).' }));
  dm('dm:nego:item:remove', ({ id, key } = {}) => { N.removeItem(state.negotiation, id, key); });
  dm('dm:nego:reveal', ({ id, on, key } = {}) => {
    const it = N.reveal(state.negotiation, id, on !== false, key);
    if (it?.revealed) log('npc', `Revealed: ${it.text}.`, { tone: 'call' });
  });
  dm('dm:nego:set', ({ moodFollows, shown, key } = {}) => {
    const p = key ? state.negotiation.npcs[key] : N.live(state.negotiation);
    if (!p) return;
    if (typeof moodFollows === 'boolean') p.moodFollows = moodFollows;
    if (typeof shown === 'boolean') p.shown = shown;
    followMood();
  });
  dm('dm:nego:forget', ({ key } = {}) => { if (state.negotiation.live !== key) delete state.negotiation.npcs[key]; });

  // ----- Montage tests -----
  dm('dm:mtest:start', ({ title, goal, limit, rounds, from } = {}) => {
    let source = null;
    const W = state.worldMap;
    if (from === 'road') {
      const to = W?.travel ? W.nodes.find((n) => n.id === (W.travel.dest || W.travel.to)) : null;
      const here = W?.nodes.find((n) => n.id === W.here);
      source = { kind: 'road', name: to ? `the road to ${to.name}` : here ? `the road from ${here.name}` : 'the road' };
    } else if (from === 'town') {
      const at = state.town?.on ? W?.nodes.find((n) => n.id === state.town.at) : null;
      source = { kind: 'town', name: at?.name || 'town' };
    }
    const m = M.start(state.montageTest, { title, goal, limit, rounds, source });
    log('narrate', `Montage test: ${m.title}. ${m.goal} successes before ${m.limit} failures.`, { tone: 'call' });
  });
  dm('dm:mtest:judge', ({ id, charId, text, mark } = {}) => {
    const m = state.montageTest;
    if (!M.judge(m, { id, charId, text, mark })) return { error: 'No such try.' };
    const r = M.advance(m, party());
    if (r.result) settleMontage(m);
    else if (r.round) log('narrate', `${m.title}: round ${r.round}.`);
  });
  dm('dm:mtest:round', () => { if (M.nextRound(state.montageTest)) log('narrate', `${state.montageTest.title}: round ${state.montageTest.round}.`); });
  dm('dm:mtest:call', ({ result } = {}) => {
    const m = state.montageTest;
    if (!M.call(m, result)) return;
    if (!m.result) m.settled = null; // reopened
    settleMontage(m);
  });
  dm('dm:mtest:lostTime', ({ on } = {}) => { state.montageTest.lostTime = !!on; });
  dm('dm:mtest:close', () => { M.close(state.montageTest); });
  socket.on('player:mtest:try', ({ text } = {}, ack) => {
    const c = control.actorOf(state, socket);
    if (!c) return ack?.({ error: 'Join the table first.' });
    const r = M.attempt(state.montageTest, c.id, text);
    broadcast();
    ack?.(r.error ? r : { ok: true });
  });

  // ----- Victories -----
  dm('dm:victory:add', ({ n, why } = {}) => { const e = V.add(state.victories, n ?? 1, why || 'the DM'); if (e) log('system', `Victories: ${state.victories.count}${e.why ? ` (${e.d > 0 ? '+' : ''}${e.d}, ${e.why})` : ''}.`, { vis: 'dm' }); });
  dm('dm:victory:undo', ({ id } = {}) => { V.undo(state.victories, id); });
  dm('dm:victory:respite', ({ respite } = {}) => { if (V.RESPITE.includes(respite)) state.victories.respite = respite; });
  dm('dm:victory:auto', ({ kind, on } = {}) => { if (V.AUTO.includes(kind)) state.victories.auto[kind] = !!on; });
  dm('dm:victory:cash', () => cashIn() || { error: 'No victories banked.' });

  // ----- Forced movement and triggered actions -----
  const names = () => Object.fromEntries([...Object.values(state.players), ...state.combat.enemies].map((x) => [x.id, x.name]));
  const srcOf = (sid, nm = names()) => { const t = sid && state.tokens?.[sid]; return t ? { x: t.x, y: t.y, name: nm[sid] } : null; };
  // Names the party may hear: with fog on, a creature standing where the party cannot see is "something".
  const seenNames = () => {
    const all = names();
    if (!state.map?.fog) return { all, pub: all, sees: () => true };
    const party = new Set(Object.keys(state.players));
    const seen = require('../vision').visibleTiles(state.map, state.tokens, party);
    const sees = (id) => { const t = state.tokens?.[id]; return party.has(id) || (t && seen.has(`${t.x},${t.y}`)); };
    return { all, sees, pub: Object.fromEntries(Object.entries(all).map(([id, n]) => [id, sees(id) ? n : 'something'])) };
  };
  // The lanes the DM may drag along (the page asks once, when a push, pull or slide is armed).
  dm('dm:force:lanes', ({ id, kind, n, src } = {}) => {
    if (!state.map || !state.tokens?.[id]) return { error: 'Put it on the map first.' };
    return { ok: true, lanes: F.lanes(state.map, state.tokens, id, { kind, n, src: srcOf(src) }, names()) };
  });
  dm('dm:force:apply', ({ id, kind, n, src, x, y } = {}) => {
    const t = state.tokens?.[id];
    if (!state.map || !t) return { error: 'Put it on the map first.' };
    const k = Math.max(1, Math.min(F.MAX_N, Math.floor(Number(n)) || 1));
    const ls = F.lanes(state.map, state.tokens, id, { kind, n: k, src: srcOf(src) }, names());
    const hit = F.onLane(ls, Number(x), Number(y));
    if (!hit) return { error: 'That square is not on the line.' };
    const from = { x: t.x, y: t.y };
    const path = [[from.x, from.y], ...hit.lane.tiles.slice(0, hit.index + 1).map(([a, b]) => [a, b])];
    state.tokens[id] = { ...t, x: Number(x), y: Number(y) };
    const ln = (state.combat.lastMove?.n || 0) + 1;
    state.combat.lastMove = { id, path, n: ln }; // the 3D view slides the token along the lane
    state.combat.forced = { id, from, to: { x: Number(x), y: Number(y) } };
    // The log line never names a creature the party cannot see. A push on an unseen creature stays DM-side.
    const v = seenNames();
    if (!v.sees(id)) log('combat', F.describe(v.all[id] || 'It', kind, k, hit.index + 1, hit.lane, hit.index, srcOf(src, v.all)), { tone: 'call', vis: 'dm' });
    else {
      const stop = hit.lane.stop?.by === 'unit' ? { ...hit.lane.stop, name: v.pub[hit.lane.stop.id] || 'something' } : hit.lane.stop;
      log('combat', F.describe(v.all[id] || 'It', kind, k, hit.index + 1, { ...hit.lane, stop }, hit.index, srcOf(src, v.pub)), { tone: 'call' });
    }
    return { ok: true };
  });
  dm('dm:force:undo', () => {
    const f = state.combat.forced;
    if (!f || !state.tokens?.[f.id]) return { error: 'Nothing to put back.' };
    const t = state.tokens[f.id];
    if (t.x !== f.to.x || t.y !== f.to.y) { state.combat.forced = null; return { error: 'It has moved since; nothing to put back.' }; }
    if (Object.entries(state.tokens).some(([oid, o]) => oid !== f.id && o.x === f.from.x && o.y === f.from.y)) return { error: 'Its old square is taken now.' };
    state.tokens[f.id] = { ...state.tokens[f.id], ...f.from };
    state.combat.lastMove = { id: f.id, path: [[f.to.x, f.to.y], [f.from.x, f.from.y]], n: (state.combat.lastMove?.n || 0) + 1 };
    state.combat.forced = null;
    log('combat', `${names()[f.id] || 'It'} is put back.`, { vis: 'dm' });
  });
  // Triggered action: `by` strikes `target` out of turn. attack: the creature's attack index.
  dm('dm:trigger', ({ by, target, attack } = {}) => {
    const game = require('../game');
    const a = game.combatant(by); const t = game.combatant(target);
    if (!a || !t || a === t || (a.hp ?? 1) <= 0) return { error: 'Pick two creatures on the map.' };
    const extra = (state.combat.triggered ||= {})[by] === state.combat.round;
    state.combat.triggered[by] = state.combat.round;
    log('combat', `⚡ ${a.name} takes a triggered action against ${t.name}${extra ? ' (an extra one this round)' : ''}.`, { tone: 'call' });
    const attacker = state.players[a.id] ? a : require('../creatures').withAttack(a, Number(attack) || 0);
    const r = game.attack(attacker, t);
    if (r.blocked) log('combat', r.blocked, { tone: 'bad', vis: 'dm' });
    return { ok: true };
  });
}

module.exports = sockets;
module.exports.onRest = onRest;
module.exports.onCombatEnd = onCombatEnd;
