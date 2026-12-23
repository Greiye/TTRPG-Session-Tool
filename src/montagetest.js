// Montage tests (Mike, Nov 30; inspired by Draw Steel's montage tests, written for this table's own rules).
// A group challenge the whole party works on: a hard road, a city to search, a storm to outrun. The party
// needs `goal` successes before it piles up `limit` failures or runs out of `rounds`. Each round every
// character makes one attempt: the phone says what they try ("I scout ahead"), the DM judges it with one tap.
// Not the Table tools montage (src/table.js), which is a story prompt with one answer per phone.
//
// Bookkeeping only: the tool counts successes, failures and rounds, moves to the next round when everyone has
// gone, and calls the result when a limit is reached. The DM can mark any attempt again, skip a round, or call
// the result outright. Results: success, partial (half the goal or more), failure.
//
// Hooks: a test started from a road leg or a town place remembers where (source). On a road or in town, a
// failure costs one extra clock segment (src/clock.js); the DM can turn that off on the card before the end, and
// Undo puts it back. PR AE road events (docs/backlog.md) can start one with start(..., { source: { kind: 'road' } }).
const { str, int } = require('./util');

const RESULTS = ['success', 'partial', 'failure'];
const blank = () => ({ on: false, n: 0, title: '', goal: 5, limit: 3, rounds: 2, round: 1, attempts: [], result: null, source: null, lostTime: true, spent: 0, settled: null, banked: false });
function ensure(m) { return { ...blank(), ...(m && typeof m === 'object' ? m : {}) }; }

const tally = (m) => ({
  successes: m.attempts.filter((a) => a.mark === 'success').length,
  failures: m.attempts.filter((a) => a.mark === 'fail').length,
});

// Start a test. source: { kind: 'road' | 'town' | 'roadEvent' | null, name }.
function start(m, { title, goal, limit, rounds, source } = {}) {
  Object.assign(m, blank(), {
    on: true, n: (m.n || 0) + 1,
    title: str(title, 80) || 'Montage test',
    goal: int(goal, 1, 12, 5), limit: int(limit, 1, 12, 3), rounds: int(rounds, 1, 6, 2),
    source: source && typeof source === 'object' ? { kind: str(source.kind, 20) || null, name: str(source.name, 60) } : null,
    lostTime: m.lostTime !== false,
  });
  return m;
}

// A phone says what its character tries this round. One attempt per character per round; it may be changed until judged.
function attempt(m, charId, text) {
  if (!m.on || m.result) return { error: 'No montage test is running.' };
  const t = str(text, 120);
  if (!t) return { error: 'Say what you try.' };
  let a = m.attempts.find((x) => x.charId === charId && x.round === m.round);
  if (a?.mark) return { error: 'The DM already judged your try this round.' };
  if (!a) { a = { id: `a${m.n}-${m.round}-${charId}`, charId, round: m.round, text: t, mark: null }; m.attempts.push(a); } else a.text = t;
  return { ok: true, attempt: a };
}

// The DM adds an attempt for a character (say, one without a phone) or judges one. mark: 'success' | 'fail' | null.
function judge(m, { id, charId, text, mark } = {}) {
  if (!m.on) return null;
  let a = id ? m.attempts.find((x) => x.id === id) : null;
  if (!a && charId) {
    a = m.attempts.find((x) => x.charId === charId && x.round === m.round);
    if (!a) { a = { id: `a${m.n}-${m.round}-${charId}`, charId, round: m.round, text: str(text, 120) || 'Helps out', mark: null }; m.attempts.push(a); }
  }
  if (!a) return null;
  a.mark = ['success', 'fail'].includes(mark) ? mark : null;
  return a;
}

// The result the counts give now, or null while the test runs. `party` is the number of characters taking part.
function check(m, party) {
  if (!m.on || m.result) return m.result;
  const { successes, failures } = tally(m);
  if (successes >= m.goal) return 'success';
  const roundDone = party > 0 && m.attempts.filter((a) => a.round === m.round && a.mark).length >= party;
  const outOfTime = failures >= m.limit || (roundDone && m.round >= m.rounds);
  if (!outOfTime) return null;
  return successes >= Math.ceil(m.goal / 2) ? 'partial' : 'failure';
}
// After a judgment: call the result, or go to the next round when every character has gone. Returns what changed.
function advance(m, party) {
  const r = check(m, party);
  if (r) { m.result = r; return { result: r }; }
  if (party > 0 && m.attempts.filter((a) => a.round === m.round && a.mark).length >= party && m.round < m.rounds) { m.round += 1; return { round: m.round }; }
  return {};
}
function nextRound(m) { if (!m.on || m.result) return false; if (m.round >= m.rounds) return false; m.round += 1; return true; }
// The DM calls it: success, partial or failure; null reopens the test.
function call(m, result) {
  if (!m.on) return false;
  m.result = RESULTS.includes(result) ? result : null;
  return true;
}
function close(m) { m.on = false; }

// Phones see their own try and everyone's marks; the TV sees counts and marks. Only the DM sees `lostTime`/`spent`.
function viewFor(m, viewer) {
  const x = ensure(m);
  if (!x.on) return { on: false, n: x.n };
  const { successes, failures } = tally(x);
  const out = { on: true, n: x.n, title: x.title, goal: x.goal, limit: x.limit, rounds: x.rounds, round: x.round, result: x.result, source: x.source, successes, failures,
    attempts: x.attempts.map(({ id, charId, round, text, mark }) => ({ id, charId, round, text, mark })) };
  if (viewer.role === 'dm') Object.assign(out, { lostTime: x.lostTime, spent: x.spent });
  return out;
}

module.exports = { RESULTS, blank, ensure, tally, start, attempt, judge, check, advance, nextRound, call, close, viewFor };
