import * as THREE from 'three';
import * as CANNON from 'cannon-es';

import { PLAYER, TACKLE, GOAL, CAMERA, COLORS, SLOPE, PILLOW, RINGOUT, CAT, PLAYER_GRAB, YOGA } from './config.js';
import {
  createTerrain,
  heightAt,
  SPAWN_X,
  GOAL_X,
  isRingOut,
  applyTerrainImpact,
  applyPillowLand,
  applyPillowFort,
  clearTerrainDeform,
  updateTerrainDeform,
} from './terrain.js';
import { Player } from './player.js';
import { animateCharacter, poseHugCling, clearHugCling } from './character.js';
import { Pillow } from './pillow.js';
import { PlayerGrab } from './playerGrab.js';
import { CatMount } from './cat.js';
import { ParticleBurst, CameraShake, DodgePoof, WindupMeter } from './effects.js';
import { createCharacterSelect } from './characterSelect.js';
import { createPlatforms } from './platforms.js';
import { YogaZone } from './yoga.js';

const FIXED_STEP = 1 / 60;
const PILLOW_SPAWNS = [
  { x: 0, z: 3.5 },
  { x: -4, z: -2.5 },
];

// ---------------------------------------------------------------- renderer --

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.opacity = '0';
renderer.domElement.style.transition = 'opacity 0.55s ease';

const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.bg);
scene.fog = new THREE.Fog(COLORS.bg, 45, 90);

// ------------------------------------------------------------------ camera --

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const camOffset = new THREE.Vector3(...CAMERA.offset);
const camTarget = new THREE.Vector3(SPAWN_X, 0, 0);
let camViewSize = CAMERA.viewSize;

function applyCamSize(size) {
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  const aspect = w / h;
  camera.left = -size * aspect;
  camera.right = size * aspect;
  camera.top = size;
  camera.bottom = -size;
  camera.updateProjectionMatrix();
}

// Third-person camera used while a yoga session is running — low, close, calm.
const yogaCam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 250);
const yogaCamPos = new THREE.Vector3();
const yogaCamLook = new THREE.Vector3();
let yogaCamInit = false;
let activeCam = camera;

function resize() {
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  applyCamSize(camViewSize);
  yogaCam.aspect = w / h;
  yogaCam.updateProjectionMatrix();
  renderer.setSize(w, h);
}
resize();
window.addEventListener('resize', resize);

// Camera-relative basis for true isometric movement, derived once from the
// fixed camera angle so "up" always means "away from the viewer".
const camForward = new THREE.Vector3(-camOffset.x, 0, -camOffset.z).normalize();
const camRight = new THREE.Vector3().crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();

// ------------------------------------------------------------------ lights --

scene.add(new THREE.HemisphereLight(0xffd9ec, 0x30203f, 1.15));

// Soft lavender wash that fades in while someone is mid-yoga — the world calms down
const calmAmbient = new THREE.AmbientLight(0x9a7bd8, 0);
scene.add(calmAmbient);
let calmT = 0;

const sun = new THREE.DirectionalLight(0xfff0e0, 1.5);
sun.position.set(14, 26, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -26;
sc.right = 26;
sc.top = 22;
sc.bottom = -22;
sc.near = 1;
sc.far = 70;
scene.add(sun);
scene.add(sun.target);

// ----------------------------------------------------------------- physics --

const world = new CANNON.World({ gravity: new CANNON.Vec3(0, PLAYER.gravity, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.02; // we steer velocity by hand
world.defaultContactMaterial.restitution = 0;

// Frictionless player-ground contact: the character controller owns all
// horizontal velocity in code, so cannon's tangential friction must not bleed
// it off.
const playerMaterial = new CANNON.Material('player');
world.addContactMaterial(
  new CANNON.ContactMaterial(playerMaterial, world.defaultMaterial, {
    friction: 0,
    restitution: 0,
    contactEquationStiffness: 1e8,
  })
);

createTerrain(scene, world);
const loft = createPlatforms(scene);

// ------------------------------------------------------------------ pillow --

const pillows = PILLOW_SPAWNS.map((spawn) => {
  const pillow = new Pillow(scene);
  pillow.restAt(spawn.x, spawn.z);
  pillow.onHeavyLand = (x, z, force) => {
    applyPillowLand(x, z, force);
    if (force > 4) shake.add(0.15 + Math.min(0.3, force * 0.025));
  };
  pillow.onRest = (x, z, hw, hd) => applyPillowFort(x, z, hw, hd, 1);
  return pillow;
});

/** Effective walkable height = terrain, loft, or the highest resting pillow top under you. */
function groundSample(x, z) {
  let top = heightAt(x, z);
  top = Math.max(top, loft.groundTopAt(x, z));
  for (const pillow of pillows) {
    top = Math.max(top, pillow.groundTopAt(x, z));
  }
  return top;
}

const playerGrab = new PlayerGrab();
const cat = new CatMount(scene);

// ----------------------------------------------------------------- players --

function spawnPoint(x, z) {
  return { x, y: heightAt(x, z) + PLAYER.radius + 0.4, z };
}

const p1 = new Player({
  scene,
  world,
  material: playerMaterial,
  color: COLORS.man,
  style: 'man',
  spawn: spawnPoint(SPAWN_X, -1.6),
  groundAt: groundSample,
  controls: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', jump: ['Space'], dodge: 'KeyE', grab: 'KeyF' },
});

const p2 = new Player({
  scene,
  world,
  material: playerMaterial,
  color: COLORS.woman,
  style: 'woman',
  spawn: spawnPoint(SPAWN_X + 3.5, 1.6),
  groundAt: groundSample,
  controls: {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    jump: ['ShiftRight', 'Numpad0'],
    dodge: 'ControlRight',
    grab: 'Comma',
  },
});

const dodgePoof = new DodgePoof(scene);
const windMeter = new WindupMeter(scene);
p1.onDodge = (x, y, z) => dodgePoof.fire(x, y, z);
p2.onDodge = (x, y, z) => dodgePoof.fire(x, y, z);

// -------------------------------------------------------------------- goal --

const goalPos = new THREE.Vector3(GOAL_X, heightAt(GOAL_X, 0), 0);

const goalGroup = new THREE.Group();
goalGroup.position.copy(goalPos);
scene.add(goalGroup);

const goalRing = new THREE.Mesh(
  new THREE.TorusGeometry(GOAL.radius, 0.12, 6, 24),
  new THREE.MeshBasicMaterial({ color: COLORS.goal })
);
goalRing.rotation.x = -Math.PI / 2;
goalRing.position.y = 0.06;
goalGroup.add(goalRing);

const goalBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(GOAL.radius * 0.75, GOAL.radius * 0.95, 7, 10, 1, true),
  new THREE.MeshBasicMaterial({
    color: COLORS.goal,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
);
goalBeam.position.y = 3.5;
goalGroup.add(goalBeam);
goalRing.material.transparent = true;
goalRing.material.opacity = 0.4;
// Recycled as the YOGA CIRCLE — super-sized and it drifts around the bed.
goalGroup.scale.setScalar(YOGA.circleRadius / GOAL.radius);

// -------------------------------------------------------------- indicators --

// Floating chevron above each player: green ▼ = boosted downhill, red ▲ = slowed
// uphill. Paired with the body's speed-glow for redundant, glanceable feedback.
function makeChevron() {
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.42, 4),
    new THREE.MeshBasicMaterial({ color: COLORS.boost })
  );
  cone.visible = false;
  scene.add(cone);
  return cone;
}
const chevrons = [makeChevron(), makeChevron()];

function updateIndicators() {
  const players = [p1, p2];
  for (let i = 0; i < 2; i++) {
    const pl = players[i];
    const ch = chevrons[i];
    const active = !locked && pl.state === 'free' && Math.abs(pl.slopeAlong) > SLOPE.deadzone;
    ch.visible = active;
    if (!active) continue;
    const boosted = pl.slopeAlong < 0; // descending -> faster
    ch.material.color.setHex(boosted ? COLORS.boost : COLORS.drag);
    ch.rotation.x = boosted ? Math.PI : 0; // point down when fast, up when slow
    ch.scale.setScalar(0.7 + Math.min(1, Math.abs(pl.slopeAlong)) * 0.8);
    const p = pl.body.position;
    ch.position.set(p.x, p.y + 1.5 + Math.sin(elapsed * 6) * 0.06, p.z);
  }
}

// --------------------------------------------------- pillow aim preview arc --

// While winding the pillow, a curved arrow traces the exact arc it would fly if
// released this instant — starting from the pillow (the launch point at the far
// end of the swing), so you learn to lead the throw. Its length shows power, its
// heading shows aim, and it brightens as you spin up.
const aimMat = new THREE.MeshBasicMaterial({
  color: COLORS.goal,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});
const aimArc = new THREE.Mesh(new THREE.BufferGeometry(), aimMat);
aimArc.frustumCulled = false;
aimArc.visible = false;
scene.add(aimArc);

const aimHead = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 8), aimMat);
aimHead.frustumCulled = false;
aimHead.visible = false;
scene.add(aimHead);

const _aimUp = new THREE.Vector3(0, 1, 0);
const _aimDir = new THREE.Vector3();

function heldPillow(player) {
  return pillows.find((pillow) => pillow.holder === player) || null;
}

function updateAimArrow() {
  // Shared flight preview for pillow OR player-whirl — identical math for P1 and P2.
  const pillow = pillows.find((p) => p.state === 'held' && p.holder);
  const whirling = !pillow && playerGrab.active;

  if (locked || (!pillow && !whirling)) {
    aimArc.visible = false;
    aimHead.visible = false;
    return;
  }

  let preview;
  let origin;
  let omegaFrac;
  if (pillow) {
    preview = pillow.previewRelease();
    origin = pillow.pos;
    omegaFrac = Math.abs(pillow.omega) / PILLOW.omegaMax;
  } else {
    preview = playerGrab.previewRelease();
    const c = playerGrab.carried.body.position;
    origin = { x: c.x, y: c.y + 0.4, z: c.z };
    omegaFrac = Math.abs(playerGrab.omega) / PLAYER_GRAB.omegaMax;
  }

  if (preview.willDrop) {
    // Short stub in the spin direction — "keep spinning" not a broken arrow
    const tx = preview.tx || 0;
    const tz = preview.tz || 0;
    const stub = [
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(origin.x + tx * 1.4, origin.y + 0.35, origin.z + tz * 1.4),
      new THREE.Vector3(origin.x + tx * 2.2, origin.y + 0.15, origin.z + tz * 2.2),
    ];
    aimArc.geometry.dispose();
    aimArc.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stub), 8, 0.08, 5, false);
    aimArc.visible = true;
    aimHead.visible = true;
    aimHead.position.copy(stub[2]);
    _aimDir.set(tx, -0.15, tz);
    if (_aimDir.lengthSq() > 1e-6) aimHead.quaternion.setFromUnitVectors(_aimUp, _aimDir.normalize());
    aimHead.scale.setScalar(0.45);
    aimMat.opacity = 0.28;
    aimMat.color.setHex(0x7aa8c8);
    return;
  }

  aimMat.color.setHex(COLORS.goal);

  aimArc.visible = true;
  aimHead.visible = true;

  let vx = preview.vx;
  let vy = preview.vy;
  let vz = preview.vz;
  let px = origin.x;
  let py = origin.y;
  let pz = origin.z;
  const pts = [new THREE.Vector3(px, py, pz)];
  const dt = 0.05;
  const grav = pillow ? PILLOW.gravity : PLAYER.gravity * 1.4;
  for (let i = 0; i < 26; i++) {
    vy += grav * dt;
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
    const surf = heightAt(px, pz) + 0.12;
    const landed = py <= surf;
    if (landed) py = surf;
    pts.push(new THREE.Vector3(px, py, pz));
    if (landed) break;
  }

  if (pts.length < 2) {
    aimArc.visible = false;
    aimHead.visible = false;
    return;
  }

  aimArc.geometry.dispose();
  const curve = new THREE.CatmullRomCurve3(pts);
  aimArc.geometry = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), 0.13, 6, false);

  const tip = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  aimHead.position.copy(tip);
  _aimDir.subVectors(tip, prev);
  if (_aimDir.lengthSq() > 1e-6) {
    aimHead.quaternion.setFromUnitVectors(_aimUp, _aimDir.normalize());
  }

  const frac = Math.min(1, omegaFrac);
  aimMat.opacity = 0.45 + 0.5 * frac;
  aimHead.scale.setScalar(0.7 + 0.6 * frac);
}

// ------------------------------------------------------------------- input --

const held = new Set();
const pressed = new Set();

const ALL_KEYS = new Set([
  ...Object.values(p1.controls).flat(),
  ...Object.values(p2.controls).flat(),
  'KeyR',
]);

window.addEventListener('keydown', (e) => {
  if (ALL_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  held.add(e.code);
  pressed.add(e.code);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => held.clear());

function readInput(controls) {
  let x = 0;
  let z = 0;
  if (held.has(controls.up)) z += 1;
  if (held.has(controls.down)) z -= 1;
  if (held.has(controls.right)) x += 1;
  if (held.has(controls.left)) x -= 1;

  const dir = new THREE.Vector3().addScaledVector(camForward, z).addScaledVector(camRight, x);
  if (dir.lengthSq() > 0) dir.normalize();

  return {
    x: dir.x,
    z: dir.z,
    jumpHeld: controls.jump.some((k) => held.has(k)),
    jumpPressed: controls.jump.some((k) => pressed.has(k)),
    dodgePressed: pressed.has(controls.dodge),
    grabPressed: pressed.has(controls.grab),
    grabHeld: held.has(controls.grab),
  // raw turn for pillow / player whirl — same mapping for P1 and P2
    // (left/right keys only; camera-relative move does not affect spin sign)
    spin: (held.has(controls.right) ? 1 : 0) - (held.has(controls.left) ? 1 : 0),
  };
}

// ------------------------------------------------------------------- state --

const burst = new ParticleBurst(scene);
const shake = new CameraShake();

const helpEl = document.getElementById('help');
const statusEl = document.getElementById('status');
const bannerEl = document.getElementById('banner');
const toastEl = document.getElementById('toast');

helpEl.textContent =
  'P1  WASD · Space jump · E dodge · F grab\n' +
  'P2  Arrows · RShift jump · RCtrl dodge · , grab\n' +
  '\n' +
  'FIND THE GLOWING CIRCLE — step in for yoga\n' +
  'JUMP key on the gold ring · dodge to leave the mat\n' +
  `${YOGA.zenToWin} zen = inner peace · R restart`;

let locked = false;
let won = false;
let rider = null;
let mount = null;
let ringScore = [0, 0];
let breakDodgeTaps = 0;
let breakDodgeTimer = 0;
let wrestleMeter = 0;
let fightTimer = 0;
let fightCooldown = 0;
let contextHint = '';
let contextHintTimer = 0;

// ----------------------------------------------------------------- yoga zone --

const yoga = new YogaZone(scene, {
  toast: (msg) => toast(msg),
  sparkle: (x, y, z) => burst.fire(x, y, z),
  playerMeta: [
    { name: 'P1', key: 'SPACE' },
    { name: 'P2', key: 'R-SHIFT' },
  ],
  onRelocate: (center) => {
    goalPos.copy(center);
    goalGroup.position.copy(goalPos);
  },
  onZen: (player, index, total) => {
    toast(`P${index + 1}  +1 ZEN  (${total}/${YOGA.zenToWin}) ✨`);
    shake.add(0.12);
    if (total >= YOGA.zenToWin && !won) {
      won = true;
      bannerEl.textContent = `P${index + 1} FINDS INNER PEACE`;
      bannerEl.classList.add('show');
    }
  },
});

// Steering lean state for the locked pair + reusable scratch objects.
const UP = new THREE.Vector3(0, 1, 0);
const leanTarget = new THREE.Vector3();
const leanCurrent = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _tiltAxis = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _qYaw = new THREE.Quaternion();
const _qStack = new THREE.Quaternion();
const _qLean = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _mid = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _pitchAxis = new THREE.Vector3(1, 0, 0);

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth; // restart the CSS animation
  toastEl.classList.add('show');
}

function midOf(a, b) {
  return _mid.set(
    (a.body.position.x + b.body.position.x) / 2,
    (a.body.position.y + b.body.position.y) / 2,
    (a.body.position.z + b.body.position.z) / 2
  );
}

/** If either player was carrying a pillow, it flies loose. */
function dropPillows(players) {
  for (const pillow of pillows) {
    if (players.includes(pillow.holder)) pillow.throwIt();
  }
}

// --------------------------------------------------------------- outcomes --

function lockPair(r, m, kind) {
  dropPillows([r, m]);
  playerGrab.drop();
  locked = true;
  rider = r;
  mount = m;
  breakDodgeTaps = 0;
  breakDodgeTimer = 0;
  wrestleMeter = 0;
  fightTimer = 0;
  fightCooldown = 0;

  world.removeBody(m.body);
  m.state = 'free';
  r.state = 'free';
  r.body.mass = PLAYER.mass + TACKLE.extraMass;
  r.body.updateMassProperties();
  r.facing
    .set(m.body.position.x - r.body.position.x, 0, m.body.position.z - r.body.position.z)
    .normalize();

  leanTarget.set(0, 0, 0);
  leanCurrent.set(0, 0, 0);

  const mid = midOf(r, m);
  burst.fire(mid.x, mid.y, mid.z);
  shake.add(kind === 'counter' ? 0.7 : 0.85);
  toast(kind === 'counter' ? 'COUNTER!' : 'TACKLE HUG!');
}

/** Restore both bodies after a lock ends (before applying new states). */
function unlockPair() {
  if (!locked || !rider || !mount) return;
  world.addBody(mount.body);
  rider.body.mass = PLAYER.mass;
  rider.body.updateMassProperties();
  // Place mount at rider feet so they don't overlap weirdly
  const rp = rider.body.position;
  mount.body.position.set(rp.x - rider.facing.x * 0.6, rp.y, rp.z - rider.facing.z * 0.6);
  mount.body.velocity.set(0, 0, 0);
  locked = false;
  const wasRider = rider;
  const wasMount = mount;
  if (wasRider) clearHugCling(wasRider.mesh);
  if (wasMount) clearHugCling(wasMount.mesh);
  rider = null;
  mount = null;
  breakDodgeTaps = 0;
  breakDodgeTimer = 0;
  wrestleMeter = 0;
  fightTimer = 0;
  fightCooldown = 0;
  leanTarget.set(0, 0, 0);
  leanCurrent.set(0, 0, 0);
  return { wasRider, wasMount };
}

/** Mount mashed dodge enough times — break free. */
function breakFreeFromHug() {
  const pair = unlockPair();
  if (!pair) return;
  const { wasRider, wasMount } = pair;
  _d1.set(wasMount.body.position.x - wasRider.body.position.x, 0, wasMount.body.position.z - wasRider.body.position.z);
  if (_d1.lengthSq() < 1e-4) _d1.copy(wasMount.facing);
  _d1.normalize();
  wasMount.performDodge(_d1.x, _d1.z);
  wasRider.enterStagger(_d1.clone().negate());
  burst.fire(wasMount.body.position.x, wasMount.body.position.y + 0.3, wasMount.body.position.z);
  shake.add(0.6);
  toast('BROKE FREE!');
}

/** Tackler jumps to kick the mount off — flip for rider, ragdoll for mount. */
function kickOffMount() {
  const pair = unlockPair();
  if (!pair) return;
  const { wasRider, wasMount } = pair;
  const away = new THREE.Vector3(
    wasMount.body.position.x - wasRider.body.position.x,
    0,
    wasMount.body.position.z - wasRider.body.position.z
  );
  if (away.lengthSq() < 1e-4) away.set(-wasRider.facing.x, 0, -wasRider.facing.z);
  away.normalize();

  // Mount flies opposite the tackler
  wasMount.enterRagdoll(away);
  wasMount.body.velocity.x = away.x * TACKLE.kickAway;
  wasMount.body.velocity.z = away.z * TACKLE.kickAway;
  wasMount.body.velocity.y = TACKLE.kickUp * 0.85;

  // Tackler sky-launches the other way — start from piggyback height
  const flipDir = away.clone().negate();
  wasRider.body.position.y += 1.15;
  wasRider.enterFlip(flipDir, {
    up: TACKLE.kickLaunchUp,
    away: TACKLE.kickLaunchAway,
    hang: TACKLE.kickLaunchHang,
  });

  burst.fire(wasRider.body.position.x, wasRider.body.position.y + 0.4, wasRider.body.position.z);
  shake.add(0.8);
  toast('KICK OFF — CATCH A FLOATING PLATFORM!');
}

function staggerBoth(d1, d2) {
  dropPillows([p1, p2]);
  playerGrab.drop();
  const mid = midOf(p1, p2);
  p1.enterStagger(d1);
  p2.enterStagger(d2);
  burst.fire(mid.x, mid.y, mid.z);
  shake.add(0.35);
}

function ragdollBoth(d1, d2) {
  dropPillows([p1, p2]);
  playerGrab.drop();
  const mid = midOf(p1, p2);
  p1.enterRagdoll(d1);
  p2.enterRagdoll(d2);
  burst.fire(mid.x, mid.y + 0.3, mid.z);
  shake.add(0.95);
}

const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();

function resolveContact() {
  if (locked || won) return;
  if (playerGrab.active) return;
  if (yoga.has(p1) || yoga.has(p2)) return; // no tackling a meditator
  if (p1.state !== 'free' || p2.state !== 'free') return;
  if (cat.eating) return;

  const a = p1.body.position;
  const b = p2.body.position;
  const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  if (dist > TACKLE.range) return;

  const va = p1.body.velocity;
  const vb = p2.body.velocity;
  const relSpeed = Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z);
  if (relSpeed < TACKLE.staggerSpeed) return;

  _d1.set(a.x - b.x, 0, a.z - b.z);
  if (_d1.lengthSq() < 1e-4) _d1.set(va.x - vb.x, 0, va.z - vb.z);
  _d1.normalize();
  _d2.copy(_d1).negate();

  // --- counter: a dodging defender flips the tackle ---
  const c1 = p1.dodging;
  const c2 = p2.dodging;
  if (c1 && c2) {
    staggerBoth(_d1, _d2);
    toast('CLASH!');
    return;
  }
  if (c1 || c2) {
    lockPair(c1 ? p1 : p2, c1 ? p2 : p1, 'counter');
    return;
  }

  // --- impact tiers ---
  const airborne = !p1.grounded || !p2.grounded;
  const verticalPunch = Math.abs(va.y) > TACKLE.minAirSpeed || Math.abs(vb.y) > TACKLE.minAirSpeed;
  // Either player can be the tackler — pick by who is actually jumping in
  const { rider: r, mount: m } = pickTackler(p1, p2);
  const diveOntoGrounded =
    !r.grounded && m.grounded && verticalPunch && relSpeed >= TACKLE.staggerSpeed;
  const solidAirLock =
    relSpeed >= TACKLE.lockSpeed && airborne && verticalPunch;

  if (relSpeed >= TACKLE.ragdollSpeed) {
    ragdollBoth(_d1, _d2);
    toast('WIPEOUT!');
  } else if (solidAirLock || diveOntoGrounded) {
    lockPair(r, m, 'tackle');
  } else {
    staggerBoth(_d1, _d2);
    toast('BONK!');
  }
}

/** Prefer the airborne attacker closing hardest on the defender (works for P1 or P2). */
function pickTackler(a, b) {
  const score = (attacker, defender) => {
    const av = attacker.body.velocity;
    const ap = attacker.body.position;
    const dp = defender.body.position;
    const dx = dp.x - ap.x;
    const dz = dp.z - ap.z;
    const dist = Math.hypot(dx, dz) || 1;
    const closing = (av.x * dx + av.z * dz) / dist; // toward defender
    const air = attacker.grounded ? 0 : 5;
    const plunge = Math.max(0, -av.y); // falling into them
    const rising = Math.max(0, av.y) * 0.45; // jump-up tackle still counts
    const above = Math.max(0, ap.y - dp.y) * 1.2; // coming down from above
    return air + plunge * 0.9 + rising + above + Math.max(0, closing) * 0.25;
  };
  if (score(a, b) >= score(b, a)) return { rider: a, mount: b };
  return { rider: b, mount: a };
}

function setHint(text) {
  contextHint = text;
  contextHintTimer = 0.45; // sticky callers refresh every frame while relevant
}

/** Live coaching line — recomputed each sim tick so tips stick while conditions hold. */
function updateContextHints() {
  if (won) {
    contextHint = '';
    return;
  }

  if (locked) {
    if (fightTimer > 0) setHint('FIGHT! Mount is steering');
    else setHint(`MOUNT dodge ${breakDodgeTaps}/${TACKLE.breakDodgeTaps} · wrestle · RIDER jump = sky kick → loft`);
    return;
  }

  if (cat.chasing) {
    setHint('TATO CHASING — STAY OUT OF REACH');
    return;
  }

  if (cat.rider) {
    setHint(cat.rider === p1 ? 'E · DODGE OFF TATO' : 'RCtrl · DODGE OFF TATO');
    return;
  }

  const held1 = heldPillow(p1);
  const held2 = heldPillow(p2);
  const spinning = held1 || held2 || playerGrab.active;
  if (spinning) {
    const pillow = held1 || held2;
    if (pillow) {
      const ready = !pillow.previewRelease().willDrop;
      setHint(ready ? 'RELEASE TO THROW' : 'KEEP SPINNING TO WIND UP');
    } else {
      const ready = !playerGrab.previewRelease().willDrop;
      setHint(ready ? 'RELEASE TO HURL' : 'KEEP SPINNING TO WIND UP');
    }
    return;
  }

  // Yoga circle guidance — the whole point of the game now
  for (const pl of [p1, p2]) {
    if (pl.state !== 'free' || yoga.has(pl) || pl.holdingPillow || pl.holdingPlayer) continue;
    const p = pl.body.position;
    const d = Math.hypot(p.x - goalPos.x, p.z - goalPos.z);
    if (d < YOGA.circleRadius + 3.5) {
      setHint('STEP INTO THE LIGHT — your mat awaits');
      return;
    }
  }

  // Closing tackle telegraph
  if (p1.state === 'free' && p2.state === 'free' && !playerGrab.active) {
    const a = p1.body.position;
    const b = p2.body.position;
    const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (dist < TACKLE.range * 2.4) {
      const va = p1.body.velocity;
      const vb = p2.body.velocity;
      const rel = Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z);
      const airborne = !p1.grounded || !p2.grounded;
      if (rel >= TACKLE.lockSpeed * 0.7 && airborne) {
        setHint('AIR TACKLE — HUG RANGE');
        return;
      }
      if (rel >= TACKLE.staggerSpeed && !airborne) {
        setHint('JUMP IN to tackle-hug');
        return;
      }
      if (p1.dodging || p2.dodging) {
        setHint('COUNTER WINDOW');
        return;
      }
    }
  }

  // Tato mount proximity
  for (const pl of [p1, p2]) {
    if (pl.state !== 'free') continue;
    const flat = Math.hypot(pl.body.position.x - cat.x, pl.body.position.z - cat.z);
    if (flat < CAT.mountRange * 1.35) {
      setHint('JUMP onto Tato’s back');
      return;
    }
  }

  // Grab proximity
  for (const pl of [p1, p2]) {
    if (pl.state !== 'free' || cat.rider === pl) continue;
    for (const pillow of pillows) {
      if (pillow.canGrab(pl)) {
        setHint(pl === p1 ? 'F · GRAB PILLOW' : ', · GRAB PILLOW');
        return;
      }
    }
    const foe = pl === p1 ? p2 : p1;
    if (playerGrab.canGrab(pl, foe)) {
      const pillowNear = pillows.some((p) => p.canGrab(pl) || (p.state === 'held' && p.inGrabRange(pl)));
      if (!pillowNear) {
        setHint(pl === p1 ? 'F · GRAB PLAYER' : ', · GRAB PLAYER');
        return;
      }
    }
  }

  // Soft fade when nothing applies
  if (contextHintTimer <= 0) contextHint = '';
}

function updateWindMeter() {
  const held = pillows.find((p) => p.state === 'held');
  if (held?.holder) {
    const h = held.holder;
    const frac = Math.abs(held.omega) / PILLOW.omegaMax;
    const ready = PILLOW.minThrowOmega / PILLOW.omegaMax;
    windMeter.show(frac, h.body.position.x, h.body.position.y, h.body.position.z, ready);
    windMeter.billboard(camera);
    return;
  }
  if (playerGrab.active && playerGrab.holder) {
    const h = playerGrab.holder;
    const frac = Math.abs(playerGrab.omega) / PLAYER_GRAB.omegaMax;
    const ready = PLAYER_GRAB.minThrowOmega / PLAYER_GRAB.omegaMax;
    windMeter.show(frac, h.body.position.x, h.body.position.y, h.body.position.z, ready);
    windMeter.billboard(camera);
    return;
  }
  windMeter.hide();
}

function handlePillow(player, input) {
  if (playerGrab.active) return;

  const held = heldPillow(player);
  if (held) {
    held.spinInput = input.spin;
    if (!input.grabHeld) {
      const speed = held.throwIt();
      if (speed > 11) toast('BIG THROW!');
      else if (speed > 0) toast('THROW!');
      // silent drop — spinning more is the lesson
    }
    return;
  }

  if (!input.grabPressed || player.state !== 'free') return;

  for (const pillow of pillows) {
    if (pillow.canGrab(player)) {
      pillow.grab(player);
      return;
    }
  }
  for (const pillow of pillows) {
    if (pillow.state === 'held' && pillow.inGrabRange(player)) {
      pillow.startContest(player);
      setHint('STEALING…');
      return;
    }
  }
}

function handlePlayerGrab(player, input, opponent) {
  if (heldPillow(player)) return;

  if (playerGrab.holder === player) {
    playerGrab.spinInput = input.spin;
    if (!input.grabHeld) {
      const speed = playerGrab.release();
      if (speed > 9) toast('HUMAN THROW!');
      else if (speed > 0) toast('TOSS!');
    }
    return;
  }

  if (input.grabPressed && player.state === 'free' && playerGrab.canGrab(player, opponent)) {
    const pillowNear = pillows.some((p) => p.canGrab(player) || (p.state === 'held' && p.inGrabRange(player)));
    if (pillowNear) return;
    dropPillows([player, opponent]);
    playerGrab.grab(player, opponent);
    toast('GRAB & WHIRL!');
  }
}

/** A challenger has clung on long enough — whip the original spinner off. */
function resolveContest() {
  for (const pillow of pillows) {
    if (!pillow.contestReady()) continue;
    const ousted = pillow.holder;
    const taker = pillow.contestBy;

    if (!taker || taker.state !== 'free') {
      pillow.contestBy = null;
      pillow.contestTimer = 0;
      continue;
    }

    const t = pillow.tangentDir();
    pillow.transferTo(taker);
    _d1.set(t.x, 0, t.z).normalize();
    ousted.enterRagdoll(_d1);
    ousted.holdingPillow = false;
    const p = ousted.body.position;
    burst.fire(p.x, p.y + 0.3, p.z);
    shake.add(0.7);
    toast('YOINK!');
  }
}

function checkRingOut() {
  const players = [p1, p2];
  for (let i = 0; i < 2; i++) {
    const pl = players[i];
    if (pl.state === 'carried' || pl.state === 'mounted' || pl.state === 'eaten') continue;
    const p = pl.body.position;
    if (!isRingOut(p.x, p.z)) continue;

    // Always yank floaters back onto the bed (even after a win) so nobody hangs in mid-air.
    const outX = p.x;
    const outY = p.y;
    const outZ = p.z;
    pl.body.position.set(pl.spawn.x, pl.spawn.y, pl.spawn.z);
    pl.body.velocity.set(0, 0, 0);
    pl.state = 'free';
    pl.stateTimer = 0;
    pl.holdingPillow = false;
    pl.holdingPlayer = false;
    pl.mesh.rotation.set(0, pl.mesh.rotation.y, 0);
    const bs = pl.mesh.userData.baseScale || 1;
    pl.mesh.scale.setScalar(bs);

    if (locked || won) continue;

    ringScore[1 - i]++;
    burst.fire(outX, outY, outZ);
    shake.add(0.55);
    toast(`RING OUT!  P${2 - i} ${ringScore[1 - i]}/${RINGOUT.pointsToWin}`);

    if (ringScore[1 - i] >= RINGOUT.pointsToWin) {
      won = true;
      bannerEl.textContent = `P${2 - i} WINS SUMO!`;
      bannerEl.classList.add('show');
    }
  }
}

function checkCatMount() {
  if (locked || won || cat.rider || cat.eating || cat.chasing) return;
  for (const pl of [p1, p2]) {
    if (cat.canMount(pl)) {
      cat.mount(pl);
      toast('MOUNTED TATO!');
    }
  }
}

/**
 * Tato pounced on a mid-flow yogi — break the session and bowl them over.
 * A gentle stagger (NOT a ragdoll): a ragdolled body touching Tato would
 * trigger his eat rule, and a yoga interruption should never be lethal.
 */
function resolveCatPounce() {
  const victim = cat.pounced;
  cat.pounced = null;
  if (!victim) return;
  yoga.interrupt(victim, 'cat');
  _d1.set(victim.body.position.x - cat.x, 0, victim.body.position.z - cat.z);
  if (_d1.lengthSq() < 1e-4) _d1.set(1, 0, 0);
  victim.enterStagger(_d1.normalize());
  shake.add(0.4);
  burst.fire(victim.body.position.x, victim.body.position.y + 0.4, victim.body.position.z);
}

/** After Tato gulps someone, they are killed — respawn + sumo point to the attacker. */
function resolveCatKill() {
  const result = cat.finishEat();
  if (!result) return;
  const { victim, scorer } = result;

  victim.mesh.visible = true;
  victim.mesh.scale.setScalar(victim.mesh.userData.baseScale || 1);
  victim.body.position.set(victim.spawn.x, victim.spawn.y, victim.spawn.z);
  victim.body.velocity.set(0, 0, 0);
  victim.state = 'free';
  victim.stateTimer = 0;

  burst.fire(cat.x, cat.hitCenter().y + 0.5, cat.z);
  shake.add(1.0);

  if (!locked && !won && scorer) {
    const idx = scorer === p1 ? 0 : 1;
    ringScore[idx]++;
    toast(`TATO ATE P${victim === p1 ? 1 : 2}!  ${ringScore[idx]}/${RINGOUT.pointsToWin}`);
    if (ringScore[idx] >= RINGOUT.pointsToWin) {
      won = true;
      bannerEl.textContent = `P${idx + 1} WINS SUMO!`;
      bannerEl.classList.add('show');
    }
  } else {
    toast(victim === p1 ? 'TATO ATE P1!' : 'TATO ATE P2!');
  }
}

function strikeCat(scorer) {
  if (locked || won || cat.eating) return false;
  const result = cat.angerFromHit(scorer, [p1, p2]);
  if (!result) return false;
  burst.fire(cat.x, cat.hitCenter().y, cat.z);
  shake.add(result === 'eat' ? 0.85 : 0.55);
  if (result === 'eat') {
    const victim = cat.eating;
    toast(victim === p1 ? 'GULP!  (P1)' : 'GULP!  (P2)');
  } else {
    toast('TATO IS MAD — RUN!');
  }
  return true;
}

/** Pillow centre + slab padding vs Tato. Returns true if the throw was consumed. */
function tryPillowCatBonk(pillow) {
  if (pillow.state !== 'thrown' && pillow.state !== 'resting') return false;

  const thrower =
    pillow.thrownBy ||
    pillow.justThrownBy ||
    (performance.now() < (pillow.angerCreditUntil || 0) ? pillow.angerCredit : null);
  if (!thrower) return false;

  // Big pillow slab — don't require the exact centre to kiss Tato
  const pad = Math.hypot(PILLOW.size[0], PILLOW.size[2]) * 0.45;
  if (!cat.isHitBy(pillow.pos.x, pillow.pos.y, pillow.pos.z, pad)) {
    return false;
  }

  // Consume credit so one throw can't re-trigger every frame while sitting on him
  pillow.angerCreditUntil = 0;
  pillow.justThrownBy = null;
  pillow.thrownBy = null;

  const hit = strikeCat(thrower);
  pillow.vel.multiplyScalar(0.15);
  if (pillow.state === 'thrown') {
    pillow.restAt(pillow.pos.x, pillow.pos.z, pillow.yaw);
  }
  if (!hit) {
    // Should be rare now — still give feedback if gulp/chase somehow refused
    burst.fire(cat.x, cat.hitCenter().y, cat.z);
    shake.add(0.45);
    toast('TATO BONK!');
  }
  return true;
}

function trackRagdollImpacts() {
  for (const pl of [p1, p2]) {
    if (pl.state !== 'ragdoll' || !pl.lastImpact) continue;
    applyTerrainImpact(pl.body.position.x, pl.body.position.z, pl.lastImpact);
    pl.lastImpact = 0;
  }
}

// The old hug-into-the-ring win is retired — the ring is now the yoga circle,
// and inner peace (zen) is the way to win. See yoga.onZen above.
function checkWin() {}

function reset() {
  if (locked) {
    world.addBody(mount.body);
    rider.body.mass = PLAYER.mass;
    rider.body.updateMassProperties();
  }
  clearHugCling(p1.mesh);
  clearHugCling(p2.mesh);
  locked = false;
  won = false;
  rider = null;
  mount = null;
  breakDodgeTaps = 0;
  breakDodgeTimer = 0;
  wrestleMeter = 0;
  fightTimer = 0;
  fightCooldown = 0;
  contextHint = '';
  contextHintTimer = 0;
  bannerEl.classList.remove('show');
  leanTarget.set(0, 0, 0);
  leanCurrent.set(0, 0, 0);
  windMeter.hide();

  ringScore = [0, 0];
  playerGrab.drop();
  clearTerrainDeform();
  if (cat.eating) {
    cat.eating.mesh.visible = true;
    cat.eating = null;
    cat.eatTimer = 0;
    cat.eatScorer = null;
  }
  cat.clearChase();
  if (cat.rider) {
    cat.rider.state = 'free';
    cat.rider = null;
  }
  cat.cat.scale.setScalar(CAT.scale);
  yoga.reset();

  for (const p of [p1, p2]) {
    p.body.position.set(p.spawn.x, p.spawn.y, p.spawn.z);
    p.body.velocity.set(0, 0, 0);
    p.body.mass = PLAYER.mass;
    p.body.updateMassProperties();
    p.coyote = 0;
    p.buffer = 0;
    p.state = 'free';
    p.stateTimer = 0;
    p.tumbleAngle = 0;
    p.dodgeInvuln = 0;
    p.dodgeCooldown = 0;
    p.wasDodging = false;
    p.holdingPillow = false;
    p.holdingPlayer = false;
    p.mesh.visible = true;
    p.speedMul = 1;
    p.slopeAlong = 0;
    p.prevSlopeAlong = 0;
    p.mesh.rotation.set(0, p.mesh.rotation.y, 0);
    p.mesh.quaternion.identity();
    p.mesh.scale.setScalar(p.mesh.userData.baseScale || 1);
    p.torsoMat.emissive.setRGB(0, 0, 0);
    for (let i = 0; i < p.mats.length; i++) p.mats[i].color.copy(p.matColors[i]);
  }
  pillows.forEach((pillow, i) => pillow.restAt(PILLOW_SPAWNS[i].x, PILLOW_SPAWNS[i].z));
  cat.place();
}

// -------------------------------------------------------------------- loop --

let last = performance.now();
let accumulator = 0;
let elapsed = 0;

function stepSimulation(dt) {
  let catInput = null;
  if (locked) {
    rider.holdingPillow = false;
    rider.holdingPlayer = false;
    const rin = readInput(rider.controls);
    const min = readInput(mount.controls);

    // Mount mashes dodge to break free (window refreshes each tap)
    if (breakDodgeTimer > 0) breakDodgeTimer -= dt;
    else breakDodgeTaps = 0;
    if (min.dodgePressed) {
      breakDodgeTimer = TACKLE.breakTapWindow;
      breakDodgeTaps++;
      setHint(`BREAK FREE ${breakDodgeTaps}/${TACKLE.breakDodgeTaps}`);
      if (breakDodgeTaps >= TACKLE.breakDodgeTaps) {
        breakFreeFromHug();
      }
    }

    // Tackler jumps to kick off
    if (locked && rin.jumpPressed) {
      kickOffMount();
    }

    if (locked) {
      // Fight for control — mount holding a direction can steal the path briefly
      if (fightCooldown > 0) fightCooldown -= dt;
      if (fightTimer > 0) fightTimer -= dt;

      const mountSteer = Math.hypot(min.x, min.z);
      if (fightTimer <= 0) {
        if (fightCooldown <= 0 && mountSteer > 0.45) {
          wrestleMeter += dt * mountSteer;
          if (wrestleMeter >= TACKLE.wrestleNeed) {
            fightTimer = TACKLE.fightDuration;
            fightCooldown = TACKLE.fightCooldown;
            wrestleMeter = 0;
            setHint('MOUNT STEALS THE PATH!');
            toast('FIGHT FOR CONTROL!');
            shake.add(0.25);
          } else if (wrestleMeter > TACKLE.wrestleNeed * 0.55) {
            setHint('MOUNT WRESTLING…');
          }
        } else {
          wrestleMeter = Math.max(0, wrestleMeter - dt * TACKLE.wrestleDecay);
        }
      }

      const fighting = fightTimer > 0;
      const steerX = fighting ? min.x : rin.x;
      const steerZ = fighting ? min.z : rin.z;
      const steerIn = {
        x: steerX,
        z: steerZ,
        jumpPressed: rin.jumpPressed,
        jumpHeld: rin.jumpHeld,
        dodgePressed: false,
        grabPressed: false,
      };

      updateContextHints();
      rider.update(dt, steerIn);
      leanTarget.set(steerX, 0, steerZ);
    }
  } else {
    p1.holdingPillow = !!heldPillow(p1);
    p2.holdingPillow = !!heldPillow(p2);
    p1.holdingPlayer = playerGrab.holder === p1;
    p2.holdingPlayer = playerGrab.holder === p2;
    const in1 = readInput(p1.controls);
    const in2 = readInput(p2.controls);

    if (cat.rider === p1) catInput = in1;
    else if (cat.rider === p2) catInput = in2;

    // Yoga sessions run first and consume that player's input entirely —
    // JUMP hits the rhythm beat, DODGE rolls up the mat.
    yoga.update(dt, [
      { player: p1, input: in1 },
      { player: p2, input: in2 },
    ]);
    const yoga1 = yoga.has(p1);
    const yoga2 = yoga.has(p2);

    if (!yoga1) p1.update(dt, in1);
    if (!yoga2) p2.update(dt, in2);
    if (!cat.rider) {
      if (!yoga1) {
        handlePillow(p1, in1);
        handlePlayerGrab(p1, in1, p2);
      }
      if (!yoga2) {
        handlePillow(p2, in2);
        handlePlayerGrab(p2, in2, p1);
      }
    } else {
      // Free player keeps full pillow + grab loop while the other rides Tato
      const other = cat.rider === p1 ? p2 : p1;
      const otherIn = cat.rider === p1 ? in2 : in1;
      if (!yoga.has(other)) {
        handlePillow(other, otherIn);
        // Opponent is mounted — grab is N/A, but keep the call path identical
        handlePlayerGrab(other, otherIn, cat.rider);
      }
    }

    // Proximity / coaching hints
    updateContextHints();
  }

  playerGrab.update(dt);
  for (const pillow of pillows) pillow.update(dt);
  cat.avoid = { x: goalPos.x, z: goalPos.z, r: YOGA.circleRadius + 2 };
  const catSignal = cat.update(dt, catInput, [p1, p2], yoga.activePlayers());
  if (catSignal === 'kill') resolveCatKill();
  if (catSignal === 'giveup') toast('Tato calmed down…');
  if (catSignal === 'hunt') toast('Tato is stalking the yoga circle…');
  if (catSignal === 'pounce') resolveCatPounce();
  updateTerrainDeform(dt);
  world.step(dt);

  p1.postStep();
  p2.postStep();
  trackRagdollImpacts();

  if (!locked) {
    for (const pillow of pillows) {
      // Pillow hits Tato → gulp the rider, else the thrower's opponent
      if (tryPillowCatBonk(pillow)) continue;

      for (const pl of [p1, p2]) {
        if (pl.state === 'eaten') continue;
        if (!pillow.checkHit(pl)) continue;
        _d1.set(pillow.vel.x, 0, pillow.vel.z);
        if (_d1.lengthSq() < 1e-4) {
          const p = pl.body.position;
          _d1.set(p.x - pillow.pos.x, 0, p.z - pillow.pos.z);
        }
        pl.enterRagdoll(_d1.normalize());
        shake.add(0.7);
        burst.fire(pl.body.position.x, pl.body.position.y + 0.3, pl.body.position.z);
        toast('PILLOW SMASH!');
      }
    }

    // Flung / ragdolling player hits Tato → same eat rule
    for (const pl of [p1, p2]) {
      if (pl.state !== 'ragdoll') continue;
      const p = pl.body.position;
      if (!cat.isHitBy(p.x, p.y, p.z)) continue;
      // Credit the other player as attacker when you get yeeted into the cat
      const scorer = pl === p1 ? p2 : p1;
      if (strikeCat(scorer)) break;
    }

    resolveContest();
    resolveContact();
    checkCatMount();
    checkRingOut();
  }

  checkWin();

  if (locked) {
    if (rider.respawnIfLost()) shake.add(0.3);
  } else {
    p1.respawnIfLost();
    p2.respawnIfLost();
  }
}

// Places a mesh at (pivot + tilt·localOffset), so the whole locked stack rotates
// rigidly about a single ground pivot (the mount's feet).
function placeOnStack(mesh, localOffset, orient, opts = {}) {
  mesh.position.copy(localOffset).applyQuaternion(_qStack).add(_pivot);
  mesh.quaternion.copy(orient);
  const base = mesh.userData.baseScale ?? (mesh.userData.baseScale = mesh.scale.x || 1);
  if (opts.squeeze === false) {
    mesh.scale.setScalar(base);
    return;
  }
  const squeeze = 1 + Math.sin(elapsed * 7) * 0.02;
  mesh.scale.set(base * squeeze, base * (2 - squeeze), base * squeeze);
}

function updateLockedPose(dt) {
  leanCurrent.lerp(leanTarget, 1 - Math.exp(-TACKLE.leanResponse * dt));

  const yaw = Math.atan2(rider.facing.x, rider.facing.z);
  _qYaw.setFromAxisAngle(UP, yaw);

  const leanMag = Math.min(leanCurrent.length(), 1);
  _tiltAxis.set(leanCurrent.z, 0, -leanCurrent.x);
  if (_tiltAxis.lengthSq() < 1e-6) _tiltAxis.set(1, 0, 0);
  _tiltAxis.normalize();
  const leanAmp = TACKLE.maxLean * (fightTimer > 0 ? 1.15 : 1);
  _qLean.setFromAxisAngle(_tiltAxis, leanMag * leanAmp);
  _qStack.multiplyQuaternions(_qLean, _qYaw);

  const bp = rider.body.position;
  _pivot.set(bp.x, bp.y - PLAYER.radius, bp.z);

  const fx = rider.facing.x;
  const fz = rider.facing.z;
  const side = leanCurrent.x * fz - leanCurrent.z * fx;
  const headLean = THREE.MathUtils.clamp(side, -1, 1);

  // Mount: upright carrier
  _offset.set(0, 0, 0);
  placeOnStack(mount.mesh, _offset, _qStack, { squeeze: false });
  animateCharacter(mount.mesh, {
    pose: 'hugMount',
    struggling: fightTimer > 0 || wrestleMeter > TACKLE.wrestleNeed * 0.4,
    moving: false,
    grounded: true,
    speed: 0,
    dodging: false,
    dodgeT: 0,
    spinning: false,
    stagger: false,
    jumpUp: false,
    dt,
  });

  // Rider: seat pelvis on mid-back
  const hip = (rider.mesh.userData.hipY || 0.7) * (rider.mesh.userData.baseScale || 1);
  const seatY = (TACKLE.ridePelvisY ?? 1.08) - hip;
  _offset.set(TACKLE.rideSide || 0, seatY, -(TACKLE.rideBack ?? 0.26));
  placeOnStack(rider.mesh, _offset, _qStack, { squeeze: false });
  animateCharacter(rider.mesh, {
    pose: 'hugRide',
    headLean,
    headSteer: TACKLE.headSteer,
    clingPhase: elapsed,
    moving: false,
    grounded: false,
    speed: 0,
    dodging: false,
    dodgeT: 0,
    spinning: false,
    stagger: false,
    jumpUp: false,
    dt,
  });

  // Hands on their eyes, legs around their waist (world landmarks)
  poseHugCling(rider.mesh, mount.mesh);
}

function renderSync(dt) {
  if (locked) {
    updateLockedPose(dt);
  } else {
    p1.syncMesh();
    p2.syncMesh();
    playerGrab.syncCarriedMesh();
    cat.syncRiderMesh();
  }
  for (const pillow of pillows) pillow.syncMesh();
  updateIndicators();
  updateAimArrow();
}

function updateCamera(dt) {
  // Calm-light crossfade (lavender ambient + softer sun during yoga)
  calmT = THREE.MathUtils.clamp(calmT + (yoga.anyActive ? dt : -dt) / 1.4, 0, 1);
  sun.intensity = 1.5 - calmT * 0.45;
  calmAmbient.intensity = calmT * 0.5;

  if (yoga.anyActive) {
    // Third-person: low, close and steady behind the mats, facing the yogis
    const c = yoga.center;
    _v1.set(c.x, c.y + 3.3, c.z + 9.4); // south of the circle
    _v2.set(c.x, c.y + 1.15, c.z);
    if (!yogaCamInit) {
      yogaCamPos.copy(_v1);
      yogaCamLook.copy(_v2);
      yogaCamInit = true;
    }
    const k = 1 - Math.exp(-2.2 * dt);
    yogaCamPos.lerp(_v1, k);
    yogaCamLook.lerp(_v2, k);
    const off = shake.update(dt);
    yogaCam.position.copy(yogaCamPos).add(off);
    yogaCam.lookAt(yogaCamLook);
    activeCam = yogaCam;

    sun.position.set(c.x + 14, 28, c.z + 10);
    sun.target.position.copy(c);
    sun.target.updateMatrixWorld();
    return;
  }
  yogaCamInit = false;
  activeCam = camera;

  // Always frame BOTH players (meshes read true stack height while hugging)
  const a = p1.mesh.position;
  const b = p2.mesh.position;
  const focus = {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    z: (a.z + b.z) * 0.5,
  };
  camTarget.lerp(new THREE.Vector3(focus.x, focus.y, focus.z), 1 - Math.exp(-CAMERA.follow * dt));

  // Zoom out with separation (including vertical) so sky kicks stay on screen
  const sep = Math.hypot(a.x - b.x, (a.y - b.y) * 1.35, a.z - b.z);
  const want = THREE.MathUtils.clamp(
    CAMERA.viewSize + sep * (CAMERA.zoomPerMeter ?? 0.5),
    CAMERA.viewSizeMin ?? CAMERA.viewSize,
    CAMERA.viewSizeMax ?? CAMERA.viewSize * 1.8
  );
  camViewSize += (want - camViewSize) * (1 - Math.exp(-4.5 * dt));
  applyCamSize(camViewSize);

  const offset = shake.update(dt);
  camera.position.copy(camTarget).add(camOffset).add(offset);
  camera.lookAt(camTarget);

  sun.position.set(camTarget.x + 14, 28, camTarget.z + 10);
  sun.target.position.copy(camTarget);
  sun.target.updateMatrixWorld();
}

function updateStatus(dt = 1 / 60) {
  if (contextHintTimer > 0) contextHintTimer = Math.max(0, contextHintTimer - dt);
  else if (!locked && !cat.chasing && !cat.rider && !heldPillow(p1) && !heldPillow(p2) && !playerGrab.active) {
    contextHint = '';
  }

  const v1 = p1.body.velocity;
  const v2 = p2.body.velocity;
  const speed1 = Math.hypot(v1.x, v1.z);
  const speed2 = Math.hypot(v2.x, v2.z);

  let st;
  if (won) st = 'INNER PEACE';
  else if (yoga.anyActive) st = 'YOGA FLOW — breathe…';
  else if (locked) {
    st = fightTimer > 0
      ? 'FIGHT FOR CONTROL!'
      : `HUG  dodge ${breakDodgeTaps}/${TACKLE.breakDodgeTaps} · wrestle · jump kick`;
  } else if (cat.chasing) st = `TATO ANGRY  ${Math.max(0, cat.chaseTimer).toFixed(1)}s`;
  else if (cat.rider) st = `RIDING (${cat.rider === p1 ? 'P1' : 'P2'})`;
  else st = `P1 ${p1.state} · P2 ${p2.state}`;

  const slopeMark = (pl) => {
    if (pl.slopeAlong < -SLOPE.deadzone) return '▼';
    if (pl.slopeAlong > SLOPE.deadzone) return '▲';
    return '·';
  };
  let slope = 'flat';
  if (locked) slope = 'hug';
  else slope = `P1 ${slopeMark(p1)}  P2 ${slopeMark(p2)}`;

  let goalLine;
  if (yoga.anyActive) {
    goalLine = 'the circle holds you';
  } else {
    const near = Math.min(
      Math.hypot(p1.body.position.x - goalPos.x, p1.body.position.z - goalPos.z),
      Math.hypot(p2.body.position.x - goalPos.x, p2.body.position.z - goalPos.z)
    );
    goalLine = `→ YOGA CIRCLE ${near.toFixed(1)}m`;
  }
  const zenLine = `zen  P1 ${yoga.zen[0]}/${YOGA.zenToWin} · P2 ${yoga.zen[1]}/${YOGA.zenToWin}`;

  const hintLine = contextHint ? `\n› ${contextHint}` : '';
  const speedLine = locked
    ? `speed ${Math.hypot(rider.body.velocity.x, rider.body.velocity.z).toFixed(1)}  x${rider.speedMul.toFixed(2)}`
    : `P1 ${speed1.toFixed(1)}x${p1.speedMul.toFixed(2)}  P2 ${speed2.toFixed(1)}x${p2.speedMul.toFixed(2)}`;

  statusEl.textContent =
    `${st}\n` +
    `${zenLine}\n` +
    `${speedLine}\n` +
    `slope ${slope}\n` +
    `sumo ${ringScore[0]}-${ringScore[1]}\n` +
    goalLine +
    hintLine;
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (!gameStarted) {
    if (charSelect?.active) charSelect.update();
    return;
  }

  elapsed += dt;

  if (pressed.has('KeyR')) reset();

  accumulator += dt;
  let steps = 0;
  while (accumulator >= FIXED_STEP && steps < 5) {
    stepSimulation(FIXED_STEP);
    pressed.clear(); // edge-triggered input consumed by the first substep
    accumulator -= FIXED_STEP;
    steps++;
  }
  pressed.clear();

  renderSync(dt);

  goalRing.scale.setScalar(1 + Math.sin(elapsed * 1.6) * 0.04);
  goalGroup.rotation.y = elapsed * 0.25;
  // The yoga circle glows brightest while someone is flowing inside it
  if (yoga.anyActive && !won) {
    goalRing.material.opacity = 0.7 + Math.sin(elapsed * 2.2) * 0.2;
    goalBeam.material.opacity = 0.3;
  } else {
    goalRing.material.opacity = 0.45 + Math.sin(elapsed * 1.2) * 0.1;
    goalBeam.material.opacity = 0.14;
  }

  burst.update(dt);
  dodgePoof.update(dt);
  updateWindMeter();
  updateCamera(dt);
  updateStatus(dt);

  renderer.render(scene, activeCam);
}

// Hybrid scheduler: rAF when visible, setInterval watchdog when backgrounded so
// the sim never hard-freezes.
function tick() {
  const now = performance.now();
  if (now - last < 8) return;
  frame(now);
}
function rafLoop(now) {
  frame(now || performance.now());
  requestAnimationFrame(rafLoop);
}
requestAnimationFrame(rafLoop);
setInterval(tick, 20);

// ---------------------------------------------------- character select --

let gameStarted = false;
const uiRoot = document.getElementById('ui');

function beginMatch(style1, style2) {
  p1.setStyle(style1);
  p2.setStyle(style2);
  reset();
  gameStarted = true;
  renderer.domElement.style.opacity = '1';
  uiRoot?.classList.add('is-live');
  held.clear();
  pressed.clear();
}

const charSelect = createCharacterSelect({
  renderer,
  onConfirm: beginMatch,
});

// ---------------------------------------------------------- debug harness --

window.__cw = {
  yoga,
  sim: (seconds) => {
    const n = Math.round(seconds / FIXED_STEP);
    for (let i = 0; i < n; i++) {
      stepSimulation(FIXED_STEP);
      pressed.clear();
      elapsed += FIXED_STEP;
    }
    renderSync(FIXED_STEP);
    updateStatus(FIXED_STEP);
  },
  get state() {
    return {
      locked,
      won,
      hint: contextHint,
      fightTimer,
      wrestleMeter,
      riderIsP2: rider === p2,
      p1: { pos: p1.body.position, vel: p1.body.velocity, grounded: p1.grounded, state: p1.state, speedMul: p1.speedMul, slope: p1.slopeAlong, dodge: p1.dodgeInvuln },
      p2: { pos: p2.body.position, vel: p2.body.velocity, grounded: p2.grounded, state: p2.state, speedMul: p2.speedMul, slope: p2.slopeAlong, dodge: p2.dodgeInvuln },
      pillow: pillows.map((p) => ({
        state: p.state,
        pos: p.pos.toArray(),
        vel: p.vel.toArray(),
        omega: p.omega,
        orbit: p.orbit,
        heldByP1: p.holder === p1,
        heldByP2: p.holder === p2,
      })),
      grab: { active: playerGrab.active, omega: playerGrab.omega },
      ringScore: [...ringScore],
      catRider: cat.rider === p1 ? 1 : cat.rider === p2 ? 2 : 0,
      goalDist: Math.hypot((locked ? rider : p1).body.position.x - goalPos.x, (locked ? rider : p1).body.position.z - goalPos.z),
    };
  },
  press: (code) => { held.add(code); pressed.add(code); },
  release: (code) => held.delete(code),
  keys: { p1: p1.controls, p2: p2.controls },
  warpTo: (x, z, which = 1) => {
    const p = which === 2 ? p2 : p1;
    p.body.position.set(x, groundSample(x, z) + PLAYER.radius + 0.2, z);
    p.body.velocity.set(0, 0, 0);
  },
  setVel: (which, vx, vy, vz) => {
    const p = which === 2 ? p2 : p1;
    p.body.velocity.set(vx, vy, vz);
  },
  pillowAt: (x, z, which = 0) => pillows[which]?.restAt(x, z),
  /** Debug: bean Tato; chases nearest, or gulps if already in range. */
  tatoEat: (thrower = 1) => {
    const who = thrower === 2 ? p2 : p1;
    const pillow = pillows[0];
    pillow.state = 'thrown';
    pillow.thrownBy = who;
    pillow.justThrownBy = who;
    pillow.pos.set(cat.x, cat.hitCenter().y, cat.z);
    return tryPillowCatBonk(pillow);
  },
  tatoChase: () => ({
    chasing: cat.chasing,
    timer: cat.chaseTimer,
    target: cat.chaseTarget === p1 ? 1 : cat.chaseTarget === p2 ? 2 : 0,
    eating: cat.eating === p1 ? 1 : cat.eating === p2 ? 2 : 0,
  }),
  groundAt: (x, z) => groundSample(x, z),
  aim: () => ({
    arcVisible: aimArc.visible,
    headVisible: aimHead.visible,
    headPos: aimHead.position.toArray(),
    headHeading: (() => {
      const d = new THREE.Vector3(0, 1, 0).applyQuaternion(aimHead.quaternion);
      return Math.atan2(d.x, d.z);
    })(),
    arcVerts: aimArc.geometry.attributes.position ? aimArc.geometry.attributes.position.count : 0,
  }),
  reset,
  /** Skip character select (debug / tests). */
  startMatch: (s1 = 'man', s2 = 'woman') => {
    if (gameStarted) return false;
    if (charSelect?.active) charSelect.dispose();
    beginMatch(s1, s2);
    return true;
  },
  forceHug: (riderIsP2 = false) => {
    if (locked) return false;
    const r = riderIsP2 ? p2 : p1;
    const m = riderIsP2 ? p1 : p2;
    // Center of bed; face +Z toward the camera (+X+Z) so eye-cover reads
    const x = 0;
    const z = 0;
    r.body.position.set(x, groundSample(x, z - 0.2) + PLAYER.radius + 0.35, z - 0.2);
    m.body.position.set(x, groundSample(x, z + 0.15) + PLAYER.radius, z + 0.15);
    r.body.velocity.set(0, 0, 0);
    m.body.velocity.set(0, 0, 0);
    r.grounded = false;
    lockPair(r, m, 'tackle');
    r.facing.set(0, 0, 1);
    m.facing.set(0, 0, 1);
    renderSync(FIXED_STEP);
    return true;
  },
  clingDebug: () => {
    if (!locked || !rider || !mount) return null;
    const rd = rider.mesh.userData;
    return {
      handsOnFace: rd.hugHandL?.parent === mount.mesh.userData.head && !!rd.hugHandL?.visible,
      riderPos: rider.mesh.position.toArray().map((n) => +n.toFixed(2)),
      mountPos: mount.mesh.position.toArray().map((n) => +n.toFixed(2)),
      seatY: (TACKLE.ridePelvisY ?? 1.08) - (rd.hipY || 0.7) * (rd.baseScale || 1),
    };
  },
  zoom: (size = 7) => {
    camViewSize = size;
    applyCamSize(size);
    return size;
  },
  poses: () => ({
    p1: { pos: p1.mesh.position.toArray(), rot: p1.mesh.rotation.toArray().slice(0, 3) },
    p2: { pos: p2.mesh.position.toArray(), rot: p2.mesh.rotation.toArray().slice(0, 3) },
    lean: leanCurrent.toArray(),
    pillows: pillows.map((p) => p.mesh.position.toArray()),
  }),
  chars: () => {
    const sizeOf = (obj) => {
      const b = new THREE.Box3().setFromObject(obj);
      const s = new THREE.Vector3();
      b.getSize(s);
      return s.toArray();
    };
    const limb = (obj) => ({
      pos: obj.position.toArray(),
      rot: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
      upper: obj.userData.upper ? [obj.userData.upper.rotation.x, obj.userData.upper.rotation.y, obj.userData.upper.rotation.z] : null,
      lower: obj.userData.lower ? [obj.userData.lower.rotation.x, obj.userData.lower.rotation.y, obj.userData.lower.rotation.z] : null,
    });
    return {
      p1: {
        style: p1.style,
        armL: limb(p1.mesh.userData.armL),
        armR: limb(p1.mesh.userData.armR),
        legL: limb(p1.mesh.userData.legL),
        legR: limb(p1.mesh.userData.legR),
        torso: [p1.mesh.userData.torso.rotation.x, p1.mesh.userData.torso.rotation.y, p1.mesh.userData.torso.rotation.z],
        head: p1.mesh.userData.head.position.toArray(),
      },
      p2: {
        style: p2.style,
        armL: limb(p2.mesh.userData.armL),
        torso: [p2.mesh.userData.torso.rotation.x, p2.mesh.userData.torso.rotation.y, p2.mesh.userData.torso.rotation.z],
      },
      locked,
      riderIsP1: rider === p1,
    };
  },
};
