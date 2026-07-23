import * as THREE from 'three';
import { buildCharacter, animateCharacter, animateLobby } from '../character.js';
import { buildStudio, STUDIO } from './level.js';
import { ThirdPersonCam } from './camera3p.js';
import { StudioBody } from './controller.js';
import { StudioInput } from './input.js';
import { StudioSessions, availableAt, CALM_TARGET } from './sessions.js';
import { StudioCat } from './catStudio.js';
import { StudioProps } from './props.js';
import { makeRoomId, roomFromUrl, inviteUrl, connectRoom } from './net.js';
import { buildOutside } from './outside.js';
import { applyYogaFlow } from './poseBlend.js';
import { StudioUI } from './ui.js';
import { sfx } from './sfx.js';

/**
 * Snuggle Studio — a tiny virtual yoga/massage clinic you open with one link.
 * Roles: no ?room in the URL → HOST (your studio, you run the simulation for
 * sessions / cat / props / scores). ?room=xyz → GUEST (you walk in the door).
 * Everyone simulates their own body; the host judges everything shared.
 */

// ---------------------------------------------------------------------------
// Role + room from the URL (the invite IS the product)
// ---------------------------------------------------------------------------
const urlRoom = roomFromUrl();
const IS_HOST = !urlRoom;
const ROOM = urlRoom || makeRoomId();
const SELF = IS_HOST ? 0 : 1;
const PEER = 1 - SELF;

// ---------------------------------------------------------------------------
// Boot overlay
// ---------------------------------------------------------------------------
let myStyle = 'man';
const bootEl = document.getElementById('boot');
const nameInput = document.getElementById('boot-name');
const goBtn = document.getElementById('boot-go');
const styleBtns = { man: document.getElementById('style-man'), woman: document.getElementById('style-woman') };

if (!IS_HOST) {
  document.getElementById('boot-sub').textContent =
    'You have been invited to a private studio session. Come on in.';
  goBtn.textContent = 'Step inside';
  document.getElementById('boot-note').textContent = 'The host is setting up the room.';
  nameInput.value = 'Pia';
  styleBtns.woman.classList.add('on');
  styleBtns.man.classList.remove('on');
  myStyle = 'woman';
}
for (const [style, btn] of Object.entries(styleBtns)) {
  btn.onclick = () => {
    myStyle = style;
    styleBtns.man.classList.toggle('on', style === 'man');
    styleBtns.woman.classList.toggle('on', style === 'woman');
  };
}
goBtn.onclick = () => {
  sfx.unlock();
  sfx.padStart();
  bootEl.classList.add('hide');
  start((nameInput.value || (IS_HOST ? 'Ginger' : 'Guest')).trim().slice(0, 16));
};

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------
function start(myName) {
  const ui = new StudioUI();
  ui.show();

  // ---- three.js scaffolding ----
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x2c2620);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const level = buildStudio(scene);
  const outside = buildOutside(scene);
  const cam = new ThirdPersonCam(innerWidth / innerHeight);
  const input = new StudioInput(renderer.domElement);
  const cat = new StudioCat(scene);
  const props = new StudioProps(scene);

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    cam.resize(innerWidth / innerHeight);
  });

  // ---- people ----
  const names = [];
  const styles = [];
  names[SELF] = myName;
  styles[SELF] = myStyle;

  const spawn = IS_HOST ? STUDIO.hostSpawn : STUDIO.guestSpawn;
  const body = new StudioBody(spawn.x, spawn.z, spawn.yaw);
  const meshes = [null, null];
  meshes[SELF] = buildCharacter(myStyle);
  scene.add(meshes[SELF]);

  const remote = { x: 0, z: 0, yaw: 0, tx: 0, tz: 0, tyaw: 0, speed: 0, present: false, lastSeen: 0 };

  function ensurePeerMesh() {
    if (meshes[PEER]) return;
    meshes[PEER] = buildCharacter(styles[PEER] || (PEER === 0 ? 'man' : 'woman'));
    scene.add(meshes[PEER]);
  }

  // ---- shared state ----
  const clock = () => performance.now() / 1000;
  let clockOffset = 0; // guest: hostNow ≈ localNow + offset
  const hostNow = () => clock() + (IS_HOST ? 0 : clockOffset);

  let snap = { calm: [0, 0], closed: false, lying: -1, yoga: [null, null], massage: null };
  let bannerText = '';
  let statusText = '';
  let guestPresent = false;
  const pendingActs = [];

  // ---- host simulation objects ----
  const sessions = IS_HOST
    ? new StudioSessions({
        clock,
        toast: (m) => {
          ui.toast(m);
          net.send({ t: 'fx', kind: 'toast', msg: m });
        },
        chime: (k) => {
          sfx.chime(k);
          net.send({ t: 'fx', kind: 'chime', v: k });
        },
        onCalm: (id, total) => {
          if (total >= CALM_TARGET && !sessions.closed) {
            sessions.closed = true;
            bannerText = `SESSION COMPLETE\n${names[id] || 'Someone'} leaves glowing`;
            sfx.complete();
          }
        },
      })
    : null;

  function doRematch() {
    if (!IS_HOST) return net.send({ t: 'act', kind: 'rematch' });
    sessions.reset();
    bannerText = '';
    ui.toast('Fresh towels, fresh start — the studio reopens');
    net.send({ t: 'fx', kind: 'toast', msg: 'Fresh towels, fresh start — the studio reopens' });
  }
  ui.onRematch(doRematch);

  // ---- networking ----
  const net = connectRoom(ROOM, {
    onOpen: () => {
      net.send({ t: 'hi', id: SELF, name: myName, style: myStyle });
    },
    onDrop: () => {
      if (!IS_HOST) bannerText = 'The studio closed its doors';
    },
    onMsg: (m) => {
      if (m.id === SELF) return; // BroadcastChannel echoes to everyone
      remote.lastSeen = clock();

      if (m.t === 'hi') {
        const firstHello = !remote.present;
        names[m.id] = m.name;
        styles[m.id] = m.style;
        remote.present = true;
        ensurePeerMesh();
        if (IS_HOST) {
          guestPresent = true;
          if (firstHello) {
            sfx.doorBell();
            ui.toast(`${m.name} arrived — welcome them in`);
            net.send({ t: 'hi', id: SELF, name: myName, style: myStyle });
          }
        } else {
          ui.setStudioName(`${m.name}'s Studio`);
        }
      } else if (m.t === 'pose') {
        remote.present = true;
        ensurePeerMesh();
        remote.tx = m.x;
        remote.tz = m.z;
        remote.tyaw = m.yaw;
        remote.speed = m.speed;
      } else if (m.t === 'state' && !IS_HOST) {
        const sample = m.now - clock();
        clockOffset = clockOffset === 0 ? sample : clockOffset + (sample - clockOffset) * 0.2;
        snap = m.snap;
        bannerText = m.banner;
        statusText = m.status;
        guestPresent = m.guestPresent;
        if (m.names[0]) {
          names[0] = m.names[0];
          styles[0] = m.styles[0];
        }
        cat.applySnap(m.cat);
        props.applySnap(m.props);
      } else if (m.t === 'act' && IS_HOST) {
        handleGuestAct(m);
      } else if (m.t === 'fx' && !IS_HOST) {
        if (m.kind === 'toast') ui.toast(m.msg);
        else if (m.kind === 'chime') sfx.chime(m.v);
      }
    },
  });

  function handleGuestAct(m) {
    const pos = { x: remote.tx, z: remote.tz };
    if (m.kind === 'interact') {
      if (sessions.busy(PEER)) sessions.beat(PEER);
      else sessions.tryStart(PEER, m.pos || pos, true);
    } else if (m.kind === 'grab') {
      if (!sessions.busy(PEER)) props.grabOrThrow(PEER, m.pos || pos, m.yaw ?? remote.tyaw);
    } else if (m.kind === 'leave') {
      sessions.leave(PEER);
    } else if (m.kind === 'rematch') {
      doRematch();
    }
  }

  // ---- shopfront ----
  ui.setStudioName(IS_HOST ? `${myName}'s Studio` : 'Studio');
  ui.setInvite(inviteUrl(ROOM), (m) => ui.toast(m));
  if (!IS_HOST) document.getElementById('invite-btn').style.display = 'none';

  // ---- station helpers ----
  function myBusy() {
    if (IS_HOST) return sessions.busy(SELF);
    if (snap.yoga.some((s) => s && s.who === SELF)) return 'yoga';
    if (snap.lying === SELF) return 'lie';
    if (snap.massage && snap.massage.giver === SELF) return 'give';
    return null;
  }

  /** Where snapshot says a player is stationed, or null → free-roaming. */
  function stationFor(id) {
    const ys = snap.yoga.find((s) => s && s.who === id);
    if (ys) {
      const mat = STUDIO.mats[ys.mat];
      return { kind: 'yoga', x: mat.x, z: mat.z, yaw: mat.yaw, ys };
    }
    if (snap.lying === id) {
      const t = STUDIO.table;
      return { kind: 'lie', x: t.x, z: t.z, yaw: 0 };
    }
    if (snap.massage && snap.massage.giver === id) {
      const gs = STUDIO.table.giveSpot;
      return { kind: 'give', x: gs.x, z: gs.z, yaw: gs.yaw };
    }
    return null;
  }

  // Per-player pose-flow memory so transitions know what they are leaving
  const flowAnim = [{ last: null, from: null }, { last: null, from: null }];

  function renderPerson(id, dt) {
    const mesh = meshes[id];
    if (!mesh) return;
    const st = stationFor(id);
    if (st?.kind !== 'yoga') {
      flowAnim[id].last = null;
      flowAnim[id].from = null;
    }
    if (st) {
      mesh.rotation.set(0, st.yaw, 0);
      if (st.kind === 'lie') {
        // face-down on the table, head at the cradle
        mesh.rotation.set(Math.PI / 2, 0, 0);
        mesh.position.set(st.x, STUDIO.table.topY + 0.2, st.z - 0.85);
        animateLobby(mesh, { dt, dance: 'idleBreathe', tempo: 0.5 });
      } else if (st.kind === 'give') {
        mesh.position.set(st.x, 0, st.z);
        animateLobby(mesh, { dt, dance: 'idleSway', tempo: 0.8 });
      } else {
        mesh.position.set(st.x, 0, st.z);
        const ys = st.ys;
        const fa = flowAnim[id];
        if (fa.last !== ys.poseId) {
          fa.from = fa.last ?? 'idleBreathe'; // first pose flows in from a standing breath
          fa.last = ys.poseId;
        }
        // Ease into the pose across the wind-up; settle exactly on the beat.
        // Early presses / misses push beatAt later, so the character drifts
        // back and re-approaches — the transition IS the rhythm cue.
        const t = ys.phase === 'hold'
          ? 1
          : THREE.MathUtils.clamp(1 - (ys.beatAt - hostNow()) / ys.dur, 0, 1);
        applyYogaFlow(mesh, { dt, from: fa.from, to: ys.poseId, t });
      }
      return;
    }
    mesh.rotation.x = 0;
    if (id === SELF) {
      mesh.position.set(body.x, 0, body.z);
      mesh.rotation.y = body.yaw;
      animateCharacter(mesh, { dt, moving: body.speed > 0.35, grounded: true, speed: body.speed });
    } else {
      const k = 1 - Math.exp(-12 * dt);
      remote.x += (remote.tx - remote.x) * k;
      remote.z += (remote.tz - remote.z) * k;
      let dyaw = remote.tyaw - remote.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      remote.yaw += dyaw * k;
      mesh.position.set(remote.x, 0, remote.z);
      mesh.rotation.y = remote.yaw;
      animateCharacter(mesh, { dt, moving: remote.speed > 0.35, grounded: true, speed: remote.speed });
    }
  }

  // ---- beat rings over stations ----
  function makeRings(x, y, z) {
    const g = new THREE.Group();
    const target = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.035, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 })
    );
    target.rotation.x = Math.PI / 2;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.02, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0xfff4dc, transparent: true, opacity: 0.75 })
    );
    halo.rotation.x = Math.PI / 2;
    g.add(target, halo);
    g.position.set(x, y, z);
    g.visible = false;
    scene.add(g);
    return { g, target, halo };
  }
  const matRings = STUDIO.mats.map((m) => makeRings(m.x, 2.05, m.z));
  const tableRings = makeRings(STUDIO.table.x, 1.95, STUDIO.table.z);

  function updateRings(rings, beat) {
    if (!beat) {
      rings.g.visible = false;
      return;
    }
    rings.g.visible = true;
    const remain = beat.beatAt - hostNow();
    if (beat.phase === 'hold') {
      rings.halo.visible = false;
      rings.target.material.color.setHex(0x9fe0a0);
      rings.target.scale.setScalar(1 + Math.sin(clock() * 6) * 0.06);
    } else {
      rings.halo.visible = true;
      rings.target.material.color.setHex(Math.abs(remain) < 0.5 ? 0xffd27a : 0xfff4dc);
      rings.target.scale.setScalar(1);
      const f = THREE.MathUtils.clamp(remain / beat.dur, 0, 1);
      rings.halo.scale.setScalar(1 + f * 2.3);
      rings.halo.material.opacity = 0.25 + (1 - f) * 0.55;
    }
  }

  // ---- debug hooks (used by tests; harmless in play) ----
  window.__studio = {
    room: ROOM,
    role: IS_HOST ? 'host' : 'guest',
    move: (x, z) => {
      input.virtualMove.x = x;
      input.virtualMove.z = z;
    },
    warp: (x, z) => {
      body.x = x;
      body.z = z;
    },
    act: (kind) => pendingActs.push(kind),
    state: () => ({
      role: IS_HOST ? 'host' : 'guest',
      room: ROOM,
      transport: net.name(),
      pos: { x: +body.x.toFixed(2), z: +body.z.toFixed(2) },
      busy: myBusy(),
      snap,
      guestPresent,
      names: [...names],
      banner: bannerText,
    }),
  };

  // ---- main loop ----
  let last = performance.now();
  let poseTimer = 0;
  let stateTimer = 0;

  function frame(nowMs) {
    requestAnimationFrame(frame);
    step(nowMs);
  }

  function step(nowMs) {
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    if (dt <= 0) return;
    last = nowMs;
    const inp = input.consume();
    while (pendingActs.length) {
      const k = pendingActs.shift();
      if (k === 'interact') inp.interactPressed = true;
      if (k === 'grab') inp.grabPressed = true;
    }

    const busy = myBusy();

    // Walking away is how you politely end anything
    if (busy && inp.moving) {
      if (IS_HOST) sessions.leave(SELF);
      else net.send({ t: 'act', kind: 'leave' });
    }

    body.update(dt, inp, cam.yaw, level.colliders, !!busy);

    if (inp.interactPressed) {
      if (IS_HOST) {
        if (sessions.busy(SELF)) sessions.beat(SELF);
        else sessions.tryStart(SELF, body, guestPresent);
      } else {
        net.send({ t: 'act', kind: 'interact', pos: { x: body.x, z: body.z } });
      }
    }
    if (inp.grabPressed && !busy) {
      if (IS_HOST) props.grabOrThrow(SELF, body, body.yaw);
      else net.send({ t: 'act', kind: 'grab', pos: { x: body.x, z: body.z }, yaw: body.yaw });
    }

    // ---- host simulation ----
    if (IS_HOST) {
      sessions.update();

      const claimedMat = cat.update(dt, sessions.yoga, clock());
      if (claimedMat >= 0 && sessions.yoga[claimedMat]) {
        sessions.leave(sessions.yoga[claimedMat].who, 'cat');
        sfx.meow();
        net.send({ t: 'fx', kind: 'chime', v: 'miss' });
      }

      const bodies = [];
      bodies[SELF] = { x: body.x, z: body.z, yaw: body.yaw, busy: !!sessions.busy(SELF) };
      if (remote.present) bodies[PEER] = { x: remote.x, z: remote.z, yaw: remote.yaw, busy: !!sessions.busy(PEER) };
      for (const id of props.update(dt, bodies)) sessions.leave(id, 'prop');

      snap = sessions.snapshot();

      statusText = sessions.closed
        ? 'Closing up — session complete'
        : snap.massage || snap.lying >= 0
          ? 'On the table'
          : snap.yoga.some(Boolean)
            ? 'Class in session'
            : guestPresent
              ? 'Open — guest inside'
              : 'Open — waiting for a guest';

      // Guest heartbeat drop
      if (remote.present && clock() - remote.lastSeen > 6) {
        remote.present = false;
        guestPresent = false;
        sessions.leave(PEER);
        ui.toast(`${names[PEER] || 'Your guest'} slipped out`);
      }

      stateTimer -= dt;
      if (stateTimer <= 0) {
        stateTimer = 1 / 12;
        net.send({
          t: 'state',
          id: SELF,
          now: clock(),
          snap,
          cat: cat.snapshot(),
          props: props.snapshot(),
          names: [...names],
          styles: [...styles],
          guestPresent,
          status: statusText,
          banner: bannerText,
        });
      }
    } else {
      cat.phase += dt;
      cat.pose(dt);
      if (remote.present && clock() - remote.lastSeen > 6) {
        remote.present = false;
        bannerText = 'The studio closed its doors';
      }
    }

    // ---- everyone: outgoing pose ----
    poseTimer -= dt;
    if (poseTimer <= 0) {
      poseTimer = 1 / 15;
      net.send({
        t: 'pose',
        id: SELF,
        x: +body.x.toFixed(3),
        z: +body.z.toFixed(3),
        yaw: +body.yaw.toFixed(3),
        speed: +body.speed.toFixed(2),
      });
    }

    // ---- render ----
    outside.update(dt);
    renderPerson(SELF, dt);
    if (remote.present) renderPerson(PEER, dt);
    if (meshes[PEER]) meshes[PEER].visible = remote.present;
    props.render();
    if (IS_HOST) cat.pose(dt);

    snap.yoga.forEach((ys, m) => updateRings(matRings[m], ys));
    updateRings(tableRings, snap.massage);

    // Class light breathes while any flow runs
    const anyFlow = snap.yoga.some(Boolean);
    level.classLight.intensity += ((anyFlow ? 1.1 + Math.sin(nowMs / 700) * 0.25 : 0.55) - level.classLight.intensity) * 0.05;

    // Camera: soft session framing (with a slow cinematic drift), else follow
    const st = stationFor(SELF);
    const focus = st
      ? {
          x: st.x,
          z: st.z,
          y: 1.0,
          camYaw: st.yaw + Math.PI + 0.55 + Math.sin(nowMs / 7000) * 0.55,
          camDist: 4.6,
        }
      : null;
    cam.update(dt, body, inp, focus);
    renderer.render(scene, cam.cam);

    // ---- HUD ----
    updateHud();
  }

  function updateHud() {
    ui.setCalm(names, snap.calm, SELF);
    ui.setStatus(statusText || (IS_HOST ? 'Opening up…' : 'Walking in…'));
    ui.setGuestLine(
      IS_HOST
        ? remote.present
          ? `${names[PEER] || 'Guest'} is in the studio`
          : 'Waiting for a guest — copy the invite'
        : `Visiting ${names[0] ? names[0] + "'s studio" : 'the studio'}`
    );
    ui.banner(bannerText, !!bannerText);

    const busy = myBusy();
    if (busy === 'yoga') {
      const ys = snap.yoga.find((s) => s && s.who === SELF);
      ui.setSession({
        title: ys.poseLabel,
        count: `POSE ${ys.idx + 1} / ${ys.total}`,
        hint: ys.phase === 'hold' ? 'Hold… and breathe' : 'Confirm as the halo meets the gold ring — Space / Ⓐ',
        frac: ys.idx / ys.total,
      });
    } else if (busy === 'give') {
      const ms = snap.massage;
      ui.setSession({
        title: 'Giving a massage',
        count: `TOUCH ${ms.idx + 1} / ${ms.total}`,
        hint: 'Slow hands — press on the gold ring',
        frac: ms.idx / ms.total,
      });
    } else if (busy === 'lie') {
      ui.setSession({
        title: 'Receiving',
        count: 'ON THE TABLE',
        hint: 'Just breathe. Walk away when you are done.',
        frac: snap.massage ? snap.massage.idx / snap.massage.total : 0,
      });
      ui.setPrompt(null);
    }
    if (!busy) {
      ui.setSession(null);
      const avail = availableAt(
        { yogaOccupied: snap.yoga.map(Boolean), lying: snap.lying, massageActive: !!snap.massage },
        SELF,
        body,
        guestPresent
      );
      if (snap.closed) ui.setPrompt(null);
      else if (avail && avail.kind !== 'tableSolo') ui.setPrompt(`Space / Ⓐ — ${avail.label}`);
      else if (avail) ui.setPrompt(avail.label);
      else if (props.heldIndex(SELF) >= 0) ui.setPrompt('F / Ⓧ — toss the bolster');
      else ui.setPrompt(null);
    } else if (busy !== 'lie') {
      ui.setPrompt(null);
    }
  }

  requestAnimationFrame(frame);
  // rAF stops in hidden tabs, which would freeze the host's whole studio and
  // starve heartbeats. Keep simulating (browsers clamp this to ~1Hz hidden —
  // enough to stay present and keep sessions honest).
  setInterval(() => {
    if (document.hidden) step(performance.now());
  }, 350);
}
