// Draw Steel-inspired mechanics on the TV and phones (Mike, Nov 30): negotiation meters, the montage test
// banner and the victories badge. One drawing for both screens; the phone adds its own try box
// (public/js/play/challenges.js) and the DM page has the controls (public/js/dm/challenges.js).
// The server sends only what a viewer may see (src/negotiation.js, src/montagetest.js, src/victories.js viewFor).
// Pips fill one by one with a short pop; the Motion setting (Reduce) stops it (public/challenges.css).
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pips = (n, max, cls) => `<span class="ch-pips ${cls}" role="img" aria-label="${n} of ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</span>`;
  const RESULT = { success: 'Success', partial: 'Partial success', failure: 'Failure' };

  // Negotiation: who, the two meters, what the NPC offers now, and the revealed motivations and pitfalls.
  function nego(s) {
    const n = s.negotiation;
    if (!n?.live || !n.npc || s.mode !== 'social') return '';
    const p = n.npc;
    const items = [...p.motivations.map((m) => `<span class="ch-chip mot ${m.used ? 'used' : ''}">✦ ${esc(m.text)}</span>`), ...p.pitfalls.map((m) => `<span class="ch-chip pit">⚠ ${esc(m.text)}</span>`)].join('');
    const hidden = p.hidden.motivations + p.hidden.pitfalls;
    const meters = p.shown ? `<div class="ch-meter"><b>Interest</b>${pips(p.interest, n.max || 5, 'int')}</div><div class="ch-meter"><b>Patience</b>${pips(p.patience, n.max || 5, 'pat')}</div><p class="ch-offer">${esc(p.offer)}</p>` : '';
    return `<section class="ch-nego" data-k="nego"><h4>🤝 ${esc(p.name)}</h4>${meters}${items ? `<div class="ch-chips">${items}</div>` : ''}${hidden ? `<small class="ch-hidden">${hidden} more unknown</small>` : ''}</section>`;
  }

  // Montage test: title, round, successes toward the goal and failures toward the limit, then the result.
  function montage(s, me) {
    const m = s.montageTest;
    if (!m?.on) return '';
    const names = Object.fromEntries((s.players || []).map((p) => [p.id, p.name]));
    const tries = m.attempts.filter((a) => a.round === m.round);
    const list = tries.map((a) => `<li class="${a.mark || ''}">${a.mark === 'success' ? '✓' : a.mark === 'fail' ? '✗' : '…'} <b>${esc(names[a.charId] || '')}</b> ${esc(a.text)}</li>`).join('');
    return `<section class="ch-mont ${m.result ? `done ${m.result}` : ''}" data-k="mont"><h4>🏔 ${esc(m.title)}${m.source?.name ? ` <small>${esc(m.source.name)}</small>` : ''}</h4>
      <div class="ch-meter"><b>Successes</b>${pips(m.successes, m.goal, 'suc')}</div>
      <div class="ch-meter"><b>Failures</b>${pips(m.failures, m.limit, 'fail')}</div>
      ${m.result ? `<p class="ch-stamp">${RESULT[m.result]}</p>` : `<small>Round ${m.round} of ${m.rounds}</small>${list ? `<ul class="ch-tries">${list}</ul>` : ''}`}
    </section>`;
  }

  function victories(s) {
    const v = s.victories;
    if (!v || !v.count) return '';
    return `<section class="ch-vic" data-k="vic" title="Victories banked">🏆 <b>${v.count}</b><small>victor${v.count === 1 ? 'y' : 'ies'}</small></section>`;
  }

  // Draw into `el`, keeping sections that did not change so their animations do not replay.
  function render(el, s, opts = {}) {
    if (!el) return;
    const parts = [nego(s), montage(s, opts.me), victories(s)].filter(Boolean);
    const t = document.createElement('template');
    t.innerHTML = parts.join('');
    const next = [...t.content.children];
    const have = Object.fromEntries([...el.children].map((c) => [c.dataset.k, c]));
    el.replaceChildren(...next.map((n) => {
      const old = have[n.dataset.k];
      if (old && old.outerHTML === n.outerHTML) return old;
      if (old) { // pips that just filled pop; the rest stay still
        const was = [...old.querySelectorAll('.ch-pips')].map((p) => p.querySelectorAll('i.on').length);
        n.querySelectorAll('.ch-pips').forEach((p, i) => p.querySelectorAll('i').forEach((pip, j) => { if (pip.classList.contains('on') && j >= (was[i] ?? 0)) pip.classList.add('new'); }));
        n.classList.add('ch-still');
      }
      return n;
    }));
    el.hidden = !parts.length;
  }

  // The TV: one fixed layer over the stage.
  function tv(s) {
    let el = document.getElementById('chHud');
    if (!el) { el = document.createElement('div'); el.id = 'chHud'; el.className = 'ch-hud tv'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    render(el, s);
    // Respite: a short card when the bank is cashed in.
    // The first state only records what was already cashed in, so a reload does not replay the card.
    const at = s.victories?.last?.at ?? null;
    if (tv.seen && at && at !== tv.cashedAt && Date.now() - at < 15000) toast(`Respite: +${s.victories.last.amount} experience`);
    if (s.victories) { tv.cashedAt = at; tv.seen = true; }
  }
  function toast(text) {
    const t = document.createElement('div');
    t.className = 'ch-toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 5000);
  }

  window.Challenges = { render, tv, toast, pips };
})();
