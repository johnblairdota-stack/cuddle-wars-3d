import * as THREE from 'three';
import { PILLOW, BED, COLORS } from './config.js';
import { heightAt } from './terrain.js';

const [SX, SY, SZ] = PILLOW.size;
const HALF = new THREE.Vector3(SX / 2, SY / 2, SZ / 2);
const HALF_W = BED.width / 2;
const HALF_D = BED.depth / 2;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Soft-looking pillow: puffy body + seam + dimple, not a hard crate. */
function buildMesh() {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshLambertMaterial({ color: COLORS.pillow, flatShading: true });
  const seamMat = new THREE.MeshLambertMaterial({ color: COLORS.pillowSeam, flatShading: true });

  // Slightly rounded silhouette via stretched sphere + flattened box blend
  const body = new THREE.Mesh(new THREE.BoxGeometry(SX * 0.92, SY * 0.85, SZ * 0.92, 3, 2, 3), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Soft overstuffed bulge
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), bodyMat);
  puff.scale.set(SX * 0.72, SY * 0.95, SZ * 0.72);
  puff.castShadow = true;
  group.add(puff);

  // Seam band
  const seam = new THREE.Mesh(new THREE.BoxGeometry(SX * 1.02, SY * 0.28, SZ * 1.02), seamMat);
  group.add(seam);

  // Corner tufts so it reads handmade
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.18, 5, 4), seamMat);
      tuft.position.set(sx * SX * 0.42, -SY * 0.05, sz * SZ * 0.42);
      tuft.scale.set(1.3, 0.7, 1.3);
      group.add(tuft);
    }
  }

  group.userData.body = body;
  group.userData.puff = puff;
  return group;
}

export class Pillow {
  constructor(scene) {
    this.mesh = buildMesh();
    scene.add(this.mesh);

    this.state = 'resting'; // 'resting' | 'held' | 'thrown'
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.baseY = 0;

    this.holder = null;

    this.spinInput = 0;
    this.omega = 0;
    this.orbit = 0;

    this.contestBy = null;
    this.contestTimer = 0;

    this.tumbleAxis = new THREE.Vector3(1, 0, 0);
    this.tumbleAngle = 0;
    this.tumbleSpeed = 0;

    this.hitThisThrow = new Set();
    this.safeUntil = 0;
    this.thrownBy = null;
    this.justThrownBy = null;
    /** Who last threw this pillow — sticks around after rest so Tato bonks still credit. */
    this.angerCredit = null;
    this.angerCreditUntil = 0;
    this.onHeavyLand = null;
    this.onRest = null;

    // Soft-body feel
    this.squash = PILLOW.restSquash;
    this.jiggle = 0;
    this.bounceCount = 0;
    this.airTime = 0;
  }

  restAt(x, z, yaw = this.yaw) {
    this.baseY = heightAt(x, z);
    this.pos.set(x, this.baseY + SY / 2, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.state = 'resting';
    this.holder = null;
    this.tumbleAngle = 0;
    this.tumbleSpeed = 0;
    this.omega = 0;
    this.spinInput = 0;
    this.contestBy = null;
    this.contestTimer = 0;
    this.bounceCount = 0;
    this.airTime = 0;
    this.squash = Math.max(this.squash, PILLOW.restSquash);
    this.justThrownBy = this.thrownBy || this.justThrownBy;
    this.thrownBy = null;
    if (this.justThrownBy) {
      this.angerCredit = this.justThrownBy;
      this.angerCreditUntil = performance.now() + 2800;
    }
    if (this.onRest) this.onRest(x, z, SX / 2, SZ / 2);
  }

  groundTopAt(x, z) {
    if (this.state !== 'resting') return -Infinity;
    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const lx = (x - this.pos.x) * c - (z - this.pos.z) * s;
    const lz = (x - this.pos.x) * s + (z - this.pos.z) * c;
    // Squashed resting height
    const h = SY * (1 - this.squash * 0.85);
    if (Math.abs(lx) <= HALF.x && Math.abs(lz) <= HALF.z) return this.baseY + h;
    return -Infinity;
  }

  inGrabRange(player) {
    const p = player.body.position;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) <= PILLOW.grabRange;
  }

  canGrab(player) {
    return this.state === 'resting' && this.inGrabRange(player);
  }

  grab(player) {
    this.state = 'held';
    this.holder = player;
    this.omega = 0;
    this.spinInput = 0;
    this.contestBy = null;
    this.contestTimer = 0;
    this.squash = PILLOW.restSquash * 0.5;
    this.jiggle = 0.35;
    this.orbit = Math.atan2(player.facing.x, player.facing.z);
  }

  startContest(player) {
    if (this.state !== 'held' || this.holder === player || this.contestBy) return;
    this.contestBy = player;
    this.contestTimer = PILLOW.contestTime;
  }

  contestReady() {
    return this.contestBy && this.contestTimer <= 0;
  }

  tangentDir() {
    const sign = Math.sign(this.omega) || 1;
    return { x: Math.cos(this.orbit) * sign, z: -Math.sin(this.orbit) * sign };
  }

  transferTo(player) {
    this.holder = player;
    this.contestBy = null;
    this.contestTimer = 0;
    this.spinInput = 0;
    this.jiggle = 0.5;
  }

  previewRelease() {
    const radius = PILLOW.tether + PILLOW.reach;
    const omega = this.omega;
    const willDrop = Math.abs(omega) < PILLOW.minThrowOmega;
    const speed = Math.abs(omega) * radius * PILLOW.throwGain;
    const sign = Math.sign(omega) || 1;
    const tx = Math.cos(this.orbit) * sign;
    const tz = -Math.sin(this.orbit) * sign;
    const hv = this.holder ? this.holder.body.velocity : { x: 0, z: 0 };
    return {
      willDrop,
      speed,
      vx: tx * speed + hv.x * 0.3,
      vy: PILLOW.throwUp,
      vz: tz * speed + hv.z * 0.3,
      tx,
      tz,
    };
  }

  throwIt() {
    if (this.state !== 'held') return 0;
    const preview = this.previewRelease();

    if (preview.willDrop) {
      return this.dropHeld();
    }

    const thrower = this.holder;
    this.vel.set(preview.vx, preview.vy, preview.vz);
    this.tumbleAxis.set(preview.tz, 0, -preview.tx).normalize();
    this.tumbleSpeed = Math.abs(this.omega) * PILLOW.tumbleGain + 4;
    this.tumbleAngle = 0;
    this.bounceCount = 0;
    this.airTime = 0;
    this.squash = 0.02;
    this.jiggle = 0.25;

    // Push the slab out of the grip zone so the first frames can't self-bonk
    this.pos.x += preview.tx * PILLOW.throwClearance;
    this.pos.z += preview.tz * PILLOW.throwClearance;

    this.state = 'thrown';
    this.thrownBy = thrower;
    this.justThrownBy = thrower;
    this.angerCredit = thrower;
    this.angerCreditUntil = performance.now() + 2800;
    this.safeUntil = PILLOW.throwSafeTime;
    if (thrower) {
      thrower.spinFrac = 0;
      thrower.spinSign = 1;
    }
    this.holder = null;
    this.contestBy = null;
    this.contestTimer = 0;
    this.hitThisThrow.clear();
    // Thrower can never be hit by their own throw
    if (thrower) this.hitThisThrow.add(thrower);
    return preview.speed;
  }

  dropHeld() {
    if (this.state !== 'held' || !this.holder) return 0;
    const holder = this.holder;
    const h = holder.body.position;
    const fx = holder.facing.x;
    const fz = holder.facing.z;
    holder.spinFrac = 0;
    holder.spinSign = 1;
    this.restAt(h.x + fx * 0.9, h.z + fz * 0.9, this.orbit);
    this.safeUntil = PILLOW.dropHitGrace;
    this.squash = PILLOW.restSquash + 0.06;
    this.jiggle = 0.4;
    return 0;
  }

  update(dt) {
    if (this.safeUntil > 0) this.safeUntil -= dt;
    this.updateSquash(dt);

    if (this.state === 'held') this.updateWinding(dt);
    else if (this.state === 'thrown') this.updateThrown(dt);
    else this.updateResting(dt);
  }

  updateSquash(dt) {
    const target = this.state === 'resting' ? PILLOW.restSquash : 0;
    // Spring toward target; impact sets squash high separately
    if (this.squash > target) {
      this.squash = Math.max(target, this.squash - PILLOW.squashRecover * dt * (this.squash - target + 0.15));
    } else {
      this.squash += (target - this.squash) * Math.min(1, 4 * dt);
    }
    if (this.jiggle > 0) {
      this.jiggle = Math.max(0, this.jiggle - PILLOW.jiggleDecay * dt);
    }
  }

  updateResting(dt) {
    // Keep glued to deforming terrain (dents under it settle slowly)
    this.baseY = heightAt(this.pos.x, this.pos.z);
    const h = SY * (1 - this.squash * 0.85);
    this.pos.y = this.baseY + h * 0.5;
    void dt;
  }

  updateWinding(dt) {
    if (this.contestBy) this.contestTimer -= dt;

    this.omega += this.spinInput * PILLOW.spinAccel * dt;
    if (this.spinInput === 0) this.omega *= Math.exp(-PILLOW.spinDrag * dt);
    this.omega = clamp(this.omega, -PILLOW.omegaMax, PILLOW.omegaMax);
    this.orbit += this.omega * dt;

    const h = this.holder.body.position;
    const radius = PILLOW.tether + PILLOW.reach;
    const rx = Math.sin(this.orbit);
    const rz = Math.cos(this.orbit);
    const rise = Math.min(PILLOW.riseMax, Math.abs(this.omega) * PILLOW.riseGain);
    // Centrifugal stretch — pillow pulls outward and flattens a bit when spinning hard
    const spinFrac = Math.abs(this.omega) / PILLOW.omegaMax;
    this.squash = PILLOW.restSquash * (1 - spinFrac * 0.6) + spinFrac * 0.04;

    this.pos.set(
      h.x + rx * radius,
      h.y + PILLOW.anchorHeight - PILLOW.sag + rise,
      h.z + rz * radius
    );
    this.yaw = this.orbit;
    this.holder.facing.set(rx, 0, rz).normalize();
    // Drive the lean-away wind-up pose from real spin speed
    this.holder.spinFrac = spinFrac;
    this.holder.spinSign = Math.sign(this.omega) || 1;
  }

  updateThrown(dt) {
    this.airTime += dt;

    // Soft air resistance — pillows don't fly like bricks
    const drag = Math.exp(-PILLOW.airDrag * dt);
    this.vel.x *= drag;
    this.vel.z *= drag;
    this.vel.y += PILLOW.gravity * dt;
    // Mild flutter
    this.vel.x += Math.sin(this.airTime * 9.5) * 0.35 * dt;
    this.vel.z += Math.cos(this.airTime * 7.2) * 0.35 * dt;

    this.pos.addScaledVector(this.vel, dt);
    this.tumbleAngle += this.tumbleSpeed * dt;

    // In-air stretch along travel
    const spd = Math.hypot(this.vel.x, this.vel.y, this.vel.z);
    if (spd > 4) this.squash = Math.max(0, this.squash - 2 * dt);

    const mx = HALF_W - 0.3;
    const mz = HALF_D - 0.3;
    if (this.pos.x < -mx) {
      this.pos.x = -mx;
      this.vel.x = Math.abs(this.vel.x) * PILLOW.restitution;
    }
    if (this.pos.x > mx) {
      this.pos.x = mx;
      this.vel.x = -Math.abs(this.vel.x) * PILLOW.restitution;
    }
    if (this.pos.z < -mz) {
      this.pos.z = -mz;
      this.vel.z = Math.abs(this.vel.z) * PILLOW.restitution;
    }
    if (this.pos.z > mz) {
      this.pos.z = mz;
      this.vel.z = -Math.abs(this.vel.z) * PILLOW.restitution;
    }

    const surface = heightAt(this.pos.x, this.pos.z) + (SY * (1 - this.squash * 0.5)) / 2;
    if (this.pos.y <= surface && this.vel.y <= 0) {
      this.landOnBlanket(surface);
    }
  }

  /** Soft flop onto the bed — squash, dent, then maybe one more limp bounce. */
  landOnBlanket(surface) {
    const impactDown = Math.max(0, -this.vel.y);
    const impactHoriz = Math.hypot(this.vel.x, this.vel.z);
    const impact = impactDown + impactHoriz * 0.4;

    this.pos.y = surface;
    this.bounceCount++;

    // Visual squash + jiggle
    this.squash = clamp(this.squash + impactDown * PILLOW.squashFromImpact, 0, PILLOW.squashMax);
    this.jiggle = Math.min(1, 0.35 + impact * 0.08);

    // Dent the blanket on contact (before bounce kills the speed)
    if (impact >= PILLOW.dentMinImpact && this.onHeavyLand) {
      this.onHeavyLand(this.pos.x, this.pos.z, impact * PILLOW.dentForceScale);
    }

    // Soft energy loss
    this.vel.y = -this.vel.y * PILLOW.restitution;
    this.vel.x *= PILLOW.groundFriction;
    this.vel.z *= PILLOW.groundFriction;
    this.tumbleSpeed *= PILLOW.spinFriction;

    // Prefer settling flat — bleed tumble toward face-up
    if (impactDown < 3) {
      this.tumbleAngle *= 0.7;
    }

    const speed = Math.hypot(this.vel.x, this.vel.y, this.vel.z);
    const done =
      speed < PILLOW.settleSpeed ||
      this.bounceCount >= PILLOW.maxBounces ||
      (this.bounceCount >= 2 && impactDown < 1.2);

    if (done) {
      // Final settle facing mostly upright
      const flatYaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
      this.restAt(this.pos.x, this.pos.z, flatYaw);
      this.squash = Math.max(this.squash, PILLOW.restSquash + 0.05);
      this.jiggle = Math.max(this.jiggle, 0.45);
    }
  }

  checkHit(player) {
    if (this.state !== 'thrown') return false;
    if (this.safeUntil > 0) return false;
    // Never bean the thrower on their own release
    if (player === this.thrownBy) return false;
    if (Math.hypot(this.vel.x, this.vel.z) < 3.5) return false;
    if (this.hitThisThrow.has(player)) return false;
    if (player.state !== 'free' && player.state !== 'stagger') return false;
    const p = player.body.position;
    const flat = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    if (flat > PILLOW.hitRange || Math.abs(p.y - this.pos.y) > PILLOW.hitHeight) return false;
    this.hitThisThrow.add(player);
    this.vel.multiplyScalar(0.4);
    this.squash = Math.min(PILLOW.squashMax, this.squash + 0.25);
    this.jiggle = 0.8;
    return true;
  }

  syncMesh() {
    this.mesh.position.copy(this.pos);

    // Squash: flatten Y, bulge XZ — plus decaying jiggle
    const jig = this.jiggle > 0 ? Math.sin(performance.now() * 0.001 * PILLOW.jiggleFreq * Math.PI * 2) * this.jiggle * 0.08 : 0;
    const sy = Math.max(0.35, 1 - this.squash + jig);
    const sxz = Math.sqrt(1 / sy); // volume-ish preserve
    this.mesh.scale.set(sxz, sy, sxz);

    if (this.state === 'thrown') {
      this.mesh.quaternion.setFromAxisAngle(this.tumbleAxis, this.tumbleAngle);
      // Ease toward flat as tumble dies
      if (this.tumbleSpeed < 3) {
        _qFlat.setFromAxisAngle(UP_AXIS, this.yaw);
        this.mesh.quaternion.slerp(_qFlat, 0.08);
      }
    } else if (this.state === 'held') {
      _q1.setFromAxisAngle(UP_AXIS, this.orbit + Math.PI / 4);
      _q2.setFromAxisAngle(TANGENT_ROLL, clamp(this.omega * 0.05, -0.55, 0.55));
      this.mesh.quaternion.multiplyQuaternions(_q1, _q2);
      // Soft wobble while gripped
      if (this.jiggle > 0.05) {
        this.mesh.rotation.z += Math.sin(performance.now() * 0.02) * this.jiggle * 0.04;
      }
    } else {
      this.mesh.quaternion.setFromAxisAngle(UP_AXIS, this.yaw);
    }
  }
}

const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qFlat = new THREE.Quaternion();
const TANGENT_ROLL = new THREE.Vector3(1, 0, 0);
