// DM controls for the Draw Steel-inspired mechanics (Mike, Nov 30). Rules and the reasons behind them:
// src/negotiation.js, src/montagetest.js, src/victories.js. Forced movement lives on the 3D map (public/js/iso3d.js).
//   Negotiation     in the Social window, under Emotions and Dialogue. Every pip is one tap; the three argument
//                   buttons judge an argument (each uses one Patience). Click a motivation to appeal to it, a
//                   pitfall to have the party touch it; right-click either for reveal, hide and remove.
//   Montage tests   Miscellaneous › Challenges. Phones send what they try; the DM marks ✓ or ✗.
//   Victories       Miscellaneous › Challenges. Automatic victories can be undone from the list.
import { $, call, emit, mount, onState, state } from '../client.js';
import * as Ctx from '../ctxmenu.js';

const esc = (s) => Stage.esc(s);
const pips = (n, max, cls) => window.Challenges.pips(n, max, cls);

// ----- Negotiation (Social window) -----
const nego = document.createElement('div');
nego.className = 'card ch-card ch-nego-card';
nego.dataset.feature = 'negotiation';
nego.innerHTML = `<h3>🤝 Negotiation <span class="note" id="negWho"></span></h3>
  <div id="negBody"></div>
  <div class="ch-row"><input id="negText" class="grow" maxlength="80" placeholder="A motivation or pitfall" aria-label="Motivation or pitfall"><button class="btn small" id="negAddM">+ Motivation</button><button class="btn small" id="negAddP">+ Pitfall</button></div>`;
(document.querySelector('#convoLive .social-grid') || document.querySelector('#socialWin') || document.body).appendChild(nego);

const RES = [[1, '👍 Better', 'pos'], [0, '＝ No change', ''], [-1, '👎 Worse', 'neg']];
function drawNego(s) {
  const n = s.negotiation;
  if (!n?.npcs) return;
  const key = n.live;
  const p = key ? n.npcs[key] : null;
  const who = s.social?.npc?.name || 'the NPC';
  $('#negWho').textContent = p ? `with ${p.name}` : '';
  const items = (list, cls) => (p?.[list] || []).map((it) => `<button type="button" class="ch-item ${cls} ${it.revealed ? '' : 'hid'} ${it.used ? 'used' : ''}" data-item="${esc(it.id)}" data-list="${list}" title="${list === 'motivations' ? 'Click: the party appeals to it' : 'Click: the party touches it'} · right-click for more">${it.revealed ? '👁' : '🙈'} ${esc(it.text)}</button>`).join('');
  const html = !p
    ? `<div class="ch-row"><button class="btn primary" data-neg="start">Start negotiating with ${esc(who)}</button></div><p class="note">Interest and Patience show on the TV and phones. Motivations and pitfalls stay hidden until you reveal them.</p>`
    : `<div class="ch-row"><b>Interest</b>${pips(p.interest, n.max, 'int')}<button class="btn small" data-meter="interest" data-d="-1" aria-label="Interest down">−</button><button class="btn small" data-meter="interest" data-d="1" aria-label="Interest up">+</button><span class="note">${esc(n.offers[p.interest])}</span></div>
      <div class="ch-row"><b>Patience</b>${pips(p.patience, n.max, 'pat')}<button class="btn small" data-meter="patience" data-d="-1" aria-label="Patience down">−</button><button class="btn small" data-meter="patience" data-d="1" aria-label="Patience up">+</button></div>
      <div class="ch-row"><b>Argument</b>${RES.map(([r, l, t]) => `<button class="btn small ${t}" data-argue="${r}">${l}</button>`).join('')}<span class="note">uses 1 Patience</span></div>
      <div class="ch-row"><b>Motivations</b><span class="ch-items">${items('motivations', 'mot') || '<span class="note">none yet</span>'}</span></div>
      <div class="ch-row"><b>Pitfalls</b><span class="ch-items">${items('pitfalls', 'pit') || '<span class="note">none yet</span>'}</span></div>
      <div class="ch-row"><label class="note"><input type="checkbox" data-set="moodFollows" ${p.moodFollows !== false ? 'checked' : ''}> Mood follows Interest</label><label class="note"><input type="checkbox" data-set="shown" ${p.shown !== false ? 'checked' : ''}> Meters on TV and phones</label><button class="btn small danger" data-neg="end">End talk · ${esc(n.offers[p.interest])}</button></div>
      ${p.history.length ? `<ol class="ch-hist">${p.history.slice(0, 4).map((h) => `<li>${esc(h.text)}</li>`).join('')}</ol>` : ''}`;
  const body = $('#negBody');
  if (body.dataset.html !== html) { body.dataset.html = html; body.innerHTML = html; }
}
nego.addEventListener('click', (e) => {
  const b = e.target.closest('button, input');
  if (!b) return;
  if (b.dataset.neg === 'start') call('dm:nego:start').then((r) => r?.error && ($('#negWho').textContent = r.error));
  if (b.dataset.neg === 'end') emit('dm:nego:end');
  if (b.dataset.meter) emit('dm:nego:meter', { which: b.dataset.meter, delta: Number(b.dataset.d) });
  if (b.dataset.argue !== undefined) emit('dm:nego:argue', { kind: 'plain', result: Number(b.dataset.argue) });
  if (b.dataset.item) emit('dm:nego:argue', { kind: b.dataset.list === 'motivations' ? 'motivation' : 'pitfall', id: b.dataset.item });
  if (b.dataset.set) emit('dm:nego:set', { [b.dataset.set]: b.checked });
  if (b.id === 'negAddM' || b.id === 'negAddP') {
    const text = $('#negText').value.trim();
    if (!text) return;
    call('dm:nego:item', { list: b.id === 'negAddM' ? 'motivations' : 'pitfalls', text }).then((r) => { if (!r?.error) $('#negText').value = ''; });
  }
});
nego.addEventListener('contextmenu', (e) => {
  const b = e.target.closest('[data-item]');
  if (!b || e.shiftKey) return;
  e.preventDefault();
  const id = b.dataset.item; const mot = b.dataset.list === 'motivations';
  const spec = () => {
    const n = state()?.negotiation; const p = n?.live && n.npcs[n.live];
    const it = p?.[b.dataset.list].find((x) => x.id === id);
    if (!it) return null;
    return {
      title: it.text, sub: mot ? 'Motivation' : 'Pitfall',
      sections: [
        { items: [{ label: mot ? '✦ The party appeals to it' : '⚠ The party touches it', run: () => emit('dm:nego:argue', { kind: mot ? 'motivation' : 'pitfall', id }) }] },
        { h: 'On the TV and phones', items: [it.revealed ? { label: '🙈 Hide again', run: () => emit('dm:nego:reveal', { id, on: false }) } : { label: '👁 Reveal', run: () => emit('dm:nego:reveal', { id, on: true }) }] },
        { items: [{ label: '✕ Remove', danger: true, arm: '✕ Click again to remove', run: () => emit('dm:nego:item:remove', { id }) }] },
      ],
      rebuild: spec,
    };
  };
  const sp = spec();
  if (sp) Ctx.openMenu({ ...sp, x: e.clientX, y: e.clientY });
});

// ----- Montage tests and Victories (Miscellaneous › Challenges) -----
const mont = mount(`<div class="card ch-card" data-tab="misc" data-sub="challenges" data-feature="montageTests" id="montCard">
  <h3>🏔 Montage test <span class="note" id="montStatus"></span></h3>
  <div id="montSetup">
    <p class="note">A group challenge: the party needs successes before it runs out of failures or rounds. Phones say what they try; you mark ✓ or ✗.</p>
    <div class="ch-row"><input id="montTitle" class="grow" maxlength="80" placeholder="Cross the storm pass" aria-label="Montage test title"></div>
    <div class="ch-row"><label class="note">Successes <input id="montGoal" type="number" min="1" max="12" value="5"></label><label class="note">Failures <input id="montLimit" type="number" min="1" max="12" value="3"></label><label class="note">Rounds <input id="montRounds" type="number" min="1" max="6" value="2"></label>
      <label class="note">Where <select id="montFrom"><option value="">Anywhere</option><option value="road">This road</option><option value="town">This town</option></select></label>
      <button class="btn primary" id="montStart">Start</button></div>
  </div>
  <div id="montLive" hidden></div>
</div>`);
const vic = mount(`<div class="card ch-card" data-tab="misc" data-sub="challenges" data-feature="victories" id="vicCard">
  <h3>🏆 Victories <span class="note" id="vicCount"></span></h3>
  <div class="ch-row"><button class="btn small" data-vic="-1" aria-label="One victory less">−1</button><button class="btn small primary" data-vic="1" aria-label="One more victory">+1 victory</button><button class="btn small" id="vicCash">Cash in now</button></div>
  <div class="ch-row"><label class="note">Respite (long rest at camp) <select id="vicRespite"><option value="auto">Cash in</option><option value="ask">Ask me</option><option value="off">Off</option></select></label></div>
  <div class="ch-row"><span class="note">Bank one by itself for</span><label class="note"><input type="checkbox" data-auto="combat"> a won fight</label><label class="note"><input type="checkbox" data-auto="negotiation"> a deal</label><label class="note"><input type="checkbox" data-auto="montage"> a montage success</label></div>
  <ul class="list" id="vicLog"></ul>
</div>`);

const RESULT = { success: 'Success', partial: 'Partial', failure: 'Failure' };
function drawMont(s) {
  const m = s.montageTest;
  if (!m || s.viewer?.role !== 'dm') return;
  $('#montSetup').hidden = !!m.on;
  $('#montLive').hidden = !m.on;
  $('#montStatus').textContent = m.on ? `round ${m.round} of ${m.rounds}${m.result ? ` · ${RESULT[m.result]}` : ''}` : '';
  if (!m.on) return;
  const names = Object.fromEntries(s.players.map((p) => [p.id, p.name]));
  const rows = s.players.map((p) => {
    const a = m.attempts.find((x) => x.charId === p.id && x.round === m.round);
    const mk = (v, l) => `<button class="btn small ${a?.mark === v ? 'on' : ''}" data-mark="${v}" data-char="${esc(p.id)}" ${a ? `data-att="${esc(a.id)}"` : ''}>${l}</button>`;
    return `<div class="ch-att"><b>${esc(p.name)}</b><span class="grow note">${a ? esc(a.text) : 'no try yet'}</span>${mk('success', '✓')}${mk('fail', '✗')}</div>`;
  }).join('') || '<p class="note">No one is seated.</p>';
  const earlier = m.attempts.filter((a) => a.round < m.round && a.mark).map((a) => `${a.mark === 'success' ? '✓' : '✗'} ${esc(names[a.charId] || '')}`).join(' · ');
  const html = `<b>${esc(m.title)}</b>${m.source?.name ? ` <span class="note">${esc(m.source.name)}</span>` : ''}
    <div class="ch-row"><b>Successes</b>${pips(m.successes, m.goal, 'suc')}<b>Failures</b>${pips(m.failures, m.limit, 'fail')}</div>
    ${rows}${earlier ? `<p class="note">Earlier: ${earlier}</p>` : ''}
    <div class="ch-row"><button class="btn small" id="montNext" ${m.result || m.round >= m.rounds ? 'disabled' : ''}>Next round</button><span class="note">Call it</span>${Object.entries(RESULT).map(([k, l]) => `<button class="btn small ${m.result === k ? 'on' : ''}" data-call="${k}">${l}</button>`).join('')}${m.result ? '<button class="btn small" data-call="">Reopen</button>' : ''}</div>
    <div class="ch-row">${['road', 'town'].includes(m.source?.kind) ? `<label class="note"><input type="checkbox" id="montLost" ${m.lostTime ? 'checked' : ''} ${m.spent ? 'disabled' : ''}> A failure loses one clock segment${m.spent ? ' (spent; Undo gives it back)' : ''}</label>` : ''}<button class="btn small danger" id="montClose">Close</button></div>`;
  const live = $('#montLive');
  if (live.dataset.html !== html) { live.dataset.html = html; live.innerHTML = html; }
}
mont.addEventListener('click', (e) => {
  const b = e.target.closest('button, input');
  if (!b) return;
  if (b.id === 'montStart') emit('dm:mtest:start', { title: $('#montTitle').value, goal: $('#montGoal').value, limit: $('#montLimit').value, rounds: $('#montRounds').value, from: $('#montFrom').value || null });
  if (b.dataset.mark) {
    const s = state(); const m = s?.montageTest;
    const a = m?.attempts.find((x) => x.id === b.dataset.att);
    emit('dm:mtest:judge', { id: b.dataset.att, charId: b.dataset.char, mark: a?.mark === b.dataset.mark ? null : b.dataset.mark }); // tap again to clear
  }
  if (b.id === 'montNext') emit('dm:mtest:round');
  if (b.dataset.call !== undefined) emit('dm:mtest:call', { result: b.dataset.call || null });
  if (b.id === 'montLost') emit('dm:mtest:lostTime', { on: b.checked });
  if (b.id === 'montClose') emit('dm:mtest:close');
});

function drawVic(s) {
  const v = s.victories;
  if (!v?.auto) return; // the DM view only (a page not yet signed in gets the phone view)
  $('#vicCount').textContent = `${v.count} banked${v.pending ? ' · respite: ready to cash in' : ''}`;
  $('#vicCash').classList.toggle('primary', !!v.pending);
  const sel = $('#vicRespite');
  if (document.activeElement !== sel) sel.value = v.respite;
  vic.querySelectorAll('[data-auto]').forEach((c) => { c.checked = v.auto[c.dataset.auto] !== false; });
  const html = [...v.log.slice(0, 6).map((e) => `<li class="item"><span>${e.d > 0 ? '+' : ''}${e.d} ${esc(e.why || '')}${e.auto ? ' <small class="note">automatic</small>' : ''}${e.undone ? ' <small class="note">undone</small>' : ''}</span>${!e.undone && !e.cashed ? `<button class="btn small" data-undo="${e.id}">Undo</button>` : ''}</li>`),
    ...v.cashed.slice(0, 2).map((c) => `<li class="item"><span>Respite: ${c.amount} experience to ${esc(c.names.join(', '))}</span></li>`)].join('') || '<li class="note">No victories yet.</li>';
  const log = $('#vicLog');
  if (log.dataset.html !== html) { log.dataset.html = html; log.innerHTML = html; }
}
vic.addEventListener('click', (e) => {
  const b = e.target.closest('button, input');
  if (!b) return;
  if (b.dataset.vic) emit('dm:victory:add', { n: Number(b.dataset.vic) });
  if (b.dataset.undo) emit('dm:victory:undo', { id: Number(b.dataset.undo) });
  if (b.id === 'vicCash') emit('dm:victory:cash');
  if (b.dataset.auto) emit('dm:victory:auto', { kind: b.dataset.auto, on: b.checked });
});
$('#vicRespite').onchange = (e) => emit('dm:victory:respite', { respite: e.target.value });

onState((s) => { drawNego(s); drawMont(s); drawVic(s); });
