// Village pamphlet (Mike, Dec 26): a 3D town overview players open as a link, in the Sornes Village
// 3D Primitives format — tap a landmark, the camera flies there, a short blurb says what it is.
// Town data lives in public/towns/<id>.json. Each landmark's `building` is a primitive
// today; when Artheria : Architect houses are ready, set building.architect to the export and
// teach buildLandmark() to load it — the pamphlet screen itself does not change.
// Built to public/pamphlet.js by tools/build-pamphlet.mjs (Three.js bundled, no CDN,
// so it works on the game-night LAN like the rest of the tool).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (s) => document.querySelector(s);
const mat = (color) => new THREE.MeshLambertMaterial({ color });
const box = (w, h, d, color, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
};
// Gable roof: a triangular prism. Ridge runs along z.
function roof(w, h, d, color, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
const cone = (r, h, color, x = 0, y = 0, z = 0, seg = 10) => {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color));
  m.position.set(x, y, z); m.castShadow = true; return m;
};
const cyl = (r, h, color, x = 0, y = 0, z = 0, seg = 12) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
};
function house({ w = 4, h = 2.6, d = 3.4, wall = 0xf2e3c4, roofColor = 0x9a4a32, roofH = 1.6 } = {}) {
  const g = new THREE.Group();
  g.add(box(w, h, d, wall, 0, h / 2, 0));
  g.add(roof(w + 0.7, roofH, d + 0.7, roofColor, 0, h, 0));
  g.add(box(0.8, 1.5, 0.12, 0x6b4423, 0, 0.75, d / 2 + 0.02));
  for (const sx of [-1, 1]) g.add(box(0.7, 0.7, 0.1, 0xffd98a, sx * w * 0.3, h * 0.58, d / 2 + 0.02));
  return g;
}
function tree(x, z, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.16 * s, 1.1 * s, 0x6b4423, 0, 0.55 * s, 0));
  const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05 * s, 0), mat(0x4e7d3a));
  blob.position.y = 1.9 * s; blob.castShadow = true; g.add(blob);
  g.position.set(x, 0, z); return g;
}

// One builder per primitive name in the town data. Architect exports replace these later.
const BUILDERS = {
  'main-house': () => {
    const g = house({ w: 5.4, h: 3.4, d: 4.2, wall: 0xf6ead0, roofColor: 0x8c3f2c, roofH: 2.1 });
    g.add(box(0.7, 1.8, 0.7, 0xb8a88f, 1.7, 4.6, 0));
    g.add(box(2.2, 0.18, 1.4, 0x7a5a38, 0, 0.09, 2.8)); // porch step
    return g;
  },
  'garden-shop': () => {
    const g = house({ w: 4.2, h: 2.7, d: 3.4, wall: 0xe9f0d8, roofColor: 0x5d7d43, roofH: 1.5 });
    const awning = box(4.4, 0.12, 1.7, 0xc96f4a, 0, 2.25, 2.5); awning.rotation.x = 0.32; g.add(awning);
    for (let i = 0; i < 3; i++) { // flower beds
      g.add(box(1.5, 0.35, 0.8, 0x6b4a2f, -1.8 + i * 1.8, 0.18, 3.6));
      for (let j = 0; j < 4; j++) g.add(cone(0.16, 0.4, [0xe26d8a, 0xf2c14e, 0xd94f4f, 0xb48ad6][(i + j) % 4], -2.35 + i * 1.8 + j * 0.38, 0.55, 3.6, 6));
    }
    for (let i = 0; i < 3; i++) g.add(cyl(0.32, 0.5, 0xb0603c, 2.6, 0.25, 1.6 - i * 0.85)); // pots
    return g;
  },
  'thatched-hut': () => {
    const g = new THREE.Group();
    g.add(cyl(1.9, 1.9, 0xe8dcc0, 0, 0.95, 0, 14));
    g.add(cone(2.7, 2.0, 0xc9a45c, 0, 2.9, 0, 14));
    g.add(box(0.75, 1.35, 0.12, 0x6b4423, 0, 0.68, 1.88));
    g.add(box(0.6, 0.6, 0.1, 0xffd98a, 1.25, 1.15, 1.42));
    return g;
  },
  'chimney-house': () => {
    const g = house({ w: 4.4, h: 3.0, d: 3.6, wall: 0xf0dcc8, roofColor: 0x74563e, roofH: 1.7 });
    g.add(box(1.0, 3.4, 1.0, 0xa85846, 1.5, 4.4, 0)); // the chimney: tall, brick, unmissable
    g.add(box(1.3, 0.3, 1.3, 0x8c4636, 1.5, 6.2, 0));
    for (let i = 0; i < 3; i++) { // smoke puffs
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + i * 0.16, 0),
        new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 - i * 0.18 }));
      puff.position.set(1.5 + i * 0.45, 6.7 + i * 0.65, 0); g.add(puff);
    }
    return g;
  },
  watchtower: () => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = box(0.32, 7.2, 0.32, 0x7a5a38, sx * 1.15, 3.6, sz * 1.15);
      leg.rotation.z = -sx * 0.07; leg.rotation.x = sz * 0.07; g.add(leg);
    }
    g.add(box(3.2, 0.3, 3.2, 0x8a6a42, 0, 7.2, 0)); // platform
    g.add(box(2.5, 1.15, 2.5, 0xf2e3c4, 0, 7.95, 0)); // cabin
    g.add(cone(2.3, 1.7, 0x8c3f2c, 0, 9.35, 0, 4));
    g.children[g.children.length - 1].rotation.y = Math.PI / 4;
    g.add(box(0.09, 1.7, 0.09, 0x6b4423, 0, 10.6, 0));
    g.add(box(0.95, 0.55, 0.05, 0xc94f4f, 0.52, 11.1, 0)); // banner
    return g;
  },
  'pond-bridges': () => {
    const g = new THREE.Group();
    const pond = cyl(4.6, 0.18, 0x5d9ec4, 0, 0.09, 0, 28); pond.scale.z = 0.72; g.add(pond);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.22, 8, 36), mat(0xcbb98a));
    rim.rotation.x = Math.PI / 2; rim.scale.y = 0.72; rim.position.y = 0.12; rim.receiveShadow = true; g.add(rim);
    for (const rot of [0.25, Math.PI / 2 + 0.2]) { // two arched bridges
      const bridge = new THREE.Group();
      for (let i = 0; i < 9; i++) {
        const t = i / 8 - 0.5;
        const plank = box(1.3, 0.14, 1.15, 0x9a7648, 0, 0.32 + (0.25 - t * t) * 2.2, t * 8.2);
        plank.rotation.x = -t * 0.8; bridge.add(plank);
      }
      bridge.rotation.y = rot; g.add(bridge);
    }
    for (const [x, z] of [[-3.6, 2.4], [3.9, -1.8], [2.8, 2.9]]) g.add(cone(0.14, 1.0, 0x5d8a4a, x, 0.5, z, 6)); // reeds
    return g;
  },
};

function buildGround(scene, town) {
  const ground = cyl(21, 0.5, 0x7fae56, 0, -0.25, 0, 40); ground.receiveShadow = true; scene.add(ground);
  const lane = box(2.2, 0.06, 30, 0xd8c49a, 0, 0.03, 0); lane.receiveShadow = true; scene.add(lane);
  const cross = box(26, 0.06, 2.0, 0xd8c49a, 0, 0.03, -1); cross.receiveShadow = true; scene.add(cross);
  // Filler cottages + trees so the landmarks sit in a village, not on a lawn. Not landmarks.
  for (const [x, z, r] of [[-4, -11, 0.4], [12, -3, -1.1], [-14, -3, 1.2], [14, 14, 2.6], [-6, 13, -2.4]]) {
    const h = house({ w: 3.2, h: 2.2, d: 2.8, wall: 0xefe0c2, roofColor: 0xa06a42, roofH: 1.3 });
    h.position.set(x, 0, z); h.rotation.y = r; scene.add(h);
  }
  const treeSpots = [[-16, 9], [15, 10], [16, -11], [-15, -11], [3, -17], [-3, 17], [13, 15], [-13, 15], [18, 2], [-18, -6]];
  treeSpots.forEach(([x, z], i) => scene.add(tree(x, z, 0.9 + (i % 3) * 0.25)));
  void town;
}

async function main() {
  const townId = new URLSearchParams(location.search).get('town') || 'sornes';
  const town = await (await fetch(`/towns/${townId}.json`)).json();
  document.title = `${town.name} — Village Pamphlet`;
  $('#townName').textContent = town.name;
  $('#townTagline').textContent = town.tagline || '';

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  $('#scene').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe3f2);
  scene.fog = new THREE.Fog(0xbfe3f2, 55, 110);
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
  camera.position.fromArray(town.overview.camera);

  scene.add(new THREE.HemisphereLight(0xfff6e0, 0x6a8a55, 1.15));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
  sun.position.set(24, 34, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26 });
  scene.add(sun);

  buildGround(scene, town);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.fromArray(town.overview.target);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 5; controls.maxDistance = 70;
  controls.autoRotateSpeed = 0.9;

  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.09, 8, 48), mat(0xffc94d));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; ring.visible = false; scene.add(ring);

  const groups = new Map();
  for (const lm of town.landmarks) {
    const build = BUILDERS[lm.building.primitive];
    if (!build) continue;
    const g = build();
    g.position.fromArray(lm.position); g.rotation.y = lm.rotationY || 0;
    g.traverse((o) => { o.userData.landmarkId = lm.id; });
    scene.add(g); groups.set(lm.id, g);
  }

  // Camera flight: ease position + target together; user input cancels by grabbing the scene.
  let flight = null;
  const flyTo = (view) => {
    flight = {
      start: performance.now(), fromPos: camera.position.clone(), fromTgt: controls.target.clone(),
      toPos: new THREE.Vector3().fromArray(view.camera), toTgt: new THREE.Vector3().fromArray(view.target),
    };
    controls.autoRotate = false; $('#spinBtn').setAttribute('aria-pressed', 'false');
  };
  renderer.domElement.addEventListener('pointerdown', () => { flight = null; });

  const list = $('#landmarks');
  const select = (lm) => {
    for (const b of list.children) b.classList.toggle('sel', b.dataset.id === lm.id);
    $('#cardName').textContent = lm.name;
    $('#cardBlurb').textContent = lm.blurb;
    $('#card').hidden = false;
    ring.position.x = lm.position[0]; ring.position.z = lm.position[2];
    ring.scale.setScalar(lm.id === 'pond-bridges' ? 1.45 : 1);
    ring.visible = true;
    flyTo(lm.viewpoint);
  };
  for (const lm of town.landmarks) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.id = lm.id; b.textContent = lm.name.replace(/^The /, '');
    b.addEventListener('click', () => select(lm));
    list.appendChild(b);
  }
  $('#resetBtn').addEventListener('click', () => {
    for (const b of list.children) b.classList.remove('sel');
    $('#card').hidden = true; ring.visible = false; flyTo(town.overview);
  });
  $('#spinBtn').addEventListener('click', (e) => {
    controls.autoRotate = !controls.autoRotate;
    e.currentTarget.setAttribute('aria-pressed', String(controls.autoRotate));
  });

  // Tap/click a building in the scene, not just its button.
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return; // it was a drag
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([...groups.values()], true)[0];
    const lm = hit && town.landmarks.find((l) => l.id === hit.object.userData.landmarkId);
    if (lm) select(lm);
  });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (flight) {
      const t = Math.min(1, (performance.now() - flight.start) / 1400);
      const k = 1 - Math.pow(1 - t, 3); // ease-out cubic
      camera.position.lerpVectors(flight.fromPos, flight.toPos, k);
      controls.target.lerpVectors(flight.fromTgt, flight.toTgt, k);
      if (t >= 1) flight = null;
    }
    if (ring.visible) ring.rotation.z += dt * 0.4;
    controls.update();
    renderer.render(scene, camera);
  });

  // Test/capture hook: lets a headless check confirm the scene and landmarks really loaded.
  window.__pamphlet = { town: town.id, landmarks: town.landmarks.map((l) => l.id), select: (id) => select(town.landmarks.find((l) => l.id === id)) };
}

main().catch((err) => { $('#cardName').textContent = 'Could not load the town'; $('#cardBlurb').textContent = String(err); $('#card').hidden = false; });
