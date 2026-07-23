import * as THREE from 'three';
import { STUDIO } from './level.js';

/**
 * The house cat. Naps on her bed by reception; while a yoga class is running
 * she occasionally decides that mat is HER mat, pads over, and claims it —
 * breaking the flow. Then naps on it, unrepentant, and eventually returns.
 */

// A full flow runs ~30s, so the fuse must usually let one finish clean —
// the cat is comedy seasoning, not a wall.
const STROLL_SPEED = 1.5;
const FUSE_MIN = 45;
const FUSE_MAX = 95;
const CLAIM_NAP = 6;
const COOLDOWN = 45;

function lam(hex) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
}

function buildCat() {
  const g = new THREE.Group();
  const fur = lam(0xd08a4f);
  const cream = lam(0xf1e4cd);
  const dark = lam(0x8a5a2e);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.3, 3, 6), fur);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.2;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.3, 0.3);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.2), fur);
  skull.castShadow = true;
  head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 3), fur);
    ear.position.set(s * 0.08, 0.14, -0.01);
    head.add(ear);
  }
  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.07), cream);
  muzzle.position.set(0, -0.04, 0.12);
  head.add(muzzle);

  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.3, 2, 5), dark);
  tail.position.set(0, 0.28, -0.3);
  tail.rotation.x = 0.9;
  g.add(tail);

  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), fur);
    leg.position.set(sx * 0.1, 0.08, sz * 0.16);
    g.add(leg);
  }

  g.userData = { head, tail, body };
  return g;
}

export class StudioCat {
  constructor(scene) {
    this.mesh = buildCat();
    scene.add(this.mesh);
    this.x = STUDIO.catBed.x;
    this.z = STUDIO.catBed.z;
    this.yaw = -Math.PI / 2;
    this.mode = 'nap'; // nap | stalk | claim | return
    this.fuse = 0;
    this.cooldown = 10;
    this.napUntil = 0;
    this.targetMat = -1;
    this.phase = Math.random() * 10;
  }

  /**
   * Host-only brain. yogaSnap: sessions.yoga snapshot array.
   * @returns {number} mat index to interrupt this frame, or -1
   */
  update(dt, yogaSnap, now) {
    this.phase += dt;
    let interruptMat = -1;
    this.cooldown = Math.max(0, this.cooldown - dt);

    const activeMats = [];
    for (let m = 0; m < yogaSnap.length; m++) if (yogaSnap[m]) activeMats.push(m);

    if (this.mode === 'nap') {
      if (activeMats.length && this.cooldown <= 0) {
        if (this.fuse <= 0) this.fuse = FUSE_MIN + Math.random() * (FUSE_MAX - FUSE_MIN);
        this.fuse -= dt;
        if (this.fuse <= 0) {
          this.targetMat = activeMats[Math.floor(Math.random() * activeMats.length)];
          this.mode = 'stalk';
        }
      } else {
        this.fuse = 0;
      }
    } else if (this.mode === 'stalk') {
      // Target class may have ended mid-stroll — go home
      if (!yogaSnap[this.targetMat]) {
        this.mode = 'return';
      } else {
        const mat = STUDIO.mats[this.targetMat];
        if (this.walkToward(mat.x, mat.z, dt)) {
          interruptMat = this.targetMat;
          this.mode = 'claim';
          this.napUntil = now + CLAIM_NAP;
          this.cooldown = COOLDOWN;
        }
      }
    } else if (this.mode === 'claim') {
      if (now >= this.napUntil) this.mode = 'return';
    } else if (this.mode === 'return') {
      if (this.walkToward(STUDIO.catBed.x, STUDIO.catBed.z, dt)) this.mode = 'nap';
    }

    this.pose(dt);
    return interruptMat;
  }

  walkToward(tx, tz, dt) {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    this.x += (dx / d) * STROLL_SPEED * dt;
    this.z += (dz / d) * STROLL_SPEED * dt;
    this.yaw = Math.atan2(dx, dz);
    return false;
  }

  /** Shared visual pose (host + guest both call after position is known). */
  pose(dt) {
    const d = this.mesh.userData;
    const walking = this.mode === 'stalk' || this.mode === 'return';
    this.mesh.position.set(this.x, walking ? Math.abs(Math.sin(this.phase * 9)) * 0.03 : 0, this.z);
    this.mesh.rotation.y = this.yaw;
    const napping = this.mode === 'nap' || this.mode === 'claim';
    this.mesh.scale.y = napping ? 0.75 : 1;
    if (d.tail) d.tail.rotation.z = Math.sin(this.phase * (walking ? 6 : 1.4)) * (walking ? 0.5 : 0.22);
    if (d.head) d.head.rotation.x = napping ? 0.35 : Math.sin(this.phase * 0.8) * 0.08;
  }

  applySnap(s) {
    this.x = s.x;
    this.z = s.z;
    this.yaw = s.yaw;
    this.mode = s.mode;
  }

  snapshot() {
    return { x: +this.x.toFixed(3), z: +this.z.toFixed(3), yaw: +this.yaw.toFixed(3), mode: this.mode };
  }
}
