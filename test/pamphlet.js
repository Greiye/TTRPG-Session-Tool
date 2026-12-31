// Village pamphlet (Dec 26): the Sornes town data is well-formed, every landmark's primitive
// has a builder, the page + bundle exist, and /pamphlet is a served page. The 3D itself is
// checked by eye (screenshot), not here.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const town = JSON.parse(fs.readFileSync(path.join(root, 'public/towns/sornes.json'), 'utf8'));

assert.strictEqual(town.id, 'sornes');
assert.ok(town.name && town.tagline, 'town has a name and tagline');
for (const v of [town.overview.camera, town.overview.target]) {
  assert.ok(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), 'overview viewpoint is [x,y,z]');
}
assert.ok(town.landmarks.length >= 5 && town.landmarks.length <= 7, `5-7 landmarks, got ${town.landmarks.length}`);
assert.strictEqual(new Set(town.landmarks.map((l) => l.id)).size, town.landmarks.length, 'landmark ids are unique');

const src = fs.readFileSync(path.join(root, 'lib/pamphlet/src/main.js'), 'utf8');
for (const lm of town.landmarks) {
  assert.ok(lm.name && lm.blurb.length > 20, `${lm.id} has a name and a blurb`);
  for (const v of [lm.position, lm.viewpoint.camera, lm.viewpoint.target]) {
    assert.ok(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), `${lm.id} positions are [x,y,z]`);
  }
  // Building reference: a primitive today, an Architect export later — never neither.
  assert.ok(lm.building.primitive || lm.building.architect, `${lm.id} names a building`);
  if (lm.building.primitive) assert.ok(src.includes(`'${lm.building.primitive}'`) || src.includes(`${lm.building.primitive}:`), `${lm.id} primitive ${lm.building.primitive} has a builder`);
}

const html = fs.readFileSync(path.join(root, 'public/pamphlet.html'), 'utf8');
assert.ok(html.includes('/pamphlet.js') && html.includes('/pamphlet.css'), 'page loads its bundle and styles');
const bundle = fs.readFileSync(path.join(root, 'public/pamphlet.js'), 'utf8');
assert.ok(bundle.length > 100000, 'committed bundle exists (run npm run build:pamphlet)');
assert.ok(bundle.includes('towns/'), 'bundle fetches town data');

const routes = fs.readFileSync(path.join(root, 'src/routes.js'), 'utf8');
assert.ok(/'pamphlet'/.test(routes), '/pamphlet is a served page');

console.log(`pamphlet: ${town.landmarks.length} landmarks ok (${town.landmarks.map((l) => l.id).join(', ')})`);
