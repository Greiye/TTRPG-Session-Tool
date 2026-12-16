// GET /health (src/health.js): 200 when the server can save, 503 when a folder is not writable or a save
// keeps failing, and no secrets in the reply. Unit part on the module, then the real server over HTTP.
const fs = require('fs');
const path = require('path');
const { harness } = require('./helpers');

const h = harness('health');

(async () => {
  // Unit: drive the module in this process on the harness's temp folders.
  process.env.DATA_DIR = path.join(h.TMP, 'unit-data');
  process.env.UPLOAD_DIR = path.join(h.TMP, 'unit-uploads');
  const store = require('../src/store');
  const { health } = require('../src/health');
  let r = health();
  h.ok(r.status === 'ok', 'healthy when both folders are writable and no save is failing');
  h.ok(r.version === require('../package.json').version, 'reports the package version');
  h.ok(Number.isInteger(r.uptime) && r.uptime >= 0, 'reports uptime in whole seconds');

  // A save that fails turns health to fail, and back to ok once it lands.
  const file = path.join(process.env.DATA_DIR, 'h.json');
  const warn = console.warn;
  console.warn = () => {};
  const writeFileSync = fs.writeFileSync;
  fs.writeFileSync = () => { const e = new Error('disk full'); e.code = 'ENOSPC'; throw e; };
  const saver = store.saver(file, () => ({ a: 1 }));
  h.ok(saver.flush() === false, 'a save fails while the disk is full');
  r = health();
  h.ok(r.status === 'fail' && /h\.json/.test(r.checks.saves), 'health names the file whose save is failing');
  fs.writeFileSync = writeFileSync;
  h.ok(saver.flush() === true, 'the save lands once the disk clears');
  h.ok(health().status === 'ok', 'health is ok again after the save lands');
  console.warn = warn;

  // A read-only data folder fails the check (root ignores modes, so only check where it applies).
  if (process.getuid?.() !== 0 && process.platform !== 'win32') {
    fs.chmodSync(process.env.DATA_DIR, 0o500);
    r = health();
    h.ok(r.status === 'fail' && r.checks.data === 'not writable', 'a read-only data folder fails the check');
    fs.chmodSync(process.env.DATA_DIR, 0o700);
  }

  // Docker on a bridge network gets a startup hint about PUBLIC_HOST; host networking and bare metal don't.
  const { containerHint } = require('../src/net');
  const bridge = [{ name: 'eth0', address: '172.17.0.2', virtual: false }];
  h.ok(/PUBLIC_HOST/.test(containerHint({ inContainer: true, addrs: bridge }) || ''), 'a container on a bridge network is told to set PUBLIC_HOST');
  h.ok(containerHint({ inContainer: true, publicHost: '192.168.1.20', addrs: bridge }) === null, 'no hint once PUBLIC_HOST is set');
  h.ok(containerHint({ inContainer: true, addrs: [{ name: 'wlan0', address: '192.168.1.20', virtual: false }, { name: 'docker0', address: '172.17.0.1', virtual: true }] }) === null, 'no hint with --network host');
  h.ok(containerHint({ inContainer: false, addrs: bridge }) === null, 'no hint outside a container');

  // Over HTTP on the real server.
  const srv = await h.boot();
  const res = await fetch(`${h.URL}/health`);
  const body = await res.json();
  h.ok(res.status === 200 && body.status === 'ok', 'GET /health answers 200 ok on a fresh server');
  h.ok(res.headers.get('cache-control') === 'no-store', 'the reply is never cached');
  h.ok(body.checks && body.checks.data === 'ok' && body.checks.uploads === 'ok', 'lists each check');
  const text = JSON.stringify(body);
  h.ok(!/dmkey|codmkey|[\\/]tmp|tavern-health/.test(text), 'no keys or file paths in the reply');
  h.ok((await fetch(`${h.URL}/health`, { method: 'HEAD' })).status === 200, 'HEAD /health works for monitors');
  await h.done(srv);
})().catch((e) => { console.error(e); process.exit(1); });
