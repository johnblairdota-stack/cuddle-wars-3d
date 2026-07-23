import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { PLAYER, COLORS, GROUP, SLOPE, STAGGER, RAGDOLL, DODGE, TACKLE, PILLOW, PLAYER_GRAB } from './config.js';
import { heightAt } from './terrain.js';
import { buildCharacter, animateCharacter, animateLobby } from './character.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const _tmpQuat = new THREE.Quaternion();
const _rollAxis = new THREE.Vector3(1, 0, 0);

export class Player {
  constructor({ scene, world, material, color, spawn, controls, groundAt, style = 'man' }) {
    this.controls = controls;
    this.groundAt = groundAt || heightAt;
    this.style = style;

    this.mesh = buildCharacter(style);
    this.torsoMat = this.mesh.userData.torsoMat;
    this.mats = this.mesh.userData.mats;
    this.matColors = this.mats.map((m) => m.color.clone());
    scene.add(this.mesh);

    this.body = new CANNON.Body({
      mass: PLAYER.mass,
      shape: new CANNON.Sphere(PLAYER.radius),
      material,
      position: new CANNON.Vec3(spawn.x, spawn.y, spawn.z),
      linearDamping: 0,
      angularDamping: 0.95,
      collisionFilterGroup: GROUP.player,
      collisionFilterMask: GROUP.wall,
    });
    this.body.fixedRotation = true;
    this.body.updateMassProperties();
    world.addBody(this.body);

    this.state = 'free';
    this.stateTimer = 0;

    this.grounded = false;
    this.coyote = 0;
    this.buffer = 0;
    this.facing = new THREE.Vector3(1, 0, 0);
    this.renderYaw = 0;
    this.spawn = { ...spawn };
    /** Set by the yoga zone while flowing on a mat — overrides normal anim. */
    this.yogaPose = null;
    this.yogaYaw = 0;

    this.speedMul = 1;
    this.slopeAlong = 0;
    this.prevSlopeAlong = 0;

    this.dodgeInvuln = 0;
    this.dodgeCooldown = 0;
    this.dodgeDuration = DODGE.invuln;
    this.onDodge = null;

    this.holdingPillow = false;
    this.holdingPlayer = false;
    /** 0..1 wind-up power while spinning a pillow / player; drives lean-away pose. */
    this.spinFrac = 0;
    /** Sign of spin omega (+1 / -1) for lean direction. */
    this.spinSign = 1;
    this.lastImpact = 0;
    this.spinInput = { x: 0, z: 0 };

    this.tumbleAxis = new THREE.Vector3(1, 0, 0);
    this.tumbleAngle = 0;
    this.tumbleSpeed = 0;
    this.getupFrom = new THREE.Quaternion();
    this.wasDodging = false;

    // Anim helpers
    this._moving = false;
    this._jumpUp = false;
    this._animDt = 1 / 60;
    /** >0 while a kick-off launch should keep full jump gravity (no short-hop cut). */
    this.skyLaunchT = 0;

    void color; // legacy shirt color — style drives look now
  }

  /** Swap the visual body for character select / rematch. */
  setStyle(style) {
    if (style === this.style) return;
    const parent = this.mesh.parent;
    const pos = this.mesh.position.clone();
    const quat = this.mesh.quaternion.clone();
    const scale = this.mesh.scale.clone();
    if (parent) parent.remove(this.mesh);
    this.mesh.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    this.style = style;
    this.mesh = buildCharacter(style);
    this.mesh.position.copy(pos);
    this.mesh.quaternion.copy(quat);
    this.mesh.scale.copy(scale);
    this.torsoMat = this.mesh.userData.torsoMat;
    this.mats = this.mesh.userData.mats;
    this.matColors = this.mats.map((m) => m.color.clone());
    if (parent) parent.add(this.mesh);
  }

  get position() {
    return this.body.position;
  }

  get dodging() {
    return this.dodgeInvuln > 0;
  }

  surfaceY(x, z) {
    return this.groundAt(x, z) + PLAYER.radius;
  }

  updateGrounded() {
    const p = this.body.position;
    const gap = p.y - this.surfaceY(p.x, p.z);
    this.grounded = gap <= PLAYER.groundTolerance && this.body.velocity.y <= 1.0;
  }

  update(dt, input) {
    this._animDt = dt;
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.dodgeInvuln = Math.max(0, this.dodgeInvuln - dt);
    this.updateDodgeLook();

    if (this.state === 'carried' || this.state === 'mounted' || this.state === 'eaten') return;
    if (this.state === 'flip') return this.updateFlip(dt);
    if (this.state === 'ragdoll') return this.updateRagdollAir(dt);
    if (this.state === 'stagger') return this.updateStagger(dt);
    if (this.state === 'getup') return this.updateGetup(dt);
    this.updateFree(dt, input);
  }

  updateFree(dt, input) {
    if (this.holdingPillow || this.holdingPlayer) {
      this.spinInput.x = input.x;
      this.spinInput.z = input.z;
      this._moving = false;
      return this.updatePlanted(dt, input);
    }

    this.updateGrounded();

    this.coyote = this.grounded ? PLAYER.coyoteTime : Math.max(0, this.coyote - dt);

    // Dodge and jump are mutually exclusive
    const wantDodge = input.dodgePressed && this.dodgeCooldown <= 0 && this.dodgeInvuln <= 0;
    const wantJump = input.jumpPressed && !wantDodge && this.dodgeInvuln <= 0;

    this.buffer = wantJump ? PLAYER.jumpBuffer : Math.max(0, this.buffer - dt);

    const v = this.body.velocity;
    const moving = input.x !== 0 || input.z !== 0;
    this._moving = moving && this.grounded;
    this._jumpUp = v.y > 0.5;

    if (wantDodge) {
      this.performDodge(moving ? input.x : this.facing.x, moving ? input.z : this.facing.z);
      this.buffer = 0; // cancel any pending jump
    }

    this.computeSlope(input, moving);

    const accel = this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
    const speed = PLAYER.moveSpeed * this.speedMul;
    const targetVX = input.x * speed;
    const targetVZ = input.z * speed;
    const t = Math.min(1, (accel * dt) / PLAYER.moveSpeed);
    // During dodge roll, keep burst velocity — light steering only
    if (this.dodgeInvuln > 0) {
      v.x += (targetVX * 0.25 - v.x) * t * 0.35;
      v.z += (targetVZ * 0.25 - v.z) * t * 0.35;
    } else {
      v.x += (targetVX - v.x) * t;
      v.z += (targetVZ - v.z) * t;
    }

    const jumped = this.buffer > 0 && this.coyote > 0 && this.dodgeInvuln <= 0;
    if (jumped) {
      v.y = PLAYER.jumpSpeed;
      this.buffer = 0;
      this.coyote = 0;
      this.grounded = false;
      this._jumpUp = true;
    }

    const crossedCrest = this.prevSlopeAlong > -0.15 && this.slopeAlong < -SLOPE.launchSlope;
    const speedH = Math.hypot(v.x, v.z);
    if (this.grounded && !jumped && this.dodgeInvuln <= 0 && crossedCrest && speedH > PLAYER.moveSpeed * 0.55) {
      v.y = Math.min(6, 1.4 + speedH * -this.slopeAlong * SLOPE.launchScale * 0.05);
      this.grounded = false;
    }
    this.prevSlopeAlong = this.slopeAlong;

    if (this.grounded) {
      this.body.position.y = this.surfaceY(this.body.position.x, this.body.position.z);
      if (v.y < 0) v.y = 0;
      this.skyLaunchT = 0;
    } else {
      if (this.skyLaunchT > 0) this.skyLaunchT = Math.max(0, this.skyLaunchT - dt);
      // Sky-kick launches keep full jump gravity even if jump isn't held
      const holdJump =
        this.skyLaunchT > 0 || (input.jumpHeld && !jumped && this.dodgeInvuln <= 0);
      this.applyAirGravity(dt, v, holdJump);
    }

    if (moving) this.facing.set(input.x, 0, input.z).normalize();
  }

  computeSlope(input, moving) {
    if (!moving) {
      this.speedMul = 1;
      this.slopeAlong = 0;
      return;
    }
    const e = SLOPE.sampleEps;
    const { x, z } = this.body.position;
    const dhx = (this.groundAt(x + e, z) - this.groundAt(x - e, z)) / (2 * e);
    const dhz = (this.groundAt(x, z + e) - this.groundAt(x, z - e)) / (2 * e);
    const along = dhx * input.x + dhz * input.z;
    this.slopeAlong = Math.abs(along) < SLOPE.deadzone ? 0 : along;
    this.speedMul = THREE.MathUtils.clamp(
      1 - this.slopeAlong * SLOPE.speedFactor,
      SLOPE.minMul,
      SLOPE.maxMul
    );
  }

  applyAirGravity(dt, v, holdingJump) {
    const g = PLAYER.gravity;
    if (v.y < 0) v.y += g * (PLAYER.fallMultiplier - 1) * dt;
    else if (v.y > 0 && !holdingJump) v.y += g * (PLAYER.lowJumpMultiplier - 1) * dt;
  }

  updatePlanted(dt, input) {
    this.updateGrounded();
    const v = this.body.velocity;
    const mul = this.holdingPillow ? PILLOW.spinMoveMul : PLAYER_GRAB.spinMoveMul;
    const speed = PLAYER.moveSpeed * mul;
    const accel = PLAYER.groundAccel * 0.55;
    const targetVX = (input?.x || 0) * speed;
    const targetVZ = (input?.z || 0) * speed;
    const t = Math.min(1, (accel * dt) / Math.max(0.01, speed));
    v.x += (targetVX - v.x) * t;
    v.z += (targetVZ - v.z) * t;

    if (this.grounded) {
      this.body.position.y = this.surfaceY(this.body.position.x, this.body.position.z);
      if (v.y < 0) v.y = 0;
    } else {
      this.applyAirGravity(dt, v, false);
    }
    this.speedMul = mul;
    this.slopeAlong = 0;
  }

  performDodge(dx, dz) {
    const v = this.body.velocity;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    v.x = dx * DODGE.speed;
    v.z = dz * DODGE.speed;
    if (this.grounded) {
      v.y = DODGE.hop;
      this.grounded = false;
    }
    this.dodgeInvuln = DODGE.invuln;
    this.dodgeDuration = DODGE.invuln;
    this.dodgeCooldown = DODGE.cooldown;
    this.facing.set(dx, 0, dz);
    this.buffer = 0;
    const p = this.body.position;
    if (this.onDodge) this.onDodge(p.x, p.y, p.z);
  }

  updateDodgeLook() {
    const on = this.dodgeInvuln > 0;
    if (on === this.wasDodging) return;
    this.wasDodging = on;
    for (let i = 0; i < this.mats.length; i++) {
      if (on) {
        const c = this.matColors[i];
        this.mats[i].color.setRGB(
          Math.min(1, c.r * 0.45 + 0.35),
          Math.min(1, c.g * 0.55 + 0.55),
          Math.min(1, c.b * 0.45 + 0.85)
        );
      } else {
        this.mats[i].color.copy(this.matColors[i]);
      }
    }
    if (on) {
      this.torsoMat.emissive.setHex(0x6ec8ff);
      this.torsoMat.emissiveIntensity = 0.55;
    } else {
      this.torsoMat.emissive.setRGB(0, 0, 0);
      this.torsoMat.emissiveIntensity = 1;
    }
  }

  enterStagger(dir) {
    this.state = 'stagger';
    this.stateTimer = STAGGER.time;
    const v = this.body.velocity;
    v.x = dir.x * STAGGER.knockback;
    v.z = dir.z * STAGGER.knockback;
    v.y = STAGGER.up;
    this.grounded = false;
    this.dodgeInvuln = 0;
    this.holdingPillow = false;
    this.holdingPlayer = false;
    this.speedMul = 1;
  }

  updateStagger(dt) {
    this.stateTimer -= dt;
    this._animDt = dt;
    this.updateGrounded();
    const v = this.body.velocity;
    const damp = Math.exp(-STAGGER.damping * dt);
    v.x *= damp;
    v.z *= damp;

    if (this.grounded) {
      this.body.position.y = this.surfaceY(this.body.position.x, this.body.position.z);
      if (v.y < 0) v.y = 0;
    } else {
      this.applyAirGravity(dt, v, false);
    }
    if (this.stateTimer <= 0) this.state = 'free';
  }

  enterRagdoll(dir) {
    this.state = 'ragdoll';
    this.stateTimer = RAGDOLL.time;
    this.tumbleAngle = 0;
    this.tumbleSpeed = RAGDOLL.spin;
    this.tumbleAxis.set(dir.z, 0, -dir.x).normalize();
    const v = this.body.velocity;
    v.x = dir.x * RAGDOLL.launch;
    v.z = dir.z * RAGDOLL.launch;
    v.y = RAGDOLL.up;
    this.grounded = false;
    this.dodgeInvuln = 0;
    this.holdingPillow = false;
    this.holdingPlayer = false;
    this.speedMul = 1;
    this.lastImpact = 0;
  }

  updateRagdollAir(dt) {
    this.stateTimer -= dt;
    this.tumbleAngle += this.tumbleSpeed * dt;
    const v = this.body.velocity;
    if (v.y < 0) v.y += PLAYER.gravity * (PLAYER.fallMultiplier - 1) * dt;
  }

  postStep() {
    if (this.state !== 'ragdoll') return;
    const p = this.body.position;
    const v = this.body.velocity;
    const surface = this.surfaceY(p.x, p.z);

    if (p.y < surface) {
      p.y = surface;
      if (v.y < 0) {
        this.lastImpact = Math.abs(v.y) + Math.hypot(v.x, v.z);
        v.y = -v.y * RAGDOLL.restitution;
        v.x *= RAGDOLL.groundFriction;
        v.z *= RAGDOLL.groundFriction;
        this.tumbleSpeed *= RAGDOLL.spinFriction;
        if (Math.abs(v.y) < RAGDOLL.settleSpeed) v.y = 0;
      }
    }

    const settled = p.y <= surface + 0.05;
    const speed = Math.hypot(v.x, v.y, v.z);
    if ((this.stateTimer <= 0 && settled && speed < RAGDOLL.recoverSpeed) || this.stateTimer < -2) {
      this.startGetup();
    }
  }

  startGetup() {
    this.state = 'getup';
    this.stateTimer = RAGDOLL.getup;
    this.getupFrom.setFromAxisAngle(this.tumbleAxis, this.tumbleAngle);
    this.body.velocity.set(0, 0, 0);
  }

  enterFlip(dir, opts = {}) {
    this.state = 'flip';
    this.stateTimer = TACKLE.flipTime;
    this.tumbleAngle = 0;
    this.tumbleSpeed = TACKLE.flipSpin;
    this.tumbleAxis.set(dir.z, 0, -dir.x).normalize();
    if (this.tumbleAxis.lengthSq() < 1e-4) this.tumbleAxis.set(1, 0, 0);
    const v = this.body.velocity;
    const away = opts.away ?? 4;
    const up = opts.up ?? TACKLE.kickUp;
    v.x = dir.x * away;
    v.z = dir.z * away;
    v.y = up;
    this.grounded = false;
    this.holdingPillow = false;
    this.holdingPlayer = false;
    // Preserve the full arc — don't let short-hop gravity eat the launch
    this.skyLaunchT = opts.hang ?? (opts.up ? TACKLE.kickLaunchHang : 0);
    this.facing.set(dir.x, 0, dir.z).normalize();
  }

  updateFlip(dt) {
    this.stateTimer -= dt;
    this.tumbleAngle += this.tumbleSpeed * dt;
    if (this.skyLaunchT > 0) this.skyLaunchT = Math.max(0, this.skyLaunchT - dt);
    this.updateGrounded();
    const v = this.body.velocity;
    // Cannon already applies world gravity — do NOT double it here
    const p = this.body.position;
    const surface = this.surfaceY(p.x, p.z);
    if (p.y < surface) {
      p.y = surface;
      if (v.y < 0) v.y = 0;
      this.grounded = true;
    }
    // Finish the flip pose, then stay airborne with remaining launch speed
    if (this.stateTimer <= 0 || this.tumbleAngle >= Math.PI * 2 || this.grounded) {
      this.tumbleAngle = 0;
      if (this.grounded) {
        this.body.velocity.set(v.x * 0.35, 0, v.z * 0.35);
        this.skyLaunchT = 0;
      } else {
        this.body.velocity.set(v.x * 0.9, v.y, v.z * 0.9);
      }
      this.state = 'free';
    }
  }

  updateGetup(dt) {
    this.stateTimer -= dt;
    this.body.position.y = this.surfaceY(this.body.position.x, this.body.position.z);
    this.body.velocity.set(0, 0, 0);
    if (this.stateTimer <= 0) this.state = 'free';
  }

  setEmissive(mul) {
    const m = this.torsoMat;
    if (this.dodgeInvuln > 0) {
      m.emissive.setHex(0x6ec8ff);
      m.emissiveIntensity = 0.55;
      return;
    }
    const d = mul - 1;
    if (Math.abs(d) < 0.02) {
      m.emissive.setRGB(0, 0, 0);
      return;
    }
    m.emissive.setHex(d > 0 ? COLORS.boost : COLORS.drag);
    m.emissiveIntensity = Math.min(0.7, Math.abs(d) * 0.9);
  }

  syncMesh() {
    const p = this.body.position;
    const v = this.body.velocity;

    if (this.state === 'carried' || this.state === 'mounted' || this.state === 'eaten') return;

    const groundY = p.y - PLAYER.radius;

    // Mid-yoga: planted on the mat, flowing through the sequence pose
    if (this.yogaPose) {
      this.mesh.position.set(p.x, groundY, p.z);
      this.mesh.quaternion.setFromAxisAngle(UP_AXIS, this.yogaYaw ?? 0);
      this.renderYaw = this.yogaYaw ?? 0;
      animateLobby(this.mesh, { dt: this._animDt, dance: this.yogaPose, tempo: 1 });
      this.setEmissive(1);
      return;
    }

    if (this.state === 'ragdoll' || this.state === 'flip') {
      this.mesh.position.set(p.x, groundY + 0.12, p.z);
      this.mesh.quaternion.setFromAxisAngle(this.tumbleAxis, this.tumbleAngle);
      // Limp limbs during ragdoll/flip
      animateCharacter(this.mesh, {
        moving: false,
        grounded: false,
        speed: 0,
        dodging: false,
        dodgeT: 0,
        spinning: false,
        stagger: true,
        jumpUp: false,
        dt: this._animDt,
      });
      this.setEmissive(1);
      return;
    }

    if (this.state === 'getup') {
      this.mesh.position.set(p.x, groundY, p.z);
      const t = 1 - Math.max(0, this.stateTimer) / RAGDOLL.getup;
      _tmpQuat.setFromAxisAngle(UP_AXIS, Math.atan2(this.facing.x, this.facing.z));
      this.mesh.quaternion.slerpQuaternions(this.getupFrom, _tmpQuat, t);
      animateCharacter(this.mesh, {
        moving: false,
        grounded: true,
        speed: 0,
        dodging: false,
        dodgeT: 0,
        spinning: false,
        stagger: t < 0.5,
        jumpUp: false,
        dt: this._animDt,
      });
      this.setEmissive(1);
      return;
    }

    // free / stagger / dodge
    this.mesh.position.set(p.x, groundY, p.z);
    const yaw = Math.atan2(this.facing.x, this.facing.z);
    let diff = yaw - this.renderYaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.renderYaw += diff * 0.25;

    const dodging = this.dodgeInvuln > 0;
    const dodgeT = dodging ? 1 - this.dodgeInvuln / Math.max(0.001, this.dodgeDuration) : 0;

    if (dodging) {
      // Forward roll about local right, eased so the tuck reads mid-roll
      const t = dodgeT;
      const eased =
        t < 0.2 ? t * 0.6 : t < 0.75 ? 0.12 + (t - 0.2) * 1.15 : 0.12 + 0.55 * 1.15 + (t - 0.75) * 1.4;
      const rollAngle = Math.min(Math.PI * 2 * DODGE.rollSpins, eased * Math.PI * 2 * DODGE.rollSpins);
      _tmpQuat.setFromAxisAngle(UP_AXIS, this.renderYaw);
      _rollAxis.set(1, 0, 0);
      const rollQ = new THREE.Quaternion().setFromAxisAngle(_rollAxis, rollAngle);
      this.mesh.quaternion.copy(_tmpQuat).multiply(rollQ);
      // Low tuck with a soft hop arc over the mattress
      const hop = Math.sin(t * Math.PI) * 0.16;
      this.mesh.position.y = groundY - 0.1 + hop;
    } else {
      this.mesh.quaternion.setFromAxisAngle(UP_AXIS, this.renderYaw);
    }

    const spinning = this.holdingPillow || this.holdingPlayer;
    if (!spinning) {
      this.spinFrac = 0;
      this.spinSign = 1;
    }
    animateCharacter(this.mesh, {
      moving: this._moving,
      grounded: this.grounded,
      speed: Math.hypot(v.x, v.z),
      dodging,
      dodgeT,
      spinning,
      spinFrac: this.spinFrac,
      spinSign: this.spinSign,
      stagger: this.state === 'stagger',
      jumpUp: this._jumpUp,
      dt: this._animDt,
    });

    this.setEmissive(this.state === 'free' ? this.speedMul : 1);
  }

  respawnIfLost() {
    if (this.body.position.y > -6) return false;
    this.body.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.body.velocity.set(0, 0, 0);
    this.state = 'free';
    return true;
  }
}
