// Draw Steel-inspired mechanics (Mike, Nov 30): negotiation, montage tests, victories and respite, forced
// movement and triggered actions. Pure rules first, then the socket events and what each viewer sees.
const { harness } = require('./helpers');
const N = require('../src/negotiation');
const M = require('../src/montagetest');
const V = require('../src/victories');
const Fo = require('../src/forced');
const h = harness('challenges');
const { ok, until, call } = h;

// ----- Negotiation rules -----
{
  const neg = N.fresh();
  ok(N.start(neg, {}).error, 'a negotiation needs an NPC');
  const r = N.start(neg, { key: 'cast-1', name: 'Mirela' });
  ok(r.ok && r.profile.interest === 2 && r.profile.patience === 3, 'a new NPC starts at Interest 2, Patience 3');
  ok(N.startFrom({ stats: { attitude: 6, nerve: 0 } }).interest === 5 && N.startFrom({ stats: { attitude: 6, nerve: 0 } }).patience === 0, 'PR AF pip stats (0-6) map onto the meters');
  const mo = N.addItem(neg, 'motivations', 'Protection');
  const pi = N.addItem(neg, 'pitfalls', 'Her late husband');
  ok(mo && pi && !mo.revealed, 'motivations and pitfalls start hidden');
  let a = N.argue(neg, { kind: 'motivation', id: mo.id });
  ok(a.delta === 1 && a.profile.interest === 3 && a.profile.patience === 2 && mo.revealed && mo.used, 'an appeal to a motivation: Interest up, Patience down, revealed');
  a = N.argue(neg, { kind: 'motivation', id: mo.id });
  ok(a.delta === 0 && a.profile.interest === 3, 'the same motivation twice gives nothing more');
  a = N.argue(neg, { kind: 'pitfall', id: pi.id });
  ok(a.delta === -1 && a.ended, 'a pitfall lowers Interest; Patience 0 ends the talk');
  ok(N.moodOf(a.profile) === 'suspicious' && N.moodOf({ interest: 5 }) === 'happy', 'the VN mood follows Interest');
  N.setMeter(neg, 'interest', { value: 9 });
  ok(N.live(neg).interest === 5, 'meters stay within 0 to 5');
  const tv = N.viewFor(neg, { role: 'screen' });
  ok(tv.npc.motivations.length === 1 && tv.npc.pitfalls.length === 1 && tv.npc.hidden.motivations === 0, 'the TV sees revealed items only');
  N.addItem(neg, 'pitfalls', 'Secret debt');
  const ph = N.viewFor(neg, { role: 'player', charId: 'x' });
  ok(ph.npc.hidden.pitfalls === 1 && !JSON.stringify(ph).includes('Secret debt'), 'a hidden pitfall never reaches a phone');
  N.live(neg).shown = false;
  ok(N.viewFor(neg, { role: 'screen' }).npc.interest === null, 'the DM can hide the meters');
  const p = N.end(neg);
  ok(p.outcome === N.OFFERS[5] && neg.live === null && neg.npcs['cast-1'], 'ending keeps the profile for next time');
}

// ----- Montage test rules -----
{
  const m = M.blank();
  M.start(m, { title: 'Cross the marsh', goal: 3, limit: 2, rounds: 2 });
  ok(m.on && m.round === 1, 'a montage test starts on round 1');
  ok(M.attempt(m, 'a', '').error && M.attempt(m, 'a', 'I find the dry path').ok, 'a phone must say what it tries');
  M.judge(m, { charId: 'a', mark: 'success' });
  M.judge(m, { charId: 'b', text: 'Carries the packs', mark: 'success' });
  ok(M.advance(m, 2).round === 2, 'when everyone has gone, the next round starts');
  ok(M.attempt(m, 'a', 'Again').ok && m.attempts.filter((x) => x.charId === 'a').length === 2, 'one try per round');
  M.judge(m, { charId: 'a', mark: 'fail' });
  M.judge(m, { charId: 'b', mark: 'fail' });
  ok(M.advance(m, 2).result === 'partial', 'two failures end it: 2 of 3 successes is a partial success');
  M.call(m, 'success');
  ok(m.result === 'success', 'the DM can call the result');
  const tv = M.viewFor(m, { role: 'screen' });
  ok(tv.successes === 2 && tv.lostTime === undefined, 'the TV sees the counts, not the DM switches');
}

// ----- Victories rules -----
{
  const v = V.fresh();
  const e = V.earn(v, 'combat', 'a won fight');
  ok(v.count === 1 && e.auto, 'a won fight banks a victory');
  v.auto.negotiation = false;
  ok(!V.earn(v, 'negotiation', 'x') && v.count === 1, 'a switched-off source banks nothing');
  V.undo(v, e.id);
  ok(v.count === 0, 'one tap undoes an automatic victory');
  V.add(v, 3, 'boss');
  const chars = [{ name: 'Thorn', xp: 2 }, { name: 'Vex' }];
  ok(V.cashIn(v, chars).amount === 3 && chars[0].xp === 5 && chars[1].xp === 3 && v.count === 0, 'cashing in gives each character xp and empties the bank');
  ok(!V.undo(v, v.log[0].id), 'cashed-in victories cannot be undone');
}

// ----- Forced movement rules -----
{
  const map = { cols: 8, rows: 6, terrain: { '6,2': 'wall' }, props: { '2,4': 'rock' }, elev: { '3,1': 3 } };
  const tokens = { a: { x: 1, y: 2 }, b: { x: 2, y: 2 }, c: { x: 2, y: 0 } };
  let ls = Fo.lanes(map, tokens, 'b', { kind: 'push', n: 5, src: tokens.a });
  ok(ls.length === 1 && ls[0].tiles.map((t) => t[0]).join() === '3,4,5' && ls[0].stop.by === 'wall', 'push goes straight away and stops at the wall');
  ok(/pushed 3 squares of 5 by A and hits a wall/.test(Fo.describe('B', 'push', 5, 3, ls[0], 2, { name: 'A' })), 'the log says what it hit');
  ls = Fo.lanes(map, tokens, 'b', { kind: 'pull', n: 3, src: { x: 5, y: 2 } });
  ok(ls[0].tiles.map((t) => t[0]).join() === '3,4', 'pull stops next to the source');
  ls = Fo.lanes(map, tokens, 'b', { kind: 'slide', n: 2 });
  ok(ls.length === 8, 'slide offers all eight lines');
  const up = ls.find((l) => l.dir[0] === 0 && l.dir[1] === -1);
  ok(up.tiles.length === 1 && up.stop.by === 'unit', 'another token blocks the line');
  const diag = ls.find((l) => l.dir[0] === 1 && l.dir[1] === -1);
  ok(diag.stop?.by === 'slope', 'a steep slope up blocks it');
  const down = Fo.lanes({ cols: 4, rows: 1, elev: { '0,0': 4 } }, { z: { x: 0, y: 0 } }, 'z', { kind: 'slide', n: 2 }).find((l) => l.dir[0] === 1 && l.dir[1] === 0);
  ok(down.tiles[0][2] === 4, 'a drop off a ledge is counted as a fall');
  ok(Fo.dirTo({ x: 0, y: 0 }, { x: 3, y: 1 }).join() === '1,0', 'off-angle pushes snap to the nearest of eight lines');
}

(async () => {
  const srv = await h.boot();
  const dm = await h.dm();
  const room = await h.room();
  const a = await h.player(room, 'Thorn', 'Fighter');
  const tv = await h.client();
  tv.emit('screen:hello');
  await until(() => a.last?.players.length === 1 && dm.last && tv.last);
  ok(['negotiation', 'montageTests', 'victories', 'forcedMove'].every((id) => dm.last.featureList.some((f) => f.id === id && f.on)), 'all four are modules, on by default');

  // Negotiation through the sockets.
  dm.emit('dm:mode', { mode: 'social' });
  ok((await call(dm, 'dm:nego:start', {})).ok, 'the DM starts a negotiation with the NPC on the box');
  await call(dm, 'dm:nego:item', { list: 'pitfalls', text: 'Taxes' });
  await call(dm, 'dm:nego:item', { list: 'motivations', text: 'Peace' });
  ok(await until(() => a.last.negotiation?.npc?.interest === 2 && a.last.negotiation.npc.hidden.pitfalls === 1), 'the phone sees the meters and a hidden count');
  ok(!JSON.stringify(a.last.negotiation).includes('Taxes') && !JSON.stringify(tv.last.negotiation || {}).includes('Taxes'), 'hidden items stay off the phone and the TV');
  const mot = await until(() => dm.last.negotiation.npcs[dm.last.negotiation.live].motivations[0]);
  await call(dm, 'dm:nego:argue', { kind: 'motivation', id: mot.id });
  ok(await until(() => a.last.negotiation.npc.interest === 3 && a.last.negotiation.npc.motivations[0]?.text === 'Peace'), 'an appeal reveals it and raises Interest on the phone');
  ok(dm.last.social.npc.emotion === 'neutral', 'the NPC wears the mood for Interest 3');
  await call(dm, 'dm:nego:meter', { which: 'interest', value: 5 });
  ok(await until(() => dm.last.social.npc.emotion === 'happy'), 'mood follows Interest on the VN box');
  ok((await call(a, 'dm:nego:meter', { which: 'interest', value: 0 })).error, 'a phone cannot move the meters');
  await call(dm, 'dm:nego:end', {});
  ok(await until(() => dm.last.victories.count === 1 && a.last.negotiation.live === null), 'a deal banks a victory and the meters leave the phone');
  // Review Dec 4: talking to the same NPC again, still at Yes, does not bank the deal again.
  await call(dm, 'dm:nego:start', {});
  await call(dm, 'dm:nego:end', {});
  await until(() => dm.last.log.filter((l) => /The talk with/.test(l.text)).length === 2);
  ok(dm.last.victories.count === 1, 'the same deal banks once');
  dm.emit('dm:mode', { mode: 'exploration' });

  // Montage test with a phone try.
  await call(dm, 'dm:mtest:start', { title: 'Storm road', goal: 1, limit: 1, rounds: 1, from: 'road' });
  ok(await until(() => a.last.montageTest?.on && a.last.montageTest.source?.kind === 'road'), 'the phone sees the montage test from the road');
  ok((await call(a, 'player:mtest:try', { text: 'I lead us by the stars' })).ok, 'the phone sends its try');
  const att = await until(() => dm.last.montageTest.attempts[0]);
  await call(dm, 'dm:mtest:judge', { id: att.id, mark: 'fail' });
  ok(await until(() => dm.last.montageTest.result === 'failure' && dm.last.montageTest.spent === 1), 'a failure on the road costs a clock segment');
  ok(dm.last.log.some((l) => /lost time: Storm road/.test(l.text)), 'the log says the clock moved for the lost time');
  await call(dm, 'dm:mtest:close', {});
  ok(await until(() => a.last.montageTest.on === false), 'closing clears it from phones');

  // Respite: a long rest at camp cashes in.
  await call(dm, 'dm:victory:add', { n: 2 });
  ok(await until(() => a.last.victories?.count === 3), 'phones see the banked victories');
  dm.emit('dm:camp:open', { open: true });
  await until(() => dm.last.camp.open);
  dm.emit('dm:camp:apply', { apply: 'long' });
  await until(() => dm.last.camp.apply === 'long');
  dm.emit('dm:camp:open', { open: false });
  ok(await until(() => dm.last.victories.count === 0 && dm.last.players[0].xp === 3), 'ending camp with a long rest cashes in: 3 xp');
  // Review Dec 4: a won montage banks once, whatever is tapped after.
  await call(dm, 'dm:mtest:start', { title: 'Ford the river', goal: 1, limit: 1, rounds: 1 });
  await call(dm, 'dm:mtest:judge', { charId: a.me.id, mark: 'success' });
  ok(await until(() => dm.last.montageTest.result === 'success' && dm.last.victories.count === 1), 'a won montage banks a victory');
  await call(dm, 'dm:mtest:call', { result: 'success' });
  await call(dm, 'dm:mtest:judge', { charId: a.me.id, mark: 'success' });
  await call(dm, 'dm:mtest:call', {}); // reopen
  await call(dm, 'dm:mtest:call', { result: 'success' });
  ok(dm.last.victories.count === 1 && dm.last.log.filter((l) => /Victory banked: Ford the river/.test(l.text)).length === 1, 'more taps, a second call or a reopen bank nothing more');
  await call(dm, 'dm:mtest:close', {});

  // Forced movement on a battle map.
  dm.emit('dm:enemy:add', { name: 'Goblin', hp: 7, ac: 13 });
  await until(() => dm.last.combat.enemies.length === 1);
  const gob = dm.last.combat.enemies[0].id;
  dm.emit('dm:map', { cols: 10, rows: 8 });
  await until(() => dm.last.map);
  dm.emit('dm:map:generate', { seed: 1 });
  dm.emit('dm:map', { cols: 10, rows: 8 }); // plain map again (no props)
  await until(() => dm.last.map);
  dm.emit('dm:token', { id: a.me.id, x: 1, y: 1 });
  dm.emit('dm:token', { id: gob, x: 2, y: 1 });
  dm.emit('dm:mode', { mode: 'combat' });
  await until(() => dm.last.tokens?.[gob]?.x === 2);
  const lanes = await call(dm, 'dm:force:lanes', { id: gob, kind: 'push', n: 2, src: a.me.id });
  ok(lanes.ok && lanes.lanes[0].tiles.length >= 1, 'the DM gets the push lane');
  const end = lanes.lanes[0].tiles[lanes.lanes[0].tiles.length - 1];
  ok((await call(dm, 'dm:force:apply', { id: gob, kind: 'push', n: 2, src: a.me.id, x: 9, y: 7 })).error, 'a square off the line is refused');
  ok((await call(dm, 'dm:force:apply', { id: gob, kind: 'push', n: 2, src: a.me.id, x: end[0], y: end[1] })).ok, 'the DM pushes along the line');
  ok(await until(() => a.last.tokens[gob]?.x === end[0] && !a.last.combat.forced), 'the phone sees the token moved, not the undo record');
  ok(!dm.last.combat.moved?.[gob], 'forced movement uses none of its own movement');
  await call(dm, 'dm:force:undo', {});
  ok(await until(() => dm.last.tokens[gob].x === 2), 'Put back returns it');
  ok((await call(dm, 'dm:trigger', { by: gob, target: a.me.id, attack: 0 })).ok, 'a triggered action strikes out of turn');
  ok(await until(() => dm.last.log.some((l) => /triggered action/.test(l.text))), 'the log shows the triggered action');

  // Review Dec 4: Put back only when the token still stands where it was pushed, onto a free square.
  const push = async () => { const ls2 = await call(dm, 'dm:force:lanes', { id: gob, kind: 'push', n: 2, src: a.me.id }); const e2 = ls2.lanes[0].tiles.at(-1); await call(dm, 'dm:force:apply', { id: gob, kind: 'push', n: 2, src: a.me.id, x: e2[0], y: e2[1] }); return e2; };
  await push();
  dm.emit('dm:token:move', { id: gob, x: 6, y: 6 });
  await until(() => dm.last.tokens[gob].x === 6);
  ok(await until(() => dm.last.combat.forced === null || dm.last.combat.forced === undefined), 'a normal move ends the Put back offer');
  ok((await call(dm, 'dm:force:undo', {})).error && dm.last.tokens[gob].x === 6, 'so Put back cannot undo the later move');
  dm.emit('dm:token', { id: gob, x: 2, y: 1 });
  await until(() => dm.last.tokens[gob].x === 2);
  await push();
  dm.emit('dm:token', { id: a.me.id, x: 2, y: 1 }); // someone steps onto its old square
  await until(() => dm.last.tokens[a.me.id].x === 2);
  ok((await call(dm, 'dm:force:undo', {})).error && dm.last.tokens[gob].x !== 2, 'Put back never stacks it on another token');
  dm.emit('dm:token', { id: a.me.id, x: 1, y: 1 });
  dm.emit('dm:token', { id: gob, x: 6, y: 6 });
  await until(() => dm.last.tokens[a.me.id].x === 1 && dm.last.tokens[gob].x === 6);

  // Review Dec 4: the push log never names a creature the party cannot see.
  dm.emit('dm:enemy:add', { name: 'Shadow Assassin', hp: 9, ac: 14 });
  const sa = (await until(() => dm.last.combat.enemies.find((e) => e.name === 'Shadow Assassin'))).id;
  dm.emit('dm:token', { id: sa, x: 3, y: 1 });
  dm.emit('dm:fog', { on: true });
  await until(() => dm.last.tokens[sa]?.x === 3 && dm.last.map.fog);
  const sl = (await call(dm, 'dm:force:lanes', { id: a.me.id, kind: 'slide', n: 2 })).lanes.find((l) => l.dir[0] === 1 && l.dir[1] === 0);
  ok(sl.stop?.by === 'unit' && sl.tiles.length === 1, 'the slide is stopped by the hidden assassin');
  await call(dm, 'dm:force:apply', { id: a.me.id, kind: 'slide', n: 2, x: sl.tiles[0][0], y: sl.tiles[0][1] });
  ok(await until(() => tv.last.log.some((l) => /Thorn is slid 1 square of 2 and hits something/.test(l.text))), 'the table hears it hit "something"');
  const sl2 = (await call(dm, 'dm:force:lanes', { id: sa, kind: 'slide', n: 1 })).lanes.find((l) => l.dir[0] === 1 && l.dir[1] === 0);
  await call(dm, 'dm:force:apply', { id: sa, kind: 'slide', n: 1, x: sl2.tiles[0][0], y: sl2.tiles[0][1] });
  ok(await until(() => dm.last.log.some((l) => /Shadow Assassin is slid/.test(l.text))), 'the DM hears the hidden one moved');
  ok(![tv, a].some((c) => JSON.stringify(c.last.log).includes('Shadow Assassin')), 'the TV and phones never hear its name');
  dm.emit('dm:fog', { on: false });

  // Review Dec 4: ending the fight clears Put back and the triggered actions.
  dm.emit('dm:combat:end');
  ok(await until(() => !dm.last.combat.active && !dm.last.combat.forced && !Object.keys(dm.last.combat.triggered || {}).length), 'combat end clears Put back and triggered actions');

  // Module switches.
  await call(dm, 'dm:features:set', { id: 'forcedMove', on: false });
  ok(/turned off/.test((await call(dm, 'dm:force:lanes', { id: gob, kind: 'slide', n: 1 }))?.error || ''), 'forced movement off refuses its events');
  await call(dm, 'dm:features:set', { id: 'victories', on: false });
  ok(await until(() => a.last.victories === null), 'victories off hides the bank from phones');
  // Review Dec 4: with the module off, nothing banks.
  await call(dm, 'dm:mtest:start', { title: 'Climb the cliff', goal: 1, limit: 1, rounds: 1 });
  await call(dm, 'dm:mtest:judge', { charId: a.me.id, mark: 'success' });
  ok(await until(() => dm.last.montageTest.result === 'success') && !dm.last.log.some((l) => /Victory banked: Climb the cliff/.test(l.text)), 'victories off: a won montage banks nothing');
  await h.done(srv);
})().catch((e) => { console.error(e); process.exit(1); });
