import * as THREE from 'three';
import { CAT, COLORS, BED } from './config.js';
import { heightAt } from './terrain.js';

const HALF_W = BED.width / 2;
const HALF_D = BED.depth / 2;
const UP = new THREE.Vector3(0, 1, 0);

/** Low-poly orange tabby — loafing/standing pose with animatable paws. */
function buildCatMesh() {
  const group = new THREE.Group();
  const fur = new THREE.MeshLambertMaterial({ color: COLORS.catFur, flatShading: true });
  const cream = new THREE.MeshLambertMaterial({ color: COLORS.catCream, flatShading: true });
  const stripe = new THREE.MeshLambertMaterial({ color: COLORS.catStripe, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: COLORS.catDark, flatShading: true });
  const pink = new THREE.MeshLambertMaterial({ color: COLORS.catNose, flatShading: true });
  const eye = new THREE.MeshLambertMaterial({ color: COLORS.catEye, flatShading: true });
  const pupil = new THREE.MeshLambertMaterial({ color: COLORS.catPupil, flatShading: true });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.42, 3, 6), fur);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.32, 0.02);
  body.scale.set(1.15, 1, 1.05);
  body.castShadow = true;
  group.add(body);

  const bib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.2), cream);
  bib.position.set(0, 0.26, 0.32);
  group.add(bib);

  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.1), stripe);
    band.position.set(0, 0.46, 0.28 - i * 0.18);
    group.add(band);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.42, 0.52);
  group.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.4), fur);
  skull.castShadow = true;
  head.add(skull);

  const mLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.06), dark);
  mLeft.position.set(-0.1, 0.14, 0.18);
  mLeft.rotation.z = 0.35;
  head.add(mLeft);
  const mMid = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.06), dark);
  mMid.position.set(0, 0.16, 0.18);
  head.add(mMid);
  const mRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.06), dark);
  mRight.position.set(0.1, 0.14, 0.18);
  mRight.rotation.z = -0.35;
  head.add(mRight);

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.14), cream);
    cheek.position.set(side * 0.22, -0.04, 0.12);
    head.add(cheek);
  }

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 3), fur);
    ear.position.set(side * 0.15, 0.26, -0.02);
    ear.rotation.z = side * -0.15;
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 3), pink);
    inner.position.set(side * 0.15, 0.24, 0.01);
    inner.rotation.z = side * -0.15;
    head.add(inner);
  }

  for (const side of [-1, 1]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 5, 5), eye);
    ball.position.set(side * 0.11, 0.04, 0.2);
    head.add(ball);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 4, 4), pupil);
    dot.position.set(side * 0.11, 0.04, 0.255);
    head.add(dot);
  }

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), cream);
  muzzle.position.set(0, -0.06, 0.22);
  head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 5), pink);
  nose.position.set(0, -0.02, 0.3);
  head.add(nose);

  // Legs as groups so we can swing them when walking
  const paws = [];
  const legSpecs = [
    { side: -1, z: 0.28, name: 'fl' },
    { side: 1, z: 0.28, name: 'fr' },
    { side: -1, z: -0.28, name: 'bl' },
    { side: 1, z: -0.28, name: 'br' },
  ];
  for (const spec of legSpecs) {
    const leg = new THREE.Group();
    leg.position.set(spec.side * 0.2, 0.12, spec.z);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.12), fur);
    limb.position.y = -0.06;
    leg.add(limb);
    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.16), cream);
    paw.position.y = -0.18;
    leg.add(paw);
    group.add(leg);
    paws.push(leg);
  }

  const tail = new THREE.Group();
  tail.position.set(0, 0.34, -0.48);
  group.add(tail);
  const segments = [
    { y: 0, z: 0, rx: 0.5, color: fur },
    { y: 0.12, z: -0.12, rx: 0.9, color: stripe },
    { y: 0.28, z: -0.18, rx: 1.2, color: fur },
    { y: 0.42, z: -0.14, rx: 1.6, color: dark },
  ];
  for (const s of segments) {
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.1, 2, 5), s.color);
    seg.position.set(0, s.y, s.z);
    seg.rotation.x = s.rx;
    tail.add(seg);
  }

  group.scale.setScalar(CAT.scale);
  group.userData.head = head;
  group.userData.tail = tail;
  group.userData.body = body;
  group.userData.paws = paws;
  group.userData.baseScale = CAT.scale;
  return group;
}

export class CatMount {
  constructor(scene) {
    this.group = new THREE.Group();
    this.cat = buildCatMesh();
    this.group.add(this.cat);
    scene.add(this.group);

    this.x = CAT.spawnX;
    this.z = CAT.spawnZ;
    this.baseY = 0;
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;

    this.rider = null;
    this.lean = new THREE.Vector3();
    this.leanTarget = new THREE.Vector3();

    this.eating = null;
    this.eatTimer = 0;
    this.eatFace = new THREE.Vector3(0, 0, 1);
    this.chomp = 0;
    this.eatScorer = null;

    this.chaseTarget = null;
    this.chaseTimer = 0;

    // Passive roaming + yoga hunting
    this.wanderTarget = null;
    this.wanderWait = 1.5;
    this.hunting = null; // player being stalked mid-yoga
    this.huntFuse = 0; // counts down while someone is flowing
    this.huntCooldown = 6; // grace at match start
    this.pounced = null; // set for one frame when a pounce lands

    this.walkPhase = 0;
    this.moveAmt = 0;

    this._qYaw = new THREE.Quaternion();
    this._qLean = new THREE.Quaternion();
    this._qStack = new THREE.Quaternion();
    this._tiltAxis = new THREE.Vector3();

    this.place();
  }

  get chasing() {
    return !!this.chaseTarget && this.chaseTimer > 0;
  }

  place() {
    this.x = CAT.spawnX;
    this.z = CAT.spawnZ;
    this.vx = 0;
    this.vz = 0;
    this.yaw = 0;
    this.clearChase();
    this.wanderTarget = null;
    this.wanderWait = 1.5;
    this.hunting = null;
    this.huntFuse = 0;
    this.huntCooldown = 6;
    this.pounced = null;
    this.baseY = heightAt(this.x, this.z);
    this.group.position.set(this.x, this.baseY, this.z);
    this.group.quaternion.identity();
    this.cat.position.set(0, 0, 0);
    this.cat.rotation.set(0, 0, 0);
  }

  clearChase() {
    this.chaseTarget = null;
    this.chaseTimer = 0;
  }

  hitCenter() {
    return {
      x: this.x,
      y: this.baseY + 0.45 * CAT.scale,
      z: this.z,
    };
  }

  saddleY() {
    return this.baseY + CAT.rideUp;
  }

  isHitBy(x, y, z, radius = 0) {
    const c = this.hitCenter();
    const flat = Math.hypot(x - c.x, z - c.z);
    return flat <= CAT.hitRange + radius && Math.abs(y - c.y) <= CAT.hitHeight + radius * 0.45;
  }

  /** Nearest eligible player anywhere on the bed (for chase targeting). */
  pickNearest(players) {
    let best = null;
    let bestDist = Infinity;
    for (const pl of players) {
      if (!pl || pl === this.eating) continue;
      if (pl.state === 'eaten' || pl.state === 'carried') continue;
      const p = pl.body.position;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d < bestDist) {
        bestDist = d;
        best = pl;
      }
    }
    return best;
  }

  /** Closest player already inside eat range (or the rider). */
  pickVictim(players) {
    if (this.rider) return this.rider;
    let best = null;
    let bestDist = CAT.eatRange;
    for (const pl of players) {
      if (!pl || pl === this.eating) continue;
      if (pl.state === 'eaten' || pl.state === 'carried') continue;
      const p = pl.body.position;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d <= bestDist) {
        bestDist = d;
        best = pl;
      }
    }
    return best;
  }

  canMount(player) {
    if (this.rider || this.eating || this.chasing || player.state !== 'free' || player.holdingPillow || player.holdingPlayer) {
      return false;
    }
    const p = player.body.position;
    const flat = Math.hypot(p.x - this.x, p.z - this.z);
    if (flat > CAT.mountRange) return false;
    const peakNeeded = this.baseY + CAT.mountMinAbove;
    return p.y >= peakNeeded && player.body.velocity.y <= 1.0;
  }

  mount(player) {
    this.rider = player;
    player.state = 'mounted';
    player.body.velocity.set(0, 0, 0);
    this.lean.set(0, 0, 0);
    this.leanTarget.set(0, 0, 0);
  }

  dismount(hop = true) {
    if (!this.rider) return;
    const r = this.rider;
    this.rider = null;
    r.state = 'free';
    if (hop) r.body.velocity.y = 3.2;
    r.body.position.set(this.x, this.saddleY() + 0.2, this.z);
  }

  beginEat(victim, scorer, players) {
    if (!victim || this.eating) return false;

    if (this.rider === victim) {
      this.rider = null;
    } else if (this.rider) {
      this.dismount(true);
    }

    this.clearChase();
    this.eating = victim;
    this.eatScorer =
      scorer && scorer !== victim ? scorer : (players || []).find((p) => p && p !== victim) || null;
    this.eatTimer = CAT.eatTime;
    this.chomp = 0;
    this.eatFace.set(victim.body.position.x - this.x, 0, victim.body.position.z - this.z);
    if (this.eatFace.lengthSq() < 1e-4) this.eatFace.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.eatFace.normalize();

    victim.state = 'eaten';
    victim.body.velocity.set(0, 0, 0);
    victim.holdingPillow = false;
    victim.holdingPlayer = false;
    victim.mesh.visible = false;
    return true;
  }

  /**
   * Pillow / body-slam anger: gulp immediately only if already in range,
   * otherwise sprint at the nearest player for chaseTime.
   * Always refreshes an existing chase so repeated bonks keep him mad.
   * @returns {'eat'|'chase'|false}
   */
  angerFromHit(scorer, players) {
    if (this.eating) return false;

    let nearest = this.pickNearest(players);
    if (!nearest) {
      nearest = (players || []).find((p) => p && p.state !== 'eaten') || null;
    }
    if (!nearest) return false;

    this.eatScorer =
      scorer && scorer !== nearest ? scorer : (players || []).find((p) => p && p !== nearest) || null;

    const p = nearest.body.position;
    const dist = Math.hypot(p.x - this.x, p.z - this.z);
    // Already close enough (includes a mounted rider) → gulp now
    if (dist <= CAT.eatRange || this.rider === nearest) {
      if (this.beginEat(nearest, this.eatScorer, players)) return 'eat';
      // Fall through to chase if gulp somehow fails
    }

    // Dump any rider before the angry sprint
    if (this.rider) this.dismount(true);

    this.chaseTarget = nearest;
    this.chaseTimer = CAT.chaseTime;
    return 'chase';
  }

  finishEat() {
    const victim = this.eating;
    const scorer = this.eatScorer;
    if (!victim) return null;
    this.eating = null;
    this.eatScorer = null;
    this.eatTimer = 0;
    const s = this.cat.userData.baseScale || CAT.scale;
    this.cat.scale.setScalar(s);
    return { victim, scorer };
  }

  /**
   * Roaming brain: stalk a mid-yoga player after a random fuse, otherwise
   * wander the bed peacefully. Steers vx/vz/yaw; returns 'hunt' the moment a
   * stalk begins, 'pounce' when he reaches the yogi, else null.
   */
  updateRoam(dt, yogis) {
    this.huntCooldown = Math.max(0, this.huntCooldown - dt);
    const targets = (yogis || []).filter((p) => p && p.state === 'free');

    // Active stalk → close in on the yogi
    if (this.hunting) {
      if (!targets.includes(this.hunting)) {
        this.hunting = null; // they bailed — stand down
      } else {
        const p = this.hunting.body.position;
        const dx = p.x - this.x;
        const dz = p.z - this.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist <= CAT.pounceRange) {
          this.pounced = this.hunting;
          this.hunting = null;
          this.huntCooldown = CAT.huntCooldown;
          this.vx *= 0.2;
          this.vz *= 0.2;
          return 'pounce';
        }
        const nx = dx / dist;
        const nz = dz / dist;
        const t = Math.min(1, (CAT.wanderAccel * 3 * dt) / CAT.huntSpeed);
        this.vx += (nx * CAT.huntSpeed - this.vx) * t;
        this.vz += (nz * CAT.huntSpeed - this.vz) * t;
        this.yaw = Math.atan2(nx, nz);
        this.leanTarget.set(nx * 0.7, 0, nz * 0.7);
        return null;
      }
    }

    // Someone is flowing and the grace period is over → burn the fuse
    if (targets.length && this.huntCooldown <= 0) {
      if (this.huntFuse <= 0) {
        this.huntFuse = CAT.huntFuseMin + Math.random() * (CAT.huntFuseMax - CAT.huntFuseMin);
      }
      this.huntFuse -= dt;
      if (this.huntFuse <= 0) {
        this.hunting = targets[Math.floor(Math.random() * targets.length)];
        return 'hunt';
      }
    } else {
      this.huntFuse = 0;
    }

    // Peaceful wander: stroll → pause → pick a new spot
    if (this.wanderTarget) {
      const dx = this.wanderTarget.x - this.x;
      const dz = this.wanderTarget.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.7) {
        this.wanderTarget = null;
        this.wanderWait = CAT.wanderPauseMin + Math.random() * (CAT.wanderPauseMax - CAT.wanderPauseMin);
      } else {
        const nx = dx / dist;
        const nz = dz / dist;
        const t = Math.min(1, (CAT.wanderAccel * dt) / CAT.wanderSpeed);
        this.vx += (nx * CAT.wanderSpeed - this.vx) * t;
        this.vz += (nz * CAT.wanderSpeed - this.vz) * t;
        this.yaw = Math.atan2(nx, nz);
        this.leanTarget.set(nx * 0.4, 0, nz * 0.4);
      }
    } else {
      this.vx *= Math.exp(-5 * dt);
      this.vz *= Math.exp(-5 * dt);
      this.leanTarget.set(0, 0, 0);
      this.wanderWait -= dt;
      if (this.wanderWait <= 0) {
        const m = CAT.wanderMargin;
        for (let tries = 0; tries < 8; tries++) {
          const x = (Math.random() * 2 - 1) * (HALF_W - m);
          const z = (Math.random() * 2 - 1) * (HALF_D - m);
          // Keep casual strolls out of the yoga circle — only hunts go in
          if (this.avoid && Math.hypot(x - this.avoid.x, z - this.avoid.z) < this.avoid.r) continue;
          this.wanderTarget = { x, z };
          break;
        }
      }
    }
    return null;
  }

  /**
   * @param input rider camera-relative move input, or null when idle
   * @param players optional [p1,p2] for chase retargeting
   * @param yogis optional players currently mid-yoga (hunt targets)
   */
  update(dt, input = null, players = null, yogis = null) {
    const head = this.cat.userData.head;
    const tail = this.cat.userData.tail;
    const body = this.cat.userData.body;
    const paws = this.cat.userData.paws;
    const base = this.cat.userData.baseScale || CAT.scale;

    if (this.eating) {
      this.vx *= Math.exp(-6 * dt);
      this.vz *= Math.exp(-6 * dt);
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.clampToBed();
      this.baseY = heightAt(this.x, this.z);
      this.group.position.set(this.x, this.baseY, this.z);

      this.eatTimer -= dt;
      this.chomp += dt * 14;
      const yaw = Math.atan2(this.eatFace.x, this.eatFace.z);
      this.yaw = yaw;
      this.group.rotation.y = yaw;
      const gulp = 1 + Math.sin(this.chomp) * 0.14;
      this.cat.scale.set(base * gulp, base / gulp, base * gulp);
      if (head) head.rotation.x = -0.25 + Math.sin(this.chomp * 1.4) * 0.35;
      if (this.eatTimer <= 0) return 'kill';
      return null;
    }

    this.cat.scale.setScalar(base);

    // Angry chase after a pillow bonk
    let gaveUp = false;
    if (this.chasing && players) {
      this.chaseTimer -= dt;
      const target = this.pickNearest(players);
      if (!target || this.chaseTimer <= 0) {
        this.clearChase();
        this.vx *= 0.4;
        this.vz *= 0.4;
        this.leanTarget.set(0, 0, 0);
        gaveUp = true;
      } else {
        this.chaseTarget = target;
        const p = target.body.position;
        const dx = p.x - this.x;
        const dz = p.z - this.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist <= CAT.eatRange) {
          this.beginEat(target, this.eatScorer, players);
          return null;
        }
        const nx = dx / dist;
        const nz = dz / dist;
        const speed = CAT.chaseSpeed;
        const t = Math.min(1, (CAT.chaseAccel * dt) / speed);
        this.vx += (nx * speed - this.vx) * t;
        this.vz += (nz * speed - this.vz) * t;
        this.yaw = Math.atan2(nx, nz);
        this.leanTarget.set(nx, 0, nz);

        this.x += this.vx * dt;
        this.z += this.vz * dt;
        this.clampToBed();
        this.baseY = heightAt(this.x, this.z);
        this.group.position.set(this.x, this.baseY, this.z);
        this.lean.lerp(this.leanTarget, 1 - Math.exp(-CAT.leanResponse * dt));
        this.applyLeanPose();
        this.animateWalk(dt, head, tail, body, paws, CAT.chaseSpeed);
        return null;
      }
    }

    // Jump hops off is disabled — dodge only, so jump-mount stays clean
    let roamSignal = null;
    if (this.rider && input) {
      if (input.dodgePressed) {
        this.dismount(true);
      } else {
        this.leanTarget.set(input.x, 0, input.z);
        const moving = input.x !== 0 || input.z !== 0;
        const speed = CAT.moveSpeed;
        const targetVX = input.x * speed;
        const targetVZ = input.z * speed;
        const t = Math.min(1, (CAT.accel * dt) / speed);
        this.vx += (targetVX - this.vx) * t;
        this.vz += (targetVZ - this.vz) * t;
        if (moving) this.yaw = Math.atan2(input.x, input.z);
        this.rider.facing.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      }
    } else {
      // No rider — roam the bed (wander / stalk yogis)
      roamSignal = this.updateRoam(dt, yogis);
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.clampToBed();
    this.baseY = heightAt(this.x, this.z);
    this.group.position.set(this.x, this.baseY, this.z);

    this.lean.lerp(this.leanTarget, 1 - Math.exp(-CAT.leanResponse * dt));
    this.applyLeanPose();

    // Keep rider glued to saddle
    if (this.rider) {
      const p = this.rider.body.position;
      p.x = this.x;
      p.z = this.z;
      p.y = this.saddleY();
      this.rider.body.velocity.set(0, 0, 0);
    }

    this.animateWalk(dt, head, tail, body, paws, this.hunting ? CAT.huntSpeed : CAT.moveSpeed);
    return roamSignal || (gaveUp ? 'giveup' : null);
  }

  animateWalk(dt, head, tail, body, paws, refSpeed) {
    const spd = Math.hypot(this.vx, this.vz);
    this.moveAmt = THREE.MathUtils.lerp(this.moveAmt, Math.min(1, spd / Math.max(0.01, refSpeed)), 1 - Math.exp(-10 * dt));
    const walking = this.moveAmt > 0.08;
    if (walking) this.walkPhase += dt * (8 + this.moveAmt * 6);
    else this.walkPhase += dt * 1.2;

    const bob = walking ? Math.sin(this.walkPhase * 2) * 0.04 * this.moveAmt : Math.sin(this.walkPhase) * 0.012;
    this.cat.position.y = bob;

    if (body) {
      body.rotation.z = walking ? Math.sin(this.walkPhase) * 0.06 * this.moveAmt : 0;
      body.position.y = 0.32 + (walking ? Math.abs(Math.sin(this.walkPhase)) * 0.03 * this.moveAmt : 0);
    }
    if (head) {
      head.rotation.x = walking ? Math.sin(this.walkPhase * 2) * 0.08 * this.moveAmt : Math.sin(this.walkPhase * 0.7) * 0.04;
      head.rotation.y = walking ? Math.sin(this.walkPhase) * 0.05 * this.moveAmt : 0;
    }
    if (tail) {
      tail.rotation.z = Math.sin(this.walkPhase * (walking ? 2.2 : 1.4)) * (walking ? 0.45 * this.moveAmt : 0.2);
      tail.rotation.x = walking ? 0.15 : 0.05;
    }
    if (paws) {
      const a = Math.sin(this.walkPhase) * 0.55 * this.moveAmt;
      const b = Math.sin(this.walkPhase + Math.PI) * 0.55 * this.moveAmt;
      paws[0].rotation.x = a;
      paws[1].rotation.x = b;
      paws[2].rotation.x = b;
      paws[3].rotation.x = a;
    }
  }

  applyLeanPose() {
    this._qYaw.setFromAxisAngle(UP, this.yaw);
    const leanMag = Math.min(this.lean.length(), 1);
    this._tiltAxis.set(this.lean.z, 0, -this.lean.x);
    if (this._tiltAxis.lengthSq() < 1e-6) this._tiltAxis.set(1, 0, 0);
    this._tiltAxis.normalize();
    this._qLean.setFromAxisAngle(this._tiltAxis, leanMag * CAT.maxLean);
    this._qStack.multiplyQuaternions(this._qLean, this._qYaw);
    this.group.quaternion.copy(this._qStack);
  }

  clampToBed() {
    const m = CAT.bedMargin;
    this.x = Math.max(-HALF_W + m, Math.min(HALF_W - m, this.x));
    this.z = Math.max(-HALF_D + m, Math.min(HALF_D - m, this.z));
  }

  syncRiderMesh() {
    if (!this.rider) return;
    const back = CAT.rideBack;
    const local = new THREE.Vector3(0, CAT.rideUp - 0.15, -back);
    local.applyQuaternion(this.group.quaternion);
    this.rider.mesh.position.set(this.x + local.x, this.baseY + local.y, this.z + local.z);
    this.rider.mesh.quaternion.copy(this.group.quaternion);
  }
}
