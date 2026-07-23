import * as THREE from 'three';
import { PLAYER_GRAB, PLAYER } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Grab-and-whirl another player — human hammer throw. */
export class PlayerGrab {
  constructor() {
    this.holder = null;
    this.carried = null;
    this.omega = 0;
    this.orbit = 0;
    this.spinInput = 0;
  }

  get active() {
    return !!(this.holder && this.carried);
  }

  inRange(a, b) {
    const pa = a.body.position;
    const pb = b.body.position;
    return Math.hypot(pa.x - pb.x, pa.z - pb.z) <= PLAYER_GRAB.range;
  }

  canGrab(holder, target) {
    if (this.active) return false;
    if (holder === target || holder.holdingPillow) return false;
    if (target.state !== 'free' && target.state !== 'stagger') return false;
    if (holder.state !== 'free') return false;
    return this.inRange(holder, target);
  }

  grab(holder, target) {
    this.holder = holder;
    this.carried = target;
    this.omega = 0;
    this.spinInput = 0;
    this.orbit = Math.atan2(holder.facing.x, holder.facing.z);
    target.state = 'carried';
    holder.holdingPlayer = true;
    target.body.velocity.set(0, 0, 0);
  }

  /** Exact release preview — shared by aim arrow and release(). */
  previewRelease() {
    const radius = PLAYER_GRAB.tether + PLAYER.radius;
    const speed = Math.abs(this.omega) * radius * PLAYER_GRAB.throwGain;
    const willDrop = speed < PLAYER_GRAB.minThrowOmega * radius * 0.35;
    const sign = Math.sign(this.omega) || 1;
    const tx = Math.cos(this.orbit) * sign;
    const tz = -Math.sin(this.orbit) * sign;
    return { willDrop, speed, tx, tz, vx: tx * speed, vy: 4.5, vz: tz * speed };
  }

  release() {
    if (!this.active) return 0;

    const preview = this.previewRelease();
    const carried = this.carried;
    const holder = this.holder;
    carried.state = 'free';
    holder.holdingPlayer = false;

    if (!preview.willDrop) {
      carried.enterRagdoll(new THREE.Vector3(preview.tx, 0, preview.tz));
      carried.body.velocity.x = preview.vx;
      carried.body.velocity.z = preview.vz;
      carried.body.velocity.y = Math.max(carried.body.velocity.y, preview.vy);
    } else {
      const hp = holder.body.position;
      carried.body.position.set(hp.x + preview.tx * 0.8, hp.y, hp.z + preview.tz * 0.8);
      carried.body.velocity.set(0, 0, 0);
    }

    this.holder = null;
    this.carried = null;
    this.omega = 0;
    return preview.speed;
  }

  drop() {
    if (!this.active) return;
    const carried = this.carried;
    const holder = this.holder;
    carried.state = 'free';
    holder.holdingPlayer = false;
    const hp = holder.body.position;
    carried.body.position.set(hp.x + 0.6, hp.y, hp.z);
    carried.body.velocity.set(0, 0, 0);
    this.holder = null;
    this.carried = null;
    this.omega = 0;
  }

  update(dt) {
    if (!this.active) return;

    this.omega += this.spinInput * PLAYER_GRAB.spinAccel * dt;
    if (this.spinInput === 0) this.omega *= Math.exp(-PLAYER_GRAB.spinDrag * dt);
    this.omega = clamp(this.omega, -PLAYER_GRAB.omegaMax, PLAYER_GRAB.omegaMax);
    this.orbit += this.omega * dt;

    const h = this.holder.body.position;
    const rx = Math.sin(this.orbit);
    const rz = Math.cos(this.orbit);
    const radius = PLAYER_GRAB.tether + PLAYER.radius;

    this.carried.body.position.set(
      h.x + rx * radius,
      h.y + 0.35,
      h.z + rz * radius
    );
    this.carried.body.velocity.set(0, 0, 0);
    this.holder.facing.set(rx, 0, rz).normalize();
    this.holder.spinFrac = Math.abs(this.omega) / PLAYER_GRAB.omegaMax;
    this.holder.spinSign = Math.sign(this.omega) || 1;
  }

  syncCarriedMesh() {
    if (!this.active) return;
    const p = this.carried.body.position;
    this.carried.mesh.position.set(p.x, p.y - 0.18, p.z);
    this.carried.mesh.quaternion.setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.atan2(this.holder.facing.x, this.holder.facing.z)
    );
  }
}
