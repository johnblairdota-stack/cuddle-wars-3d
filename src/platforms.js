import * as THREE from 'three';
import { COLORS, BED, PLATFORMS } from './config.js';

/**
 * Floating loft platforms — randomized each match. Landing pads for sky-kick
 * launches and calm little perches. Walkable via groundSample (same path as
 * resting pillows).
 */

const HALF_W = BED.width / 2;
const HALF_D = BED.depth / 2;

/** Deterministic-enough scatter: random spots with spacing + rim margin. */
function scatterSpots(count) {
  const spots = [];
  let guard = 0;
  while (spots.length < count && guard++ < 400) {
    const x = (Math.random() * 2 - 1) * (HALF_W - PLATFORMS.margin);
    const z = (Math.random() * 2 - 1) * (HALF_D - PLATFORMS.margin);
    if (Math.hypot(x, z) < 5.5) continue; // keep the centre open for the circle
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < PLATFORMS.minGap)) continue;
    spots.push({
      x,
      z,
      topY: PLATFORMS.minY + Math.random() * (PLATFORMS.maxY - PLATFORMS.minY),
      w: 3.6 + Math.random() * 1.6,
      d: 2.7 + Math.random() * 1.1,
    });
  }
  return spots;
}

function buildPlatform(spec) {
  const group = new THREE.Group();
  const th = 0.38;
  const wood = mat(COLORS.bedFrame);
  const cushion = mat(0xc47890);
  const cushionDark = mat(0x9a4f6a);
  const rope = mat(COLORS.rope);
  const { x, z, topY, w, d } = spec;

  const deck = mesh(new THREE.BoxGeometry(w, th, d), wood);
  deck.position.set(x, topY - th * 0.5, z);
  deck.receiveShadow = true;
  group.add(deck);

  const pad = mesh(new THREE.BoxGeometry(w - 0.35, 0.18, d - 0.35), cushion);
  pad.position.set(x, topY + 0.05, z);
  pad.receiveShadow = true;
  group.add(pad);

  const lip = mesh(new THREE.BoxGeometry(w - 0.15, 0.1, d - 0.15), cushionDark);
  lip.position.set(x, topY + 0.14, z);
  group.add(lip);

  // Rope fringe hanging under the corners — floaty lantern vibe
  const postH = 1.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = x + sx * (w * 0.42);
      const pz = z + sz * (d * 0.42);
      const post = mesh(new THREE.BoxGeometry(0.14, postH, 0.14), wood);
      post.position.set(px, topY - th - postH * 0.5, pz);
      group.add(post);
      const cord = mesh(new THREE.BoxGeometry(0.05, 0.55, 0.05), rope);
      cord.position.set(px, topY - th - postH - 0.2, pz);
      group.add(cord);
    }
  }

  // Soft glow disc under the platform so it reads from the bed
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.55, 32),
    new THREE.MeshBasicMaterial({
      color: COLORS.goal,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(x, 2.05, z);
  group.add(marker);

  return group;
}

/**
 * @returns {{ mesh: THREE.Group, groundTopAt: (x:number,z:number)=>number, spots: Array }}
 */
export function createPlatforms(scene, count = PLATFORMS.count) {
  const group = new THREE.Group();
  group.name = 'loftPlatforms';
  const spots = scatterSpots(count);
  for (const spec of spots) group.add(buildPlatform(spec));
  scene.add(group);

  function groundTopAt(x, z) {
    let top = -Infinity;
    for (const s of spots) {
      if (Math.abs(x - s.x) > s.w * 0.5 || Math.abs(z - s.z) > s.d * 0.5) continue;
      top = Math.max(top, s.topY + 0.14); // walkable top includes the soft pad
    }
    return top;
  }

  return { mesh: group, groundTopAt, spots };
}

function mat(hex) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
}

function mesh(geo, material) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  return m;
}
