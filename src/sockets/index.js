// Socket wiring: every connection gets the state, then role-gated handlers.
const { DM_KEY, CODM_KEY, BATTLE_KEY, SOCIAL_KEY, MUSIC_KEY } = require('../config');
const { isLocalAddr } = require('../net');
const { stateFor, broadcast } = require('../state');
const worldSockets = require('./worldmap');
const recorder = require('../recorder');
const features = require('../features');
require('../lobby'); // state.lobby: the TV opens on the landing page each server start
require('../testparty').bootTestMode(); // test mode: one test player at a fresh table (Nov 18)

// Hardening (audit): a malformed event from any phone must not take the table down.
// - A null payload counts as "no payload", so `({ id } = {})` defaults apply.
// - A handler that throws is logged and dropped; the server keeps running.
function guard(socket) {
  const on = socket.on.bind(socket);
  socket.on = (event, fn) => on(event, (...args) => {
    if (args[0] === null) args[0] = undefined;
    // Planning › Modules (src/features.js): a switched-off module's events are refused for everyone.
    const off = features.blocked(require('../state').state, event, args[0]);
    if (off) { const ack = args.find((a) => typeof a === 'function'); ack?.({ error: features.refusal(off) }); return undefined; }
    try { return fn(...args); } catch (e) {
      console.warn(`  Event "${event}" failed and was ignored: ${e.message}`);
      recorder.failed(socket, event, e.message); // session recorder (tools/replay.js); a no-op unless recording
    }
  });
  return socket;
}

module.exports = function sockets(io) {
  recorder.start(require('../state').state); // only with --record or RECORD set (src/recorder.js)
  io.on('connection', (socket) => {
    guard(socket);
    recorder.attach(socket);
    socket.emit('state', stateFor(socket));

    // TV pages announce themselves so the DM laptop knows whether it should output audio.
    socket.on('screen:hello', () => { socket.data.screen = true; broadcast(); });

    // Roles: DM (localhost or DM_KEY), co-DM (CODM_KEY: every DM permission, Mike Nov 16),
    // Battle Master (BATTLE_KEY), Social Master (SOCIAL_KEY), Music Co-DM (MUSIC_KEY).
    // A helper key wins over localhost, so a helper link opened on the laptop still gets the helper's view.
    socket.on('dm:auth', ({ key } = {}, ack) => {
      const byKey = { [CODM_KEY]: 'dm', [BATTLE_KEY]: 'battle', [SOCIAL_KEY]: 'social', [MUSIC_KEY]: 'music' };
      socket.data.role = key === DM_KEY ? 'dm' : (key && byKey[key]) || (isLocalAddr(socket.handshake.address) ? 'dm' : null);
      socket.data.coDm = !!key && key === CODM_KEY; // counted on the DM page's Co-DM card
      // The 'dms' room gets secret rolls; the Battle Master rolls for the DM's creatures, so they get them too.
      if (['dm', 'battle'].includes(socket.data.role)) socket.join('dms'); else socket.leave('dms');
      ack?.({ ok: !!socket.data.role, role: socket.data.role });
      broadcast();
    });

    // Planning › Modules (Mike, Nov 26): the DM turns whole features on or off. Not for helpers.
    socket.on('dm:features:set', ({ id, on, all } = {}, ack) => {
      if (socket.data.role !== 'dm') return ack?.({ error: 'Only the DM changes modules.' });
      const r = all ? features.setAll(require('../state').state, !!on) : features.set(require('../state').state, id, on);
      if (!r.error) broadcast();
      ack?.(r);
    });

    require('./player')(socket);
    require('./dm')(socket);
    require('./plans')(socket);
    require('./atmo')(socket);
    require('./sound')(socket); // soundscape: DM and Music Co-DM (src/soundscape.js)
    // Phase 5: what kind of screen this is (phone, tablet or laptop). Spectators are phone only.
    socket.on('client:device', ({ device } = {}) => {
      if (['phone', 'tablet', 'laptop'].includes(device)) socket.data.device = device;
    });
    require('./spectator')(socket);
    require('./quiz')(socket);
    require('./downtime')(socket);
    require('./journal')(socket);
    require('./storygraph')(socket); // Story Nodes Graph in Planning (Nov 21)
    require('./takeover')(socket);
    require('./legends')(socket);
    // TV landing page (src/lobby.js): Start game from the first joined player's phone, or the DM.
    socket.on('lobby:start', (_p, ack) => {
      const L = require('../lobby');
      const me = require('../control').actorOf(require('../state').state, socket);
      if (socket.data.role !== 'dm' && !(me && me.id === L.starter())) return ack?.({ error: 'The first player to join starts the game.' });
      const r = L.start();
      broadcast();
      ack?.(r);
    });
    worldSockets(socket);
    require('./moments')(socket);
    require('./table')(socket); // Phase I table tools
    require('./living')(socket);
    require('./puzzle')(socket);
    require('./web')(socket);
    require('./dungeon')(socket);
    require('./town')(socket); // town visits (PR V)
    require('./tableplay')(socket); // key bank, battle cries, NPC memory and voices (PR AD)
    require('./lore')(socket); // Lore tab (Mike, Nov 16)
    require('./designer')(socket); // Creature Designer and lore wiki (PR W)
    require('./challenges')(socket); // negotiation, montage tests, victories, forced movement (Nov 30)
  });
};
module.exports.guard = guard;
