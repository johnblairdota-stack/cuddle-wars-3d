import * as THREE from 'three';
import { STUDIO } from './level.js';

/**
 * The world beyond the windows: a little main street north of the clinic —
 * sidewalks, storefront neighbours, trees, streetlamps, cars rolling past and
 * pedestrians out for a stroll. Pure set dressing, animated in update(dt).
 */

const ROAD_Z = -12.5; // road centreline (north of the studio wall at z=-6)
const ROAD_HALF = 2.6;
const SPAN = 46; // cars/pedestrians loop across x ∈ [-SPAN, SPAN]

function lam(hex) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
}

function box(w, h, d, hex, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(hex));
  m.position.set(x, y, z);
  return m;
}

function signTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = '700 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildShop({ x, w, h, bodyHex, awningHex, name, signBg, signFg }) {
  const s = new THREE.Group();
  s.position.set(x, 0, -18.5);
  s.add(box(w, h, 6, bodyHex, 0, h / 2, 0));
  // shopfront glass
  const glass = box(w - 1.2, 1.7, 0.1, 0x9fc4cf, 0, 1.05, 3.02);
  s.add(glass);
  // awning
  const awning = box(w - 0.6, 0.14, 1.4, awningHex, 0, 2.35, 3.5);
  awning.rotation.x = 0.28;
  s.add(awning);
  // sign
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 1.0, 0.72),
    new THREE.MeshBasicMaterial({ map: signTexture(name, signBg, signFg) })
  );
  sign.position.set(0, 2.95, 3.06);
  s.add(sign);
  // door
  s.add(box(0.9, 1.9, 0.12, 0x6f5138, w / 2 - 1.1, 0.95, 3.04));
  return s;
}

function buildCar(hex) {
  const c = new THREE.Group();
  const body = box(2.3, 0.55, 1.1, hex, 0, 0.55, 0);
  body.castShadow = true;
  c.add(body);
  c.add(box(1.2, 0.45, 1.0, 0xd7e5ea, -0.15, 1.03, 0));
  for (const [wx, wz] of [[-0.75, 0.55], [0.75, 0.55], [-0.75, -0.55], [0.75, -0.55]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.18, 10), lam(0x2b2b2e));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.26, wz);
    c.add(wheel);
  }
  return c;
}

function buildWalker(hex) {
  const w = new THREE.Group();
  const bod = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 3, 6), lam(hex));
  bod.position.y = 0.62;
  w.add(bod);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lam(0xd6a37e));
  head.position.y = 1.12;
  w.add(head);
  return w;
}

function buildTree(x, z, s = 1) {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  const trunk = box(0.22 * s, 1.1 * s, 0.22 * s, 0x6f5138, 0, 0.55 * s, 0);
  trunk.castShadow = true;
  t.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85 * s, 0), lam(0x4f7a45));
  crown.position.y = 1.6 * s;
  crown.castShadow = true;
  t.add(crown);
  return t;
}

function buildLamp(x, z) {
  const l = new THREE.Group();
  l.position.set(x, 0, z);
  l.add(box(0.09, 3.0, 0.09, 0x3d4038, 0, 1.5, 0));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6ad }));
  bulb.position.y = 3.02;
  l.add(bulb);
  return l;
}

export function buildOutside(scene) {
  const g = new THREE.Group();
  const HD = STUDIO.d / 2;

  // sky + distance haze
  scene.background = new THREE.Color(0xcfe0d8);
  scene.fog = new THREE.Fog(0xcfe0d8, 34, 85);

  // ground: lawn everywhere, then paving
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), lam(0x8aa86e));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.05;
  lawn.receiveShadow = true;
  g.add(lawn);

  // road + lane line
  const road = box(SPAN * 2 + 14, 0.04, ROAD_HALF * 2, 0x55565c, 0, -0.02, ROAD_Z);
  road.receiveShadow = true;
  g.add(road);
  for (let x = -SPAN; x < SPAN; x += 3.2) {
    g.add(box(1.5, 0.045, 0.12, 0xd9d4c2, x, -0.008, ROAD_Z));
  }
  // sidewalks (near side runs along the studio's north windows)
  g.add(box(SPAN * 2 + 14, 0.06, 1.7, 0xbdb4a2, 0, -0.01, ROAD_Z + ROAD_HALF + 0.9));
  g.add(box(SPAN * 2 + 14, 0.06, 1.7, 0xbdb4a2, 0, -0.01, ROAD_Z - ROAD_HALF - 0.9));
  // path from our door around the building (south side)
  g.add(box(2.2, 0.05, 6, 0xbdb4a2, 0, -0.01, HD + 3.2));

  // storefront neighbours across the road
  const shops = [
    { x: -12, w: 7, h: 3.6, bodyHex: 0xc9a06d, awningHex: 0xa85535, name: 'BAKERY', signBg: '#7a4a26', signFg: '#f6e7c8' },
    { x: -4, w: 6.5, h: 4.2, bodyHex: 0x97a8b4, awningHex: 0x51616d, name: 'BOOKS', signBg: '#33424d', signFg: '#e8eef2' },
    { x: 3.5, w: 6, h: 3.4, bodyHex: 0xd8b8ad, awningHex: 0xb0655a, name: 'CAFE', signBg: '#8c4a40', signFg: '#f8e9dd' },
    { x: 11, w: 7, h: 3.9, bodyHex: 0xa9b892, awningHex: 0x5e7a58, name: 'FLOWERS', signBg: '#44583f', signFg: '#eef3e4' },
  ];
  for (const s of shops) g.add(buildShop(s));
  // taller block further back for skyline depth
  g.add(box(9, 7.5, 7, 0xb3a48e, -22, 3.75, -24));
  g.add(box(8, 6, 7, 0x9d8f7e, 21, 3, -23));
  g.add(box(10, 5, 8, 0xc0b39a, 34, 2.5, -20));

  // our own building's outside shell: low hedges + trees so the studio has a kerb presence
  for (const hx of [-6, 6]) g.add(box(3.4, 0.6, 0.6, 0x5e7a58, hx, 0.3, -HD - 0.6));
  g.add(buildTree(-11, -8.6, 1.1));
  g.add(buildTree(10.5, -8.2, 0.9));
  g.add(buildTree(-15, 4, 1.3));
  g.add(buildTree(14, 6, 1.2));
  g.add(buildLamp(-5.5, ROAD_Z + ROAD_HALF + 1.6));
  g.add(buildLamp(5.5, ROAD_Z + ROAD_HALF + 1.6));

  // ---- moving life ----
  const cars = [
    { mesh: buildCar(0xc96f4a), x: -20, speed: 7.5, z: ROAD_Z + 1.2, dir: 1 },
    { mesh: buildCar(0x6f8fb0), x: 14, speed: 6.2, z: ROAD_Z + 1.2, dir: 1 },
    { mesh: buildCar(0x8fb98b), x: 5, speed: 8.4, z: ROAD_Z - 1.2, dir: -1 },
    { mesh: buildCar(0xd9c05e), x: -30, speed: 5.6, z: ROAD_Z - 1.2, dir: -1 },
  ];
  for (const c of cars) {
    c.mesh.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(c.mesh);
  }

  const walkers = [
    { mesh: buildWalker(0xb0655a), x: -8, speed: 1.4, z: ROAD_Z + ROAD_HALF + 0.9, dir: 1, phase: 0 },
    { mesh: buildWalker(0x51616d), x: 12, speed: 1.1, z: ROAD_Z + ROAD_HALF + 0.9, dir: -1, phase: 2 },
    { mesh: buildWalker(0x5e7a58), x: -20, speed: 1.6, z: ROAD_Z - ROAD_HALF - 0.9, dir: 1, phase: 4 },
    { mesh: buildWalker(0xc9a06d), x: 24, speed: 1.25, z: ROAD_Z - ROAD_HALF - 0.9, dir: -1, phase: 1 },
  ];
  for (const w of walkers) {
    w.mesh.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(w.mesh);
  }

  scene.add(g);

  function update(dt) {
    for (const c of cars) {
      c.x += c.speed * c.dir * dt;
      if (c.x > SPAN) c.x = -SPAN;
      if (c.x < -SPAN) c.x = SPAN;
      c.mesh.position.set(c.x, 0, c.z);
    }
    for (const w of walkers) {
      w.phase += dt;
      w.x += w.speed * w.dir * dt;
      if (w.x > SPAN) w.x = -SPAN;
      if (w.x < -SPAN) w.x = SPAN;
      w.mesh.position.set(w.x, Math.abs(Math.sin(w.phase * 5)) * 0.04, w.z);
      w.mesh.rotation.z = Math.sin(w.phase * 5) * 0.05;
    }
  }

  return { group: g, update };
}
