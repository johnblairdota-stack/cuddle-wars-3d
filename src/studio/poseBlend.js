import * as THREE from 'three';
import { animateLobby } from '../character.js';

/**
 * Pose-to-pose flow for yoga sessions. Instead of snapping between static
 * holds, the character eases out of the last pose and settles into the next
 * one across the wind-up, routed through a logical waypoint the way a real
 * vinyasa moves:
 *
 *   standing → standing : through a tall neutral breath (mountain-ish)
 *   standing ↔ ground   : through a Forward Fold (folding down / rolling up)
 *   ground → ground     : through Cat/Cow tabletop
 *
 * Blending works by evaluating both procedural poses on the skeleton and
 * slerping every joint, so it composes with the poses' built-in breathing.
 */

export const GROUND_POSES = new Set([
  'yogaCobra', 'yogaUpDog', 'yogaDownDog', 'yogaCatCow', 'yogaChild',
  'yogaPlank', 'yogaSidePlank', 'yogaLocust', 'yogaBridge', 'yogaBoat',
  'yogaPigeon', 'yogaCamel', 'yogaCrow', 'yogaHappyBaby', 'yogaSeatedTwist',
]);

export function midPose(from, to) {
  const fg = GROUND_POSES.has(from);
  const tg = GROUND_POSES.has(to);
  if (fg && tg) return 'yogaCatCow';
  if (fg !== tg) return 'yogaFold';
  return 'idleBreathe';
}

function nodesOf(root) {
  const d = root.userData;
  if (d._flowNodes) return d._flowNodes;
  const nodes = [d.hips, d.spine, d.torso, d.neck, d.head, d.armL, d.armR, d.legL, d.legR].filter(Boolean);
  for (const limb of [d.armL, d.armR, d.legL, d.legR]) {
    for (const k of ['upper', 'lower', 'wrist', 'ankle']) {
      if (limb?.userData?.[k]) nodes.push(limb.userData[k]);
    }
  }
  d._flowNodes = nodes;
  d._flowStore = {
    a: nodes.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })),
    b: nodes.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })),
  };
  return nodes;
}

function capture(nodes, store) {
  for (let i = 0; i < nodes.length; i++) {
    store[i].p.copy(nodes[i].position);
    store[i].q.copy(nodes[i].quaternion);
  }
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function blend(root, dt, a, b, t, tempo) {
  const nodes = nodesOf(root);
  const store = root.userData._flowStore;
  animateLobby(root, { dt, dance: a, tempo });
  capture(nodes, store.a);
  animateLobby(root, { dt: 0, dance: b, tempo });
  capture(nodes, store.b);
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].position.lerpVectors(store.a[i].p, store.b[i].p, t);
    nodes[i].quaternion.copy(store.a[i].q).slerp(store.b[i].q, t);
  }
}

/**
 * @param t 0..1 progress through the wind-up (1 = settled in `to`).
 * Early presses and misses push the beat later, so t naturally eases the
 * character back out and lets them re-approach the pose.
 */
export function applyYogaFlow(root, { dt, from, to, t, tempo = 0.85 }) {
  if (!from || from === to || t >= 1) {
    animateLobby(root, { dt, dance: to, tempo });
    return;
  }
  const mid = midPose(from, to);
  if (mid === from || mid === to) {
    blend(root, dt, from, to, smooth(t), tempo);
  } else if (t < 0.45) {
    blend(root, dt, from, mid, smooth(t / 0.45), tempo);
  } else {
    blend(root, dt, mid, to, smooth((t - 0.45) / 0.55), tempo);
  }
}
