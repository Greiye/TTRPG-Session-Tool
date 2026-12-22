// Campaign data exchange with Arthuria: bundle export/import and the session transcript.
import { $ } from '../client.js';
import { dmKey } from './auth.js';

const qs = dmKey() ? `?key=${encodeURIComponent(dmKey())}` : '';
$('#backupBtn').href = `/api/backup${qs}`;
$('#exportBtn').href = `/api/export${qs}`;
$('#loreExportBtn').href = `/api/lore/export${qs}`;
$('#lorePlayersBtn').href = `/api/lore/export${qs ? `${qs}&` : '?'}notes=0`;
$('#transcriptBtn').href = `/api/transcript.md${qs}`;
$('#scriptBtn').href = `/api/script.md${qs}`;
$('#recapBtn').href = `/api/recap.md${qs}`;
$('#importIn').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const status = (t) => { $('#dataStatus').textContent = t; };
  try {
    status('Importing…');
    const res = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dm-key': dmKey() }, body: await file.text() });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || res.status);
    status(`Imported ${out.characters} characters, ${out.entities} entries${out.skipped.length ? `, skipped ${out.skipped.length}` : ''}.`);
    if (out.skipped.length) console.warn('Skipped on import:', out.skipped);
  } catch (err) {
    status(`Import failed: ${err.message}`);
  }
};
// Lore bundle v1 (src/loreadapter.js): the shared lore file from Tales of Artheria, Iron Sparrow, MLLM-Texttale or the lore repo.
$('#loreImportIn').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const status = (t) => { $('#dataStatus').textContent = t; };
  try {
    status('Importing lore…');
    const res = await fetch('/api/lore/import', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dm-key': dmKey() }, body: await file.text() });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || res.status);
    status(loreImportLine(out));
    if (out.skipped.length) console.warn('Skipped on lore import:', out.skipped);
  } catch (err) {
    status(`Lore import failed: ${err.message}`);
  }
};
// "Imported 12 lore records, skipped 1. No place here for: aliases (3), pronouns (1)."
export function loreImportLine(out) {
  const dropped = Object.entries(out.dropped || {}).map(([k, n]) => `${k} (${n})`).join(', ');
  return `Imported ${out.entities} lore record${out.entities === 1 ? '' : 's'}${out.skipped.length ? `, skipped ${out.skipped.length}` : ''}.${dropped ? ` No place here for: ${dropped}.` : ''}`;
}
