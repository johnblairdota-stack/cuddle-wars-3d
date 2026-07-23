import * as THREE from 'three';
import { buildCharacter, animateLobby, animatePreview, PLAY_MOVES, YOGA_MOVES } from './character.js';

const STYLES = [
  {
    id: 'man',
    name: 'Ginger',
    tag: 'Bare chest · yellow shorts',
    accent: '#e8c44a',
  },
  {
    id: 'woman',
    name: 'Pink',
    tag: 'Pink pajamas · dark hair',
    accent: '#d4789a',
  },
];

/** Idle / dance / yoga + every in-game combat pose for animation testing. */
const LOBBY_MOVES = [
  { id: 'idleBreathe', label: 'Idle' },
  { id: 'idleSway', label: 'Sway' },
  { id: 'idleStretch', label: 'Stretch' },
  { id: 'idleWave', label: 'Wave' },
  { id: 'idleLook', label: 'Look around' },
  { id: 'floss', label: 'Floss' },
  { id: 'orange', label: 'Orange Justice' },
  { id: 'takeTheL', label: 'Take the L' },
  { id: 'groove', label: 'Groove' },
  ...PLAY_MOVES,
  ...YOGA_MOVES,
];

/**
 * Pre-game character select: full-body stage with skeleton idle/dance mix.
 * P1 uses A/D + Space to ready; P2 uses ←/→ + Enter (or RShift).
 */
export function createCharacterSelect({ renderer, onConfirm }) {
  const root = document.createElement('div');
  root.id = 'char-select';
  root.innerHTML = `
    <div class="cs-atmos" aria-hidden="true"></div>
    <header class="cs-brand">
      <p class="cs-eyebrow">Level 3 · The Bedtime Retreat</p>
      <h1 class="cs-title">Snuggle Yoga</h1>
      <p class="cs-sub">Pick your yogi. Find the circle. Breathe.</p>
    </header>
    <div class="cs-stage">
      <section class="cs-panel" data-slot="0">
        <div class="cs-frame">
          <canvas class="cs-canvas" data-canvas="0"></canvas>
          <div class="cs-glow"></div>
          <span class="cs-dance" data-dance="0">Idle</span>
        </div>
        <div class="cs-moves" data-moves="0"></div>
        <div class="cs-meta">
          <span class="cs-player">Player 1</span>
          <h2 class="cs-name" data-name="0">Ginger</h2>
          <p class="cs-tag" data-tag="0">Bare chest · yellow shorts</p>
          <p class="cs-keys">A / D cycle · Space ready</p>
          <button type="button" class="cs-ready" data-ready="0">Ready</button>
        </div>
      </section>
      <div class="cs-vs" aria-hidden="true">VS</div>
      <section class="cs-panel" data-slot="1">
        <div class="cs-frame">
          <canvas class="cs-canvas" data-canvas="1"></canvas>
          <div class="cs-glow"></div>
          <span class="cs-dance" data-dance="1">Sway</span>
        </div>
        <div class="cs-moves" data-moves="1"></div>
        <div class="cs-meta">
          <span class="cs-player">Player 2</span>
          <h2 class="cs-name" data-name="1">Pink</h2>
          <p class="cs-tag" data-tag="1">Pink pajamas · dark hair</p>
          <p class="cs-keys">← / → cycle · Enter ready</p>
          <button type="button" class="cs-ready" data-ready="1">Ready</button>
        </div>
      </section>
    </div>
    <footer class="cs-foot">
      <p class="cs-hint" data-hint>Both players — pick a look, then ready up</p>
    </footer>
  `;
  document.body.appendChild(root);

  const picks = [0, 1];
  const ready = [false, false];
  const moveIdx = [0, 1];
  const manual = [false, false]; // a test button was pressed — stop auto-cycling
  const portraits = [makePortrait(0), makePortrait(1)];

  const nameEls = [root.querySelector('[data-name="0"]'), root.querySelector('[data-name="1"]')];
  const tagEls = [root.querySelector('[data-tag="0"]'), root.querySelector('[data-tag="1"]')];
  const danceEls = [root.querySelector('[data-dance="0"]'), root.querySelector('[data-dance="1"]')];
  const readyBtns = [root.querySelector('[data-ready="0"]'), root.querySelector('[data-ready="1"]')];
  const panels = [root.querySelector('[data-slot="0"]'), root.querySelector('[data-slot="1"]')];
  const hintEl = root.querySelector('[data-hint]');
  const moveTrays = [root.querySelector('[data-moves="0"]'), root.querySelector('[data-moves="1"]')];

  // One test button per animation, per panel
  for (const slot of [0, 1]) {
    LOBBY_MOVES.forEach((m, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cs-move';
      if (m.id.startsWith('play')) btn.dataset.play = '1';
      btn.textContent = m.label;
      btn.addEventListener('click', () => {
        manual[slot] = true;
        moveIdx[slot] = i;
        refreshMoveLabel(slot);
      });
      moveTrays[slot].appendChild(btn);
    });
  }

  function refreshMoveLabel(slot) {
    const m = LOBBY_MOVES[moveIdx[slot]];
    danceEls[slot].textContent = m.label;
    portraits[slot].setMove(m.id);
    const btns = moveTrays[slot].children;
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', i === moveIdx[slot]);
    }
  }

  function refreshMeta(slot) {
    const s = STYLES[picks[slot]];
    nameEls[slot].textContent = s.name;
    tagEls[slot].textContent = s.tag;
    panels[slot].style.setProperty('--accent', s.accent);
    portraits[slot].setStyle(s.id);
    refreshMoveLabel(slot);
  }

  function setReady(slot, value) {
    ready[slot] = value;
    readyBtns[slot].classList.toggle('is-on', value);
    readyBtns[slot].textContent = value ? 'Ready!' : 'Ready';
    panels[slot].classList.toggle('is-ready', value);
    const both = ready[0] && ready[1];
    hintEl.textContent = both ? 'Here we go…' : 'Both players — pick a look, then ready up';
    if (both) {
      root.classList.add('is-leaving');
      window.setTimeout(() => {
        onConfirm(STYLES[picks[0]].id, STYLES[picks[1]].id);
        dispose();
      }, 520);
    }
  }

  function cycle(slot, dir) {
    if (ready[slot]) setReady(slot, false);
    picks[slot] = (picks[slot] + dir + STYLES.length) % STYLES.length;
    if (picks[0] === picks[1] && STYLES.length > 1) {
      picks[slot] = (picks[slot] + dir + STYLES.length) % STYLES.length;
    }
    refreshMeta(slot);
  }

  function cycleMove(slot) {
    manual[slot] = false;
    moveIdx[slot] = (moveIdx[slot] + 1) % LOBBY_MOVES.length;
    refreshMoveLabel(slot);
  }

  readyBtns[0].addEventListener('click', () => setReady(0, !ready[0]));
  readyBtns[1].addEventListener('click', () => setReady(1, !ready[1]));
  root.querySelector('[data-slot="0"] .cs-frame').addEventListener('click', () => cycle(0, 1));
  root.querySelector('[data-slot="1"] .cs-frame').addEventListener('click', () => cycle(1, 1));
  danceEls[0].addEventListener('click', (e) => {
    e.stopPropagation();
    cycleMove(0);
  });
  danceEls[1].addEventListener('click', (e) => {
    e.stopPropagation();
    cycleMove(1);
  });

  function onKey(e) {
    if (e.repeat) return;
    if (e.code === 'KeyA') cycle(0, -1);
    else if (e.code === 'KeyD') cycle(0, 1);
    else if (e.code === 'Space') {
      e.preventDefault();
      setReady(0, !ready[0]);
    } else if (e.code === 'ArrowLeft') cycle(1, -1);
    else if (e.code === 'ArrowRight') cycle(1, 1);
    else if (e.code === 'Enter' || e.code === 'ShiftRight') setReady(1, !ready[1]);
  }
  window.addEventListener('keydown', onKey);

  refreshMeta(0);
  refreshMeta(1);
  requestAnimationFrame(() => root.classList.add('is-in'));

  let live = true;
  let t0 = performance.now();
  let moveTimer = 0;

  function update() {
    if (!live) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - t0) / 1000);
    t0 = now;
    moveTimer += dt;
    if (moveTimer >= 3.8) {
      moveTimer = 0;
      if (!ready[0] && !manual[0]) cycleMove(0);
      if (!ready[1] && !manual[1]) cycleMove(1);
    }
    portraits[0].render(dt, now);
    portraits[1].render(dt, now);
  }

  function dispose() {
    live = false;
    window.removeEventListener('keydown', onKey);
    portraits[0].dispose();
    portraits[1].dispose();
    root.remove();
  }

  function makePortrait(slot) {
    const canvas = root.querySelector(`[data-canvas="${slot}"]`);
    const scene = new THREE.Scene();
    scene.background = null;

    const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 40);

    const hemi = new THREE.HemisphereLight(0xffe8d6, 0x4a2030, 0.95);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff2e4, 1.65);
    key.position.set(2.2, 3.4, 2.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xff9ec0, 0.85);
    rim.position.set(-2.4, 1.8, -1.2);
    scene.add(rim);
    const fill = new THREE.PointLight(0xffc8a0, 0.55, 8);
    fill.position.set(-0.6, 1.2, 1.8);
    scene.add(fill);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 48),
      new THREE.MeshLambertMaterial({ color: 0x3a1824, flatShading: true })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.01;
    scene.add(disc);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.0, 48),
      new THREE.MeshLambertMaterial({ color: 0x6b2f42, flatShading: true, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    scene.add(ring);

    let char = null;
    let yaw = slot === 0 ? 0.28 : -0.28;
    let move = LOBBY_MOVES[moveIdx[slot]].id;
    let moveT0 = performance.now();
    const _box = new THREE.Box3();
    const _size = new THREE.Vector3();
    const _center = new THREE.Vector3();
    const _yawQ = new THREE.Quaternion();
    const _rollQ = new THREE.Quaternion();
    const _up = new THREE.Vector3(0, 1, 0);
    const _right = new THREE.Vector3(1, 0, 0);

    function frameCamera() {
      if (!char) return;
      // Measure in rest pose so dances don't push framing around
      char.updateMatrixWorld(true);
      _box.setFromObject(char);
      // Include pedestal + headroom for overhead arms (yoga / stretch / wave)
      _box.min.y = Math.min(_box.min.y, -0.02);
      _box.max.y += 0.6;
      _box.min.x -= 0.35;
      _box.max.x += 0.35;
      _box.getSize(_size);
      _box.getCenter(_center);

      const vFov = (cam.fov * Math.PI) / 180;
      const fitH = _size.y * 1.08;
      const fitW = _size.x * 1.2;
      const distH = fitH / (2 * Math.tan(vFov / 2));
      const distW = fitW / (2 * Math.tan(vFov / 2) * cam.aspect);
      const dist = Math.max(distH, distW) * 1.12;

      const side = slot === 0 ? 0.35 : -0.35;
      cam.position.set(_center.x + side, _center.y + _size.y * 0.02, _center.z + dist);
      cam.lookAt(_center.x + side * 0.15, _center.y - _size.y * 0.02, _center.z);
      cam.updateProjectionMatrix();
    }

    function setStyle(styleId) {
      if (char) scene.remove(char);
      char = buildCharacter(styleId);
      char.position.set(0, 0, 0);
      char.rotation.y = yaw;
      scene.add(char);
      // Frame from a neutral idle pose
      animateLobby(char, { dt: 0, dance: 'idleBreathe', tempo: 0 });
      frameCamera();
    }

    function setMove(id) {
      move = id;
      moveT0 = performance.now();
      if (char?.userData?.anim) char.userData.anim.phase = 0;
    }

    const localRenderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    localRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    localRenderer.shadowMap.enabled = true;
    localRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    localRenderer.setClearColor(0x000000, 0);

    function resize() {
      const w = canvas.clientWidth || 420;
      const h = canvas.clientHeight || 520;
      localRenderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      frameCamera();
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    void renderer;

    return {
      setStyle,
      setMove,
      setDance: setMove,
      render(dt, now) {
        if (!char) return;
        const turn = Math.sin(now * 0.00045 + slot * 1.7) * 0.1;
        const time = (now - moveT0) / 1000;
        const extra = animatePreview(char, { dt, dance: move, tempo: 1, time });

        const baseYaw = yaw + turn + (extra.yawAdd || 0);
        _yawQ.setFromAxisAngle(_up, baseYaw);
        if (extra.roll) {
          _rollQ.setFromAxisAngle(_right, extra.roll);
          char.quaternion.copy(_yawQ).multiply(_rollQ);
        } else {
          char.quaternion.copy(_yawQ);
        }
        char.position.y = extra.y || 0;

        localRenderer.render(scene, cam);
      },
      dispose() {
        ro.disconnect();
        localRenderer.dispose();
        scene.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material.dispose();
          }
        });
      },
    };
  }

  return { update, dispose, get active() { return live; } };
}

export { STYLES, LOBBY_MOVES };
