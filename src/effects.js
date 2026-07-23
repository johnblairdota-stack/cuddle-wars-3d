import * as THREE from 'three';
import { COLORS } from './config.js';

const BURST_COUNT = 64;
const BURST_LIFE = 0.9;
const POOF_COUNT = 28;
const POOF_LIFE = 0.45;

/** One reusable GPU-side particle burst for the tackle impact. */
export class ParticleBurst {
  constructor(scene) {
    this.positions = new Float32Array(BURST_COUNT * 3);
    this.velocities = new Float32Array(BURST_COUNT * 3);
    this.life = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.material = new THREE.PointsMaterial({
      color: COLORS.spark,
      size: 0.28,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  fire(x, y, z) {
    for (let i = 0; i < BURST_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.5 + Math.random() * 5.5;

      this.positions[i * 3] = x;
      this.positions[i * 3 + 1] = y;
      this.positions[i * 3 + 2] = z;

      this.velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.velocities[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed * 0.9 + 1.5;
      this.velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    this.life = BURST_LIFE;
    this.points.visible = true;
  }

  update(dt) {
    if (this.life <= 0) return;

    this.life -= dt;
    if (this.life <= 0) {
      this.points.visible = false;
      this.material.opacity = 0;
      return;
    }

    for (let i = 0; i < BURST_COUNT; i++) {
      const i3 = i * 3;
      this.velocities[i3 + 1] -= 11 * dt;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
    }

    const k = this.life / BURST_LIFE;
    this.material.opacity = k;
    this.material.size = 0.1 + 0.3 * k;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

/** Soft smoke puff left behind when dodging. */
export class DodgePoof {
  constructor(scene) {
    this.positions = new Float32Array(POOF_COUNT * 3);
    this.velocities = new Float32Array(POOF_COUNT * 3);
    this.life = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.material = new THREE.PointsMaterial({
      color: 0xc8c4d0,
      size: 0.55,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  fire(x, y, z) {
    for (let i = 0; i < POOF_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.2 + Math.random() * 2.4;
      this.positions[i * 3] = x + (Math.random() - 0.5) * 0.2;
      this.positions[i * 3 + 1] = y + Math.random() * 0.3;
      this.positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.2;
      this.velocities[i * 3] = Math.cos(a) * s;
      this.velocities[i * 3 + 1] = 1.5 + Math.random() * 2.2;
      this.velocities[i * 3 + 2] = Math.sin(a) * s;
    }
    this.life = POOF_LIFE;
    this.points.visible = true;
  }

  update(dt) {
    if (this.life <= 0) return;
    this.life -= dt;
    if (this.life <= 0) {
      this.points.visible = false;
      this.material.opacity = 0;
      return;
    }
    for (let i = 0; i < POOF_COUNT; i++) {
      const i3 = i * 3;
      this.velocities[i3] *= Math.exp(-3 * dt);
      this.velocities[i3 + 2] *= Math.exp(-3 * dt);
      this.velocities[i3 + 1] -= 4 * dt;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
    }
    const k = this.life / POOF_LIFE;
    this.material.opacity = 0.55 * k;
    this.material.size = 0.35 + 0.55 * (1 - k);
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

/** Fancy wind-up meter floating above a spinner's head. */
export class WindupMeter {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x1a1220, transparent: true, opacity: 0.75, depthWrite: false })
    );
    this.group.add(bg);

    this.fillMat = new THREE.MeshBasicMaterial({
      color: COLORS.goal,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.1), this.fillMat);
    this.fill.position.z = 0.01;
    this.group.add(this.fill);

    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.26),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.35, depthWrite: false })
    );
    frame.position.z = -0.01;
    this.group.add(frame);

    this.group.rotation.x = 0;
    scene.add(this.group);
  }

  show(frac, x, y, z, readyFrac = 0.2) {
    this.group.visible = true;
    this.group.position.set(x, y + 1.55, z);
    const f = Math.max(0, Math.min(1, frac));
    this.fill.scale.x = Math.max(0.04, f);
    this.fill.position.x = -0.64 * (1 - f);
    // Honest throw teaching: cool while too weak, gold once throwable, hot when maxed
    if (f < readyFrac) this.fillMat.color.setHex(0x7aa8c8);
    else if (f < 0.82) this.fillMat.color.setHex(COLORS.goal);
    else this.fillMat.color.setHex(0xff7a5c);
  }

  billboard(camera) {
    if (!this.group.visible) return;
    this.group.quaternion.copy(camera.quaternion);
  }

  hide() {
    this.group.visible = false;
  }
}

/** Trauma-based camera shake. */
export class CameraShake {
  constructor() {
    this.trauma = 0;
    this.time = 0;
    this.offset = new THREE.Vector3();
  }

  add(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt) {
    this.time += dt;
    if (this.trauma <= 0) {
      this.offset.set(0, 0, 0);
      return this.offset;
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 0.85;
    const t = this.time * 34;

    this.offset.set(
      Math.sin(t * 1.0) * s,
      Math.sin(t * 1.7 + 1.3) * s,
      Math.sin(t * 1.3 + 2.7) * s
    );
    return this.offset;
  }
}
