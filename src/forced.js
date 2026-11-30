// Forced movement and triggered actions on the 3D battle map (Mike, Nov 30; inspired by Draw Steel's push, pull
// and slide, written for this table's own rules).
//   push N   the target moves up to N squares straight away from the source
//   pull N   the target moves up to N squares straight toward the source
//   slide N  the target moves up to N squares in a straight line the DM picks (any of 8 directions)
// The DM drags the token and it snaps to the squares on its lane (public/js/iso3d.js). Forced movement uses
// none of the target's own movement. A lane stops early at the map edge, a wall, a prop that blocks walking,
// another token, or a slope more than one step up; the log says what it hit and how far it fell, and the DM
// decides any damage (judgment stays with the DM). Undo: "Put back" on the unit menu returns the last forced move.
//
// Triggered actions: the DM drags one token onto another to make a free strike out of turn (a creature uses one
// of its attacks; a character rolls its normal attack). Each combatant's triggered action is counted per round
// (state.combat.triggered); a second one in a round still works, the menu just says it is extra.
const iso = require('./iso');
const { int } = require('./util');

const KINDS = ['push', 'pull', 'slide'];
const MAX_N = 10;
const DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const key = (x, y) => `${x},${y}`;
const sgn = Math.sign;

// The straight 8-way direction from a to b (the nearest of the 8 for off-angle lines), or null on the same square.
function dirTo(a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  if (!dx && !dy) return null;
  // Snap the angle to the nearest 45 degrees, so a target 3 across and 1 down is pushed straight across.
  const ang = Math.atan2(dy, dx);
  const oct = Math.round(ang / (Math.PI / 4));
  const d = [Math.round(Math.cos(oct * Math.PI / 4)), Math.round(Math.sin(oct * Math.PI / 4))];
  return [sgn(d[0]), sgn(d[1])];
}

// What stands in the way of stepping from (x, y) to (nx, ny). Returns null when the step is clear.
function blocker(map, tokens, id, x, y, nx, ny, names = {}) {
  if (nx < 0 || ny < 0 || nx >= map.cols || ny >= map.rows) return { by: 'edge', name: 'the edge of the map' };
  const k = key(nx, ny);
  if (map.terrain?.[k] === 'wall') return { by: 'wall', name: 'a wall' };
  const prop = map.props?.[k];
  if (prop && iso.RULES.obstacles[prop]?.blocksMove) return { by: 'prop', name: `a ${prop}` };
  const other = Object.entries(tokens || {}).find(([oid, t]) => oid !== id && t.x === nx && t.y === ny);
  if (other) return { by: 'unit', id: other[0], name: names[other[0]] || 'another creature' };
  const up = (map.elev?.[k] || 0) - (map.elev?.[key(x, y)] || 0);
  if (up > 1) return { by: 'slope', name: 'a steep slope' };
  return null;
}

// One lane: the squares the target can be moved to, in order, plus what stopped it short (if anything).
// Each square carries `fall`: the steps dropped on the way there (only drops of 2 or more count).
function lane(map, tokens, id, dir, n, names) {
  const t = tokens?.[id];
  if (!map || !t || !dir) return null;
  const tiles = [];
  let x = t.x; let y = t.y; let fall = 0; let stop = null;
  for (let i = 0; i < n; i++) {
    const nx = x + dir[0]; const ny = y + dir[1];
    stop = blocker(map, tokens, id, x, y, nx, ny, names);
    if (stop) { stop.at = [nx, ny]; break; }
    const down = (map.elev?.[key(x, y)] || 0) - (map.elev?.[key(nx, ny)] || 0);
    if (down >= 2) fall += down;
    x = nx; y = ny;
    tiles.push([x, y, fall]);
  }
  return { dir, tiles, stop, short: tiles.length < n };
}

// Every lane a forced move may take: one for push and pull, eight for slide.
function lanes(map, tokens, id, { kind, n, src } = {}, names) {
  if (!KINDS.includes(kind)) return [];
  const t = tokens?.[id];
  const k = int(n, 1, MAX_N, 1);
  if (!t) return [];
  if (kind === 'slide') return DIRS.map((d) => lane(map, tokens, id, d, k, names)).filter(Boolean);
  if (!src) return [];
  const d = kind === 'push' ? dirTo(src, t) : dirTo(t, src);
  const l = d && lane(map, tokens, id, d, kind === 'pull' ? Math.min(k, Math.max(Math.abs(src.x - t.x), Math.abs(src.y - t.y)) - 1) : k, names);
  return l ? [l] : [];
}

// Find (x, y) on the lanes. Returns { lane, index } or null.
function onLane(ls, x, y) {
  for (const l of ls) { const i = l.tiles.findIndex(([tx, ty]) => tx === x && ty === y); if (i >= 0) return { lane: l, index: i }; }
  return null;
}

// The log line for a finished forced move.
function describe(name, kind, n, moved, lane, index, src) {
  const verb = { push: 'pushed', pull: 'pulled', slide: 'slid' }[kind];
  const sq = (k) => `${k} square${k === 1 ? '' : 's'}`;
  let s = `${name} is ${verb} ${sq(moved)}${moved < n ? ` of ${n}` : ''}${src?.name && kind !== 'slide' ? ` by ${src.name}` : ''}`;
  const end = moved === lane.tiles.length; // stopped at the end of the lane: if the lane was short, it hit something
  if (end && lane.stop && lane.short) s += ` and hits ${lane.stop.name}`;
  const fall = lane.tiles[index]?.[2] || 0;
  if (fall) s += ` and falls ${fall} step${fall === 1 ? '' : 's'}`;
  return `${s}.`;
}

module.exports = { KINDS, MAX_N, DIRS, dirTo, blocker, lane, lanes, onLane, describe };
