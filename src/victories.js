// Victories and Respite (Mike, Nov 30; inspired by Draw Steel, written for this table's own rules).
// The party banks a victory for each challenge it overcomes during an adventure: a won fight, a deal struck, a
// montage test passed. At Camp, a long rest is a respite: the banked victories are cashed in and each character
// at the table gains that many experience (c.xp on the sheet). What experience buys stays with Mike's system.
//
// Bookkeeping, with a one-tap override for each automatic step:
//   - a won fight, a negotiation that ends on Yes or better, and a successful montage test each add one victory
//     by themselves (auto: true); the DM card lists them with an undo.
//   - ending camp with a long rest cashes in, unless the DM set Respite to "Ask" (a button on the card) or "Off".
// The DM can also add or remove victories by hand at any time.
const { str, int } = require('./util');

const RESPITE = ['auto', 'ask', 'off'];
const AUTO = ['combat', 'negotiation', 'montage'];
const fresh = () => ({ count: 0, log: [], cashed: [], respite: 'auto', auto: { combat: true, negotiation: true, montage: true }, n: 0 });
function ensure(v) {
  const x = { ...fresh(), ...(v && typeof v === 'object' ? v : {}) };
  x.auto = { ...fresh().auto, ...(x.auto || {}) };
  if (!RESPITE.includes(x.respite)) x.respite = 'auto';
  return x;
}

// Add (or with n < 0 take back) victories. why: a short reason for the log; kind: what earned it.
function add(v, n = 1, why = '', kind = 'dm', auto = false) {
  const d = int(n, -20, 20, 0);
  if (!d) return null;
  const was = v.count;
  v.count = Math.max(0, Math.min(99, v.count + d));
  if (v.count === was) return null;
  v.n += 1;
  const e = { id: v.n, at: Date.now(), d: v.count - was, why: str(why, 80), kind: str(kind, 20), auto: !!auto };
  v.log.unshift(e);
  v.log.length = Math.min(v.log.length, 30);
  return e;
}
// An automatic victory, when that source is switched on.
function earn(v, kind, why) { return AUTO.includes(kind) && v.auto[kind] !== false ? add(v, 1, why, kind, true) : null; }
// Undo one log entry (the DM's override for an automatic victory).
function undo(v, id) {
  const e = v.log.find((x) => x.id === Number(id) && !x.undone && !x.cashed); // cashed-in victories are spent
  if (!e) return null;
  v.count = Math.max(0, v.count - e.d);
  e.undone = true;
  return e;
}

// Cash in: each character at the table gains xp equal to the banked victories; the bank empties.
// chars: the roster entries to credit. Returns { amount, names } or null when nothing is banked.
function cashIn(v, chars) {
  const amount = v.count;
  if (!amount) return null;
  const names = [];
  for (const c of chars) { c.xp = (Number(c.xp) || 0) + amount; names.push(c.name); }
  v.cashed.unshift({ at: Date.now(), amount, names });
  v.cashed.length = Math.min(v.cashed.length, 20);
  v.count = 0;
  v.pending = false;
  for (const e of v.log) e.cashed = true;
  return { amount, names };
}

function viewFor(v, viewer) {
  const x = ensure(v);
  if (viewer.role === 'dm') return x;
  return { count: x.count, pending: !!x.pending, last: x.cashed[0] ? { amount: x.cashed[0].amount, at: x.cashed[0].at } : null };
}

module.exports = { RESPITE, AUTO, fresh, ensure, add, earn, undo, cashIn, viewFor };
