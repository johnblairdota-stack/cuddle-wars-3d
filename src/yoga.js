import * as THREE from 'three';
import { YOGA, COLORS, PLAYER, BED } from './config.js';
import { heightAt } from './terrain.js';
import { YOGA_MOVES } from './character.js';

/**
 * The heart of the game now: a giant recycled goal-spotlight that drifts
 * around the bed. Step inside and a yoga mat materialises on your fair half
 * of the circle; a slow rhythm sequence of poses begins. Hit your JUMP key as
 * the halo ring closes on the gold target — perfect calm, no punishment for
 * missing, just breathe and try the pose again. Finish the flow → +1 zen.
 */

const HALF_W = BED.width / 2;
const HALF_D = BED.depth / 2;

function pickSequence(n) {
  const pool = [...YOGA_MOVES];
  const seq = [];
  while (seq.length < n && pool.length) {
    seq.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return seq;
}

function buildMat(sideColor) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.08, 2.5),
    new THREE.MeshLambertMaterial({ color: 0xb9a7e8, flatShading: true })
  );
  base.position.y = 0.04;
  base.receiveShadow = true;
  group.add(base);
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.05, 2.62),
    new THREE.MeshLambertMaterial({ color: sideColor, flatShading: true })
  );
  trim.position.y = 0.02;
  group.add(trim);
  return group;
}

function buildBeatRings() {
  const wrap = new THREE.Group();
  // Fixed gold target — "the chime"
  const target = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.05, 6, 40),
    new THREE.MeshBasicMaterial({ color: COLORS.goal, transparent: true, opacity: 0.9 })
  );
  wrap.add(target);
  // Shrinking halo — press when it kisses the target
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.035, 6, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
  );
  wrap.add(halo);
  return { wrap, target, halo };
}

export class YogaZone {
  /**
   * @param opts { toast(msg), sparkle(x,y,z), onZen(player,index,total), onRelocate(center), playerMeta:[{name,key}] }
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.opts = opts;
    this.center = new THREE.Vector3(0, 0, 0);
    this.sessions = [null, null];
    this.zen = [0, 0];
    this.cooldown = [0, 0];
    this.relocateT = 0;
    this.buildUI();
    this.relocate(true);
  }

  buildUI() {
    const ui = document.createElement('div');
    ui.id = 'yoga-ui';
    ui.innerHTML =
      '<div class="yg-slot" id="yg-0" hidden></div><div class="yg-slot" id="yg-1" hidden></div>';
    document.body.appendChild(ui);
    this.slotEls = [ui.querySelector('#yg-0'), ui.querySelector('#yg-1')];
  }

  get anyActive() {
    return this.sessions.some((s) => !!s);
  }

  has(player) {
    return this.sessions.some((s) => s && s.player === player);
  }

  activePlayers() {
    return this.sessions.filter(Boolean).map((s) => s.player);
  }

  /** Fresh spot for the circle, keeping clear of the rim. */
  relocate(initial = false) {
    const m = 6.5;
    this.center.set(
      (Math.random() * 2 - 1) * (HALF_W - m),
      0,
      (Math.random() * 2 - 1) * (HALF_D - m)
    );
    this.center.y = heightAt(this.center.x, this.center.z);
    this.relocateT = 0;
    this.opts.onRelocate?.(this.center, initial);
  }

  matAnchor(index) {
    // Fair halves: P1 west of centre, P2 east.
    const side = index === 0 ? -1 : 1;
    return {
      x: this.center.x + side * YOGA.matOffset,
      z: this.center.z,
    };
  }

  start(player, index, now) {
    const anchor = this.matAnchor(index);
    const mat = buildMat(index === 0 ? 0x7fb4e8 : 0xe88f9d);
    mat.position.set(anchor.x, heightAt(anchor.x, anchor.z) + 0.02, anchor.z);
    mat.scale.setScalar(0.01);
    this.scene.add(mat);

    const rings = buildBeatRings();
    rings.wrap.position.set(anchor.x, heightAt(anchor.x, anchor.z) + 2.7, anchor.z);
    this.scene.add(rings.wrap);

    this.sessions[index] = {
      player,
      index,
      anchor,
      mat,
      rings,
      seq: pickSequence(YOGA.posesPerSession),
      idx: 0,
      dur: YOGA.beatTimeStart,
      t: 0,
      phase: 'wind', // 'wind' | 'hold'
      holdT: 0,
      matT: 0,
      msg: 'breathe in…',
      msgT: 2,
    };
    player.yogaPose = 'idleBreathe';
    player.yogaYaw = 0; // face the third-person camera (south)
    this.slotEls[index].hidden = false;
    this.opts.toast?.(`P${index + 1} found the circle — a mat appears ✨`);
  }

  end(index, completed) {
    const s = this.sessions[index];
    if (!s) return;
    this.scene.remove(s.mat);
    this.scene.remove(s.rings.wrap);
    s.player.yogaPose = null;
    this.sessions[index] = null;
    this.cooldown[index] = YOGA.sessionCooldown;
    this.slotEls[index].hidden = true;

    if (completed) {
      this.zen[index]++;
      const p = s.player.body.position;
      this.opts.sparkle?.(p.x, p.y + 1.2, p.z);
      this.opts.onZen?.(s.player, index, this.zen[index]);
      // Circle drifts somewhere new once the flow is done
      if (!this.anyActive) this.relocateT = YOGA.relocateDelay;
    }
  }

  interrupt(player, reason = '') {
    const idx = this.sessions.findIndex((s) => s && s.player === player);
    if (idx < 0) return false;
    this.end(idx, false);
    if (reason === 'cat') this.opts.toast?.(`TATO POUNCED — P${idx + 1}'s flow is broken!`);
    return true;
  }

  reset() {
    this.end(0, false);
    this.end(1, false);
    this.zen = [0, 0];
    this.cooldown = [0, 0];
    this.relocate();
  }

  /** entries: [{ player, input }] indexed by player number. */
  update(dt, entries) {
    // Drift to a new spot once everyone has left
    if (this.relocateT > 0 && !this.anyActive) {
      this.relocateT -= dt;
      if (this.relocateT <= 0) {
        this.relocate();
        this.opts.toast?.('The circle drifts to a new spot…');
      }
    }

    for (let i = 0; i < entries.length; i++) {
      const { player, input } = entries[i];
      this.cooldown[i] = Math.max(0, this.cooldown[i] - dt);
      const s = this.sessions[i];

      if (!s) {
        // Auto-start: step into the light while calm & empty-handed
        if (
          this.cooldown[i] <= 0 &&
          player.state === 'free' &&
          !player.holdingPillow &&
          !player.holdingPlayer &&
          player.grounded
        ) {
          const p = player.body.position;
          const d = Math.hypot(p.x - this.center.x, p.z - this.center.z);
          if (d <= YOGA.circleRadius - 0.4) this.start(player, i, performance.now());
        }
        continue;
      }

      // Knocked out of 'free' (pillow smash, grab, gulp…) → flow broken
      if (player.state !== 'free') {
        this.end(i, false);
        this.opts.toast?.(`P${i + 1}'s flow was interrupted!`);
        continue;
      }

      this.stepSession(s, dt, input);
    }
  }

  stepSession(s, dt, input) {
    const { player } = s;

    // Plant on the mat (terrain may still breathe underneath)
    const gy = heightAt(s.anchor.x, s.anchor.z);
    player.body.position.set(s.anchor.x, gy + PLAYER.radius, s.anchor.z);
    player.body.velocity.set(0, 0, 0);
    s.mat.position.y = gy + 0.02;
    s.rings.wrap.position.y = gy + 2.7;

    // Mat materialises
    s.matT = Math.min(1, s.matT + dt * 3);
    const pop = s.matT < 1 ? 1 - Math.pow(1 - s.matT, 3) : 1;
    s.mat.scale.setScalar(Math.max(0.01, pop));

    // Bail out gracefully with dodge
    if (input.dodgePressed) {
      this.end(s.index, false);
      this.opts.toast?.(`P${s.index + 1} rolled up the mat`);
      return;
    }

    if (s.msgT > 0) s.msgT -= dt;

    if (s.phase === 'hold') {
      s.holdT -= dt;
      s.rings.halo.visible = false;
      const pulse = 1 + Math.sin(performance.now() / 180) * 0.05;
      s.rings.target.scale.setScalar(pulse);
      if (s.holdT <= 0) {
        s.idx++;
        if (s.idx >= s.seq.length) {
          this.end(s.index, true);
          return;
        }
        s.dur = Math.max(YOGA.beatTimeMin, YOGA.beatTimeStart - s.idx * YOGA.beatTimeStep);
        s.t = 0;
        s.phase = 'wind';
        s.rings.halo.visible = true;
      }
    } else {
      // Wind-up: halo shrinks toward the gold target
      s.t += dt;
      const prog = Math.min(1, s.t / s.dur);
      const scale = 2.5 - 1.5 * prog;
      s.rings.halo.visible = true;
      s.rings.halo.scale.setScalar(scale);
      s.rings.target.scale.setScalar(1);
      const inWindow = s.t >= s.dur - YOGA.beatWindow && s.t <= s.dur + YOGA.missGrace;
      s.rings.halo.material.color.setHex(inWindow ? 0xffd76a : 0xffffff);

      if (input.jumpPressed) {
        if (inWindow) {
          const offset = Math.abs(s.dur - s.t);
          const quality = offset < YOGA.beatWindow * 0.4 ? 'PERFECT' : 'GOOD';
          player.yogaPose = s.seq[s.idx].id;
          s.phase = 'hold';
          s.holdT = YOGA.holdTime;
          s.msg = `${quality} — hold ${s.seq[s.idx].label}… breathe`;
          s.msgT = YOGA.holdTime;
        } else {
          s.t = 0;
          s.msg = 'too soon — breathe out, wait for the gold ring';
          s.msgT = 2.2;
        }
      } else if (s.t > s.dur + YOGA.missGrace) {
        s.t = 0;
        s.msg = 'the chime passed — flow again, no rush';
        s.msgT = 2.2;
      }
    }

    this.renderSlot(s);
  }

  renderSlot(s) {
    const meta = this.opts.playerMeta?.[s.index] || { name: `P${s.index + 1}`, key: 'JUMP' };
    const el = this.slotEls[s.index];
    const pose = s.seq[Math.min(s.idx, s.seq.length - 1)];
    const prog = s.phase === 'wind' ? Math.min(1, s.t / s.dur) : 1;
    const hint =
      s.msgT > 0
        ? s.msg
        : s.phase === 'hold'
          ? 'hold… breathe'
          : `press ${meta.key} when the halo turns gold`;
    el.innerHTML =
      `<b>${meta.name} · ${pose.label}  <span class="yg-count">${s.idx + 1}/${s.seq.length}</span></b>` +
      `<div class="yg-bar"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>` +
      `<em>${hint}</em>`;
  }
}
