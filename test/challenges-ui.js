// Browser test for the Draw Steel-inspired mechanics (Mike, Nov 30): negotiation meters on the TV and the
// phone, the montage try box on the phone, and forced movement on the 3D map: the DM arms a push from the unit
// menu, drags the token with the mouse, and it lands on the lane square, not where the pointer let go.
// Usage: node test/challenges-ui.js  (SHOTS=dir also saves screenshots)
const { chromium } = require('playwright');
const { harness, poll } = require('./helpers');
const h = harness('challenges-ui');
const { ok, until, call } = h;
const SHOTS = process.env.SHOTS;

(async () => {
  const srv = await h.boot();
  const dm = await h.dm();
  const room = await h.room();
  const a = await h.player(room, 'Mira', 'Fighter');
  await until(() => dm.last?.players.length === 1);
  dm.emit('dm:worldmap:show', { on: false });

  const b = await chromium.launch();
  const errors = [];
  const open = async (url, opts) => {
    const p = await (await b.newContext(opts)).newPage();
    p.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
    await p.goto(h.URL + url);
    return p;
  };
  const dmp = await open('/dm?key=dmkey', { viewport: { width: 1440, height: 900 } });
  const tv = await open('/screen', { viewport: { width: 1280, height: 720 } });
  const ph = await open(`/play?takeover=${a.me.id}&key=dmkey`, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await tv.waitForFunction(() => window.tvLast);
  await tv.evaluate(() => { const st = document.getElementById('tvStats'); if (st) st.hidden = true; }); // the stats card covers the TV at start

  // Negotiation: meters on the TV and phone once the DM starts it in social mode.
  dm.emit('dm:mode', { mode: 'social' });
  await until(() => dm.last.mode === 'social');
  await call(dm, 'dm:nego:start', {});
  await call(dm, 'dm:nego:item', { list: 'pitfalls', text: 'The old war' });
  ok(await poll(tv, () => document.querySelectorAll('#chHud .ch-nego .ch-pips.int i.on').length === 2, null, 5000), 'the TV shows Interest 2');
  ok(await poll(ph, () => /1 more unknown/.test(document.querySelector('.ch-hud.phone')?.textContent || ''), null, 5000), 'the phone shows one hidden item');
  await call(dm, 'dm:nego:argue', { kind: 'plain', result: 1 });
  ok(await poll(tv, () => document.querySelectorAll('#chHud .ch-pips.int i.on').length === 3 && document.querySelector('#chHud .ch-pips.int i.new'), null, 5000), 'a new Interest pip pops in on the TV');
  if (SHOTS) await tv.screenshot({ path: `${SHOTS}/challenges-tv-nego.png` });
  await call(dm, 'dm:nego:end', {});
  dm.emit('dm:mode', { mode: 'exploration' });

  // Montage test: the phone sends a try from its box, the DM sees it.
  await call(dm, 'dm:mtest:start', { title: 'Storm pass', goal: 2, limit: 2, rounds: 2 });
  await ph.waitForSelector('.ch-trybox:not([hidden]) input', { timeout: 5000 });
  await ph.fill('.ch-trybox input', 'I read the clouds');
  await ph.click('.ch-trybox button');
  ok(await until(() => dm.last.montageTest.attempts[0]?.text === 'I read the clouds', 3000), 'the try reaches the DM');
  ok(await poll(tv, () => /Storm pass/.test(document.querySelector('#chHud .ch-mont')?.textContent || ''), null, 5000), 'the TV shows the montage test');
  await call(dm, 'dm:mtest:close', {});

  // Forced movement on the 3D map.
  dm.emit('dm:enemy:add', { name: 'Goblin', hp: 50, ac: 10, atk: 3, dmg: 1 });
  await until(() => dm.last.combat.enemies.length === 1);
  const gob = dm.last.combat.enemies[0].id;
  dm.emit('dm:map', { cols: 12, rows: 8 });
  await until(() => dm.last.map && dm.last.tokens?.[a.me.id]);
  dm.emit('dm:token', { id: a.me.id, x: 3, y: 4 });
  dm.emit('dm:token', { id: gob, x: 4, y: 4 });
  await until(() => dm.last.tokens?.[gob]?.x === 4 && dm.last.tokens[a.me.id].x === 3);
  dm.emit('dm:mode', { mode: 'combat' });
  ok(await poll(dmp, () => window.IsoDm?.battle?.getView()?.units, null, 15000), 'the DM page shows the 3D map');
  await poll(dmp, (id) => window.IsoDm.battle.getView().units[id]?.x === 4, gob, 5000);

  // The unit menu offers the push (from the creature whose turn it is) as a cascading item; arm it directly.
  await dmp.evaluate(({ g, p }) => window.IsoDm.arm(g, 'push', 3, p), { g: gob, p: a.me.id });
  ok(await poll(dmp, () => window.IsoDm.force?.lanes?.[0]?.tiles.length === 3, null, 3000), 'the push lane is three squares long');
  ok(await dmp.locator('.iso-force').isVisible(), 'a banner says what to drag');
  if (SHOTS) await dmp.screenshot({ path: `${SHOTS}/challenges-dm-push.png` });

  // Drag the goblin with the mouse, letting go off the lane (a square up): it snaps to the lane.
  const from = await dmp.evaluate((id) => window.IsoDm.battle.screenOf(id), gob);
  const cam = await dmp.evaluate((id) => ({ u: window.IsoDm.battle.screenOf(id) }), a.me.id);
  // Screen step for one square along the push (from Mira to the goblin), times two more, plus a nudge off the line.
  const step = { x: from.x - cam.u.x, y: from.y - cam.u.y };
  await dmp.mouse.move(from.x, from.y - from.size * 0.3);
  await dmp.mouse.down();
  for (let i = 1; i <= 8; i++) await dmp.mouse.move(from.x + step.x * (2 * i / 8) + 6, from.y + step.y * (2 * i / 8) - from.size * 0.3 - 4);
  ok(await poll(dmp, () => document.querySelector('.iso-layer')?.classList.contains('dragging') || document.querySelector('.dragging'), null, 2000), 'the drag is under way');
  await dmp.mouse.up();
  ok(await until(() => dm.last.tokens[gob].y === 4 && dm.last.tokens[gob].x > 4, 4000), `the goblin lands on the lane (x ${dm.last.tokens[gob].x}, y ${dm.last.tokens[gob].y})`);
  ok(!dm.last.combat.moved?.[gob], 'the push used none of its movement');
  ok(dm.last.log.some((l) => /is pushed \d square/.test(l.text)), 'the log says it was pushed');
  ok(await poll(dmp, () => !window.IsoDm.force && !document.querySelector('.iso-force'), null, 2000), 'the push is used up');

  // Triggered action: the menu after dropping one token on another.
  await dmp.evaluate(({ g, p }) => window.IsoDm.trigger(g, p, 600, 300), { g: gob, p: a.me.id });
  ok(await poll(dmp, () => /Triggered action/.test(document.body.innerText) && /Free strike|Attack/.test(document.body.innerText), null, 2000), 'the triggered action menu opens');
  if (SHOTS) await dmp.screenshot({ path: `${SHOTS}/challenges-dm-trigger.png` });
  await dmp.keyboard.press('Escape');

  ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await b.close();
  await h.done(srv);
})().catch((e) => { console.error(e); process.exit(1); });
