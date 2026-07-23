import * as THREE from 'three';
import { STUDIO } from './level.js';

/**
 * Soft props: three bolsters on the shelf. Pick one up, lob it. If it bonks
 * someone mid-session it breaks their flow — comedy, never the win condition.
 */

const GRAV = -12;
const RADIUS = 0.15;

function buildBolster(i) {
  const hex = [0xd08a6a, 0x8fb98b, 0xefe6d4][i % 3];
  const m = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.13, 0.34, 3, 8),
    new THREE.MeshLambertMaterial({ color: hex, flatShading: true })
  );
  m.rotation.z = Math.PI / 2;
  m.castShadow = true;
  return m;
}

export class StudioProps {
  constructor(scene) {
    this.items = STUDIO.propSpots.map((s, i) => {
      const mesh = buildBolster(i);
      scene.add(mesh);
      return {
        mesh,
        x: s.x,
        y: 0.86,
        z: s.z,
        vx: 0,
        vy: 0,
        vz: 0,
        heldBy: -1,
        flying: false,
      };
    });
  }

  heldIndex(id) {
    return this.items.findIndex((p) => p.heldBy === id);
  }

  /** Grab if empty-handed and near one; throw if already holding. Host-only. */
  grabOrThrow(id, pos, yaw) {
    const held = this.heldIndex(id);
    if (held >= 0) {
      const p = this.items[held];
      p.heldBy = -1;
      p.flying = true;
      p.x = pos.x + Math.sin(yaw) * 0.5;
      p.z = pos.z + Math.cos(yaw) * 0.5;
      p.y = 1.2;
      p.vx = Math.sin(yaw) * 6.5;
      p.vz = Math.cos(yaw) * 6.5;
      p.vy = 2.6;
      return 'throw';
    }
    let best = -1;
    let bestD = 1.1;
    this.items.forEach((p, i) => {
      if (p.heldBy >= 0) return;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0) return null;
    this.items[best].heldBy = id;
    this.items[best].flying = false;
    return 'grab';
  }

  /**
   * Host physics step. players: [{x,z,busy}] indexed by id.
   * @returns {Array<number>} ids bonked mid-session this frame
   */
  update(dt, players) {
    const bonked = [];
    const HW = STUDIO.w / 2 - 0.25;
    const HD = STUDIO.d / 2 - 0.25;
    for (const p of this.items) {
      if (p.heldBy >= 0) {
        const holder = players[p.heldBy];
        if (holder) {
          p.x = holder.x + Math.sin(holder.yaw) * 0.42;
          p.z = holder.z + Math.cos(holder.yaw) * 0.42;
          p.y = 1.05;
        }
        continue;
      }
      if (!p.flying && p.vy === 0) continue;
      p.vy += GRAV * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.x < -HW || p.x > HW) {
        p.x = Math.max(-HW, Math.min(HW, p.x));
        p.vx *= -0.4;
      }
      if (p.z < -HD || p.z > HD) {
        p.z = Math.max(-HD, Math.min(HD, p.z));
        p.vz *= -0.4;
      }
      if (p.y <= RADIUS) {
        p.y = RADIUS;
        p.vy = Math.abs(p.vy) > 1.4 ? -p.vy * 0.35 : 0;
        p.vx *= 0.7;
        p.vz *= 0.7;
        if (p.vy === 0) {
          p.flying = false;
          p.vx = 0;
          p.vz = 0;
        }
      }
      // Bonk check while it still travels with intent
      if (p.flying && Math.hypot(p.vx, p.vz) > 2.2) {
        players.forEach((pl, id) => {
          if (!pl || !pl.busy) return;
          if (Math.hypot(pl.x - p.x, pl.z - p.z) < 0.62 && p.y < 1.7) {
            bonked.push(id);
            p.vx *= -0.3;
            p.vz *= -0.3;
          }
        });
      }
    }
    return bonked;
  }

  render() {
    for (const p of this.items) {
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.flying) p.mesh.rotation.x += 0.15;
    }
  }

  snapshot() {
    return this.items.map((p) => ({
      x: +p.x.toFixed(3),
      y: +p.y.toFixed(3),
      z: +p.z.toFixed(3),
      heldBy: p.heldBy,
      flying: p.flying,
    }));
  }

  applySnap(list) {
    list.forEach((s, i) => {
      const p = this.items[i];
      if (!p) return;
      p.x = s.x;
      p.y = s.y;
      p.z = s.z;
      p.heldBy = s.heldBy;
      p.flying = s.flying;
    });
  }
}
