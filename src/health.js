// Health check for Linux hosts (systemd, Docker HEALTHCHECK, CI smoke test): GET /health.
// 200 {status:"ok"} when the server can save; 503 {status:"fail"} when the data or uploads folder is not
// writable or a save is failing (src/store.js retries those). No auth and no secrets: it says only
// what passed, so a monitor or `curl` can read it from anywhere on the LAN.
const fs = require('fs');
const { DATA_DIR, UPLOAD_DIR } = require('./config');
const { failingSaves } = require('./store');

const started = Date.now();

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}

function health() {
  const failing = failingSaves();
  const checks = {
    data: writable(DATA_DIR) ? 'ok' : 'not writable',
    uploads: writable(UPLOAD_DIR) ? 'ok' : 'not writable',
    saves: failing.length ? `failing: ${failing.join(', ')}` : 'ok',
  };
  const ok = Object.values(checks).every((v) => v === 'ok');
  return {
    status: ok ? 'ok' : 'fail',
    version: require('../package.json').version,
    uptime: Math.round((Date.now() - started) / 1000),
    checks,
  };
}

function route(app) {
  // HEAD works too (Express answers HEAD from GET), for monitors that only want the status code.
  app.get('/health', (_req, res) => {
    const h = health();
    res.status(h.status === 'ok' ? 200 : 503).set('Cache-Control', 'no-store').json(h);
  });
}

module.exports = { health, route };
