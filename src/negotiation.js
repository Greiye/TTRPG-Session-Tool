// Negotiation (Mike, Nov 30; inspired by Draw Steel's negotiations, written for this table's own rules).
// While the party talks an NPC round, the NPC has two meters, each 0 to 5 pips:
//   Interest  how much the NPC wants a deal. It decides what the NPC will offer (OFFERS below).
//   Patience  how many more arguments the NPC will hear. Each argument uses one; at 0 the talk ends.
// Each NPC also has hidden Motivations (appeal to one: Interest goes up) and Pitfalls (touch one: Interest
// goes down). The DM reveals them one at a time; phones and the TV see only the revealed ones.
//
// Bookkeeping only: the DM judges each argument with one tap (better, no change, worse), and the tool moves the
// pips, marks a motivation as used and ends the talk when Patience runs out. Every pip stays editable (+ / -).
// The NPC's expression follows Interest on the visual novel box unless the DM turns "Mood follows" off.
//
// State: state.negotiation = { npcs: { key: profile }, live: key | null, n }. A profile outlives the talk, so
// going back to the same NPC picks up where it stopped. key is the cast id (cast-12) or the pool id.
// PR AF (docs/backlog.md) will give NPCs pip stats: when an NPC has stats.attitude / stats.nerve (0 to 6),
// a new profile starts from them (startFrom below).
const { str, int } = require('./util');

const MAX = 5;
const MAX_ITEMS = 6; // motivations or pitfalls per NPC
// What the NPC offers at each Interest. Plain labels, editable here; no system rules hang on them.
const OFFERS = ['Walks away, and may turn hostile', 'No deal', 'A small favour, at a cost', 'Yes, at a cost', 'Yes', 'Yes, and more than asked'];
// The expression the visual novel box shows at each Interest, when mood follows the meters.
const MOODS = ['angry', 'suspicious', 'suspicious', 'neutral', 'happy', 'happy'];

const fresh = () => ({ npcs: {}, live: null, n: 0 });
function ensure(n) {
  const x = n && typeof n === 'object' ? n : fresh();
  x.npcs ??= {};
  x.live ??= null;
  x.n ??= 0;
  return x;
}

// A new profile. PR AF pip stats (0 to 6) map onto 0 to 5 when present; otherwise Interest 2, Patience 3.
function startFrom(npc = {}) {
  const st = npc.stats || {};
  const scale = (v, d) => (Number.isFinite(Number(v)) ? int(Math.round((Number(v) * MAX) / 6), 0, MAX, d) : d);
  return { interest: scale(st.attitude, 2), patience: scale(st.nerve, 3) };
}
function profile(neg, key, name, npc) {
  neg.npcs[key] ??= { name: str(name, 40) || 'NPC', ...startFrom(npc), motivations: [], pitfalls: [], moodFollows: true, shown: true, history: [], outcome: null };
  if (name) neg.npcs[key].name = str(name, 40);
  return neg.npcs[key];
}
const live = (neg) => (neg?.live ? neg.npcs[neg.live] || null : null);
const offer = (p) => OFFERS[int(p.interest, 0, MAX, 0)];

// Start (or resume) a negotiation with the NPC the DM is speaking as.
function start(neg, { key, name, npc } = {}) {
  key = str(key, 60) || str(name, 40).toLowerCase();
  if (!key) return { error: 'Pick an NPC to negotiate with first.' };
  const p = profile(neg, key, name, npc);
  p.outcome = null;
  neg.live = key;
  neg.n += 1;
  return { ok: true, key, profile: p };
}
// End the talk. The outcome is what Interest offers now, unless the DM gives another.
function end(neg, outcome) {
  const p = live(neg);
  if (!p) return null;
  p.outcome = str(outcome, 120) || offer(p);
  neg.live = null;
  return p;
}

function note(p, text) { p.history.unshift({ t: Date.now(), text: str(text, 160) }); p.history.length = Math.min(p.history.length, 20); }

// Set a meter (absolute) or nudge it (delta). Returns the profile or null.
function setMeter(neg, which, { value, delta } = {}) {
  const p = live(neg);
  if (!p || !['interest', 'patience'].includes(which)) return null;
  const was = p[which];
  p[which] = int(delta !== undefined ? was + Number(delta) : value, 0, MAX, was);
  return p;
}

// Motivations and pitfalls: the DM writes them before or during the talk, hidden until revealed.
const LISTS = ['motivations', 'pitfalls'];
function addItem(neg, list, text, key) {
  const p = key ? neg.npcs[key] : live(neg);
  const t = str(text, 80);
  if (!p || !LISTS.includes(list) || !t) return null;
  if (p[list].length >= MAX_ITEMS) return null;
  const item = { id: `${list[0]}${Date.now().toString(36)}${p[list].length}`, text: t, revealed: false, used: false };
  p[list].push(item);
  return item;
}
function findItem(p, id) {
  for (const list of LISTS) { const it = p?.[list].find((x) => x.id === id); if (it) return { it, list }; }
  return null;
}
function removeItem(neg, id, key) {
  const p = key ? neg.npcs[key] : live(neg);
  const f = findItem(p, id);
  if (!f) return false;
  p[f.list] = p[f.list].filter((x) => x !== f.it);
  return true;
}
function reveal(neg, id, on = true, key) {
  const p = key ? neg.npcs[key] : live(neg);
  const f = findItem(p, id);
  if (!f) return null;
  f.it.revealed = !!on;
  return f.it;
}

// One argument, judged by the DM. kind: 'plain' (result: 1 better, 0 no change, -1 worse), 'motivation' or
// 'pitfall' (id names which). Every argument uses one Patience. A motivation already appealed to gives nothing
// more (it is marked used); a pitfall always costs Interest. Returns { profile, ended } or null.
function argue(neg, { kind = 'plain', result = 0, id } = {}) {
  const p = live(neg);
  if (!p) return null;
  let d = 0;
  let what = 'An argument';
  if (kind === 'motivation' || kind === 'pitfall') {
    const f = findItem(p, id);
    if (!f || f.list !== `${kind}s`) return null;
    f.it.revealed = true;
    if (kind === 'pitfall') { d = -1; what = `A pitfall (${f.it.text})`; }
    else { d = f.it.used ? 0 : 1; what = `An appeal to ${f.it.text}${f.it.used ? ', again' : ''}`; f.it.used = true; }
  } else d = Math.sign(Number(result) || 0);
  p.interest = int(p.interest + d, 0, MAX, p.interest);
  p.patience = int(p.patience - 1, 0, MAX, p.patience);
  note(p, `${what}: Interest ${d > 0 ? 'up' : d < 0 ? 'down' : 'holds'} (${p.interest}), Patience ${p.patience}.`);
  const ended = p.patience <= 0 || p.interest <= 0;
  return { profile: p, ended, delta: d };
}

// The expression the VN box should wear for this profile, or null when the DM drives it by hand.
const moodOf = (p) => (p && p.moodFollows !== false ? MOODS[int(p.interest, 0, MAX, 0)] : null);

// What a viewer gets. The DM: everything. Phones and the TV: the live talk only, meters when shown, the
// revealed motivations and pitfalls, and how many are still hidden.
function viewFor(neg, viewer) {
  const n = ensure(neg);
  if (viewer.role === 'dm') return { ...n, offers: OFFERS, max: MAX };
  const p = live(n);
  if (!p) return { live: null, n: n.n };
  const pub = (list) => p[list].filter((x) => x.revealed).map(({ id, text, used }) => ({ id, text, used }));
  return {
    live: n.live, n: n.n, max: MAX,
    npc: { name: p.name, shown: p.shown !== false, interest: p.shown !== false ? p.interest : null, patience: p.shown !== false ? p.patience : null,
      offer: p.shown !== false ? offer(p) : null, motivations: pub('motivations'), pitfalls: pub('pitfalls'),
      hidden: { motivations: p.motivations.filter((x) => !x.revealed).length, pitfalls: p.pitfalls.filter((x) => !x.revealed).length } },
  };
}

module.exports = { MAX, OFFERS, MOODS, fresh, ensure, startFrom, profile, live, offer, start, end, setMeter, addItem, removeItem, reveal, argue, moodOf, viewFor };
