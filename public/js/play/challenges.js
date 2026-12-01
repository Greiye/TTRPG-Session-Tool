// Phone: negotiation meters, the montage test with a box to say what your character tries, and the victories
// badge (Mike, Nov 30). The drawing is shared with the TV (public/challenges.js); this file adds the try box.
import { socket, $, onState } from '../client.js';
import { me } from './identity.js';

const host = document.createElement('div');
host.className = 'ch-hud phone';
host.hidden = true;
$('#tabPlay')?.prepend(host);
const box = document.createElement('div');
box.className = 'card ch-trybox';
box.hidden = true;
box.innerHTML = '<form class="ch-try"><input maxlength="120" placeholder="What do you try? (I scout ahead…)" aria-label="What your character tries"><button class="btn primary">Try</button></form><small class="note ch-trymsg" role="status"></small>';
host.after(box);
const form = box.querySelector('form');
const input = box.querySelector('input');
const msg = box.querySelector('.ch-trymsg');
let drawnFor = '';

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  socket.emit('player:mtest:try', { text }, (r) => { msg.textContent = r?.error || 'Sent. The DM decides how it goes.'; if (!r?.error) navigator.vibrate?.(30); });
});

onState((s) => {
  if (s.viewer?.role !== 'player') { host.hidden = true; box.hidden = true; return; }
  window.Challenges?.render(host, s, { me: me.charId });
  const m = s.montageTest;
  const mine = m?.on && !m.result ? m.attempts.find((a) => a.charId === me.charId && a.round === m.round) : null;
  box.hidden = !(m?.on && !m.result) || !!mine?.mark;
  const k = `${m?.n}:${m?.round}`;
  if (k !== drawnFor) { drawnFor = k; input.value = mine?.text || ''; msg.textContent = ''; }
});
