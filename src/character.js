import * as THREE from 'three';
import { COLORS } from './config.js';

/**
 * Low-poly characters with a full joint skeleton:
 * hips → spine/chest → neck/head
 *        ↘ shoulders → upperArm → elbow → forearm → wrist → hand
 *        ↘ hips → thigh → knee → shin → ankle → foot
 *
 * style: 'man' (ginger, yellow shorts) | 'woman' (dark hair, pink pajamas)
 */
export function buildCharacter(style = 'man') {
  const isMan = style === 'man';
  const skinHex = isMan ? COLORS.manSkin : COLORS.womanSkin;
  const clothHex = isMan ? COLORS.shorts : COLORS.pajama;
  const clothDark = isMan ? COLORS.shortsPattern : COLORS.pajamaDark;
  const hairHex = isMan ? COLORS.manHair : COLORS.womanHair;

  const skin = mat(skinHex);
  const cloth = mat(clothHex);
  const clothB = mat(clothDark);
  const hair = mat(hairHex);
  const dark = mat(0x1a1210);
  const white = mat(0xf5f0ea);

  const root = new THREE.Group();

  // --- pelvis / hips ---
  const hips = new THREE.Group();
  hips.name = 'hips';
  root.add(hips);

  const pelvis = mesh(new THREE.BoxGeometry(0.42, 0.16, 0.26), isMan ? cloth : cloth);
  pelvis.position.y = 0.08;
  hips.add(pelvis);

  // --- legs (hip → thigh → knee → shin → ankle → foot) ---
  const legL = makeLeg(skin, cloth, isMan, -1);
  const legR = makeLeg(skin, cloth, isMan, 1);
  hips.add(legL, legR);

  // --- spine chain ---
  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.y = 0.16;
  hips.add(spine);

  const torso = new THREE.Group();
  torso.name = 'chest';
  torso.position.y = 0.28;
  spine.add(torso);

  if (isMan) {
    const chest = mesh(new THREE.BoxGeometry(0.48, 0.42, 0.28), skin);
    chest.position.y = 0.06;
    torso.add(chest);
    const belly = mesh(new THREE.BoxGeometry(0.44, 0.18, 0.26), skin);
    belly.position.y = -0.22;
    torso.add(belly);
    const shorts = mesh(new THREE.BoxGeometry(0.5, 0.28, 0.32), cloth);
    shorts.position.y = 0.06;
    hips.add(shorts);
    const stripe = mesh(new THREE.BoxGeometry(0.52, 0.08, 0.34), clothB);
    stripe.position.y = 0.14;
    hips.add(stripe);
  } else {
    const top = mesh(new THREE.BoxGeometry(0.5, 0.46, 0.3), cloth);
    top.position.y = 0.04;
    torso.add(top);
    const hem = mesh(new THREE.BoxGeometry(0.52, 0.1, 0.32), clothB);
    hem.position.y = -0.2;
    torso.add(hem);
    const pants = mesh(new THREE.BoxGeometry(0.48, 0.26, 0.3), cloth);
    pants.position.y = 0.06;
    hips.add(pants);
  }

  // --- clavicles / shoulders sit outside the ribcage so arms clear the torso ---
  const shoulderL = makeArm(skin, isMan ? skin : cloth, -1);
  const shoulderR = makeArm(skin, isMan ? skin : cloth, 1);
  torso.add(shoulderL, shoulderR);

  // Aliases used by gameplay / hug code
  const armL = shoulderL;
  const armR = shoulderR;

  // --- neck + head ---
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.y = 0.3;
  torso.add(neck);
  const neckMesh = mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), skin);
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = 0.22;
  neck.add(head);

  const skull = mesh(new THREE.BoxGeometry(0.42, 0.4, 0.38), skin);
  head.add(skull);

  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), white);
    eye.position.set(s * 0.1, 0.05, 0.2);
    head.add(eye);
    const pupil = mesh(new THREE.BoxGeometry(0.045, 0.045, 0.04), dark);
    pupil.position.set(s * 0.1, 0.05, 0.23);
    head.add(pupil);
  }

  const nose = mesh(new THREE.BoxGeometry(0.07, 0.06, 0.08), skin);
  nose.position.set(0, -0.02, 0.22);
  head.add(nose);

  if (isMan) {
    const hairCap = mesh(new THREE.BoxGeometry(0.46, 0.2, 0.4), hair);
    hairCap.position.y = 0.18;
    head.add(hairCap);
    const fringe = mesh(new THREE.BoxGeometry(0.44, 0.1, 0.16), hair);
    fringe.position.set(0, 0.1, 0.2);
    head.add(fringe);
    const beard = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.22), mat(COLORS.manBeard));
    beard.position.set(0, -0.2, 0.08);
    head.add(beard);
  } else {
    const hairCap = mesh(new THREE.BoxGeometry(0.48, 0.22, 0.42), hair);
    hairCap.position.y = 0.16;
    head.add(hairCap);
    for (const s of [-1, 1]) {
      const lock = mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), hair);
      lock.position.set(s * 0.22, -0.2, -0.04);
      head.add(lock);
    }
    const bang = mesh(new THREE.BoxGeometry(0.42, 0.12, 0.14), hair);
    bang.position.set(0, 0.1, 0.2);
    head.add(bang);
  }

  // Plant feet on y=0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  hips.position.y -= box.min.y;
  const hipY = hips.position.y;

  root.updateMatrixWorld(true);
  const bound = new THREE.Box3().setFromObject(root);
  const boundSize = new THREE.Vector3();
  const boundCenter = new THREE.Vector3();
  bound.getSize(boundSize);
  bound.getCenter(boundCenter);

  const hugHandL = mesh(new THREE.BoxGeometry(0.16, 0.13, 0.1), skin);
  const hugHandR = mesh(new THREE.BoxGeometry(0.16, 0.13, 0.1), skin);
  hugHandL.visible = false;
  hugHandR.visible = false;
  root.add(hugHandL, hugHandR);

  const mats = [];
  root.traverse((o) => {
    if (o.isMesh && o.material) mats.push(o.material);
  });

  root.userData = {
    style,
    hips,
    spine,
    torso,
    neck,
    head,
    legL,
    legR,
    armL,
    armR,
    shoulderL,
    shoulderR,
    hugHandL,
    hugHandR,
    hipY,
    torsoMat: cloth,
    mats,
    anim: { phase: 0, roll: 0 },
    baseArmL: armL.position.clone(),
    baseArmR: armR.position.clone(),
    baseLegL: legL.position.clone(),
    baseLegR: legR.position.clone(),
    baseHead: head.position.clone(),
    boundSize: boundSize.clone(),
    boundCenter: boundCenter.clone(),
    skeleton: true,
  };

  root.scale.setScalar(1.2);
  root.userData.baseScale = 1.2;
  // Recompute bounds after scale (local unscaled stored; camera uses world box)
  return root;
}

function mat(hex) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
}

function mesh(geo, material) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  return m;
}

/**
 * Arm chain: shoulder → upperArm → elbow → forearm → wrist → hand
 * side: -1 left, +1 right. Shoulder sits outside the chest so swings clear the torso.
 */
function makeArm(skinMat, sleeveMat, side) {
  const shoulder = new THREE.Group();
  shoulder.name = side < 0 ? 'shoulderL' : 'shoulderR';
  // Outside the ribcage — pivot clears torso when arms swing
  shoulder.position.set(side * 0.32, 0.14, 0);

  const upper = new THREE.Group();
  upper.name = side < 0 ? 'upperArmL' : 'upperArmR';
  shoulder.add(upper);

  const u = mesh(new THREE.BoxGeometry(0.15, 0.26, 0.15), sleeveMat);
  u.position.set(side * 0.02, -0.13, 0);
  upper.add(u);

  const lower = new THREE.Group();
  lower.name = side < 0 ? 'elbowL' : 'elbowR';
  lower.position.y = -0.26;
  upper.add(lower);

  const forearm = mesh(new THREE.BoxGeometry(0.13, 0.22, 0.13), skinMat);
  forearm.position.y = -0.11;
  lower.add(forearm);

  const wrist = new THREE.Group();
  wrist.name = side < 0 ? 'wristL' : 'wristR';
  wrist.position.y = -0.24;
  lower.add(wrist);

  const hand = mesh(new THREE.BoxGeometry(0.15, 0.11, 0.15), skinMat);
  hand.position.y = -0.05;
  wrist.add(hand);

  // Rest: slight outward hang so default pose doesn't clip the sides
  shoulder.rotation.z = side * 0.28;

  shoulder.userData.upper = upper;
  shoulder.userData.lower = lower;
  shoulder.userData.wrist = wrist;
  shoulder.userData.hand = hand;
  shoulder.userData.side = side;
  return shoulder;
}

/**
 * Leg chain: hip → thigh → knee → shin → ankle → foot
 */
function makeLeg(skinMat, clothMat, isMan, side) {
  const hip = new THREE.Group();
  hip.name = side < 0 ? 'hipL' : 'hipR';
  hip.position.set(side * 0.15, 0.02, 0);

  const upper = new THREE.Group();
  upper.name = side < 0 ? 'thighL' : 'thighR';
  hip.add(upper);

  const thighMat = isMan ? skinMat : clothMat;
  const u = mesh(new THREE.BoxGeometry(0.17, 0.3, 0.17), thighMat);
  u.position.y = -0.15;
  upper.add(u);

  const lower = new THREE.Group();
  lower.name = side < 0 ? 'kneeL' : 'kneeR';
  lower.position.y = -0.3;
  upper.add(lower);

  const shinMat = isMan ? skinMat : clothMat;
  const shin = mesh(new THREE.BoxGeometry(0.15, 0.28, 0.15), shinMat);
  shin.position.y = -0.14;
  lower.add(shin);

  const ankle = new THREE.Group();
  ankle.name = side < 0 ? 'ankleL' : 'ankleR';
  ankle.position.y = -0.3;
  lower.add(ankle);

  const foot = mesh(new THREE.BoxGeometry(0.17, 0.09, 0.26), skinMat);
  foot.position.set(0, -0.02, 0.05);
  ankle.add(foot);

  hip.userData.upper = upper;
  hip.userData.lower = lower;
  hip.userData.ankle = ankle;
  hip.userData.foot = foot;
  hip.userData.side = side;
  return hip;
}

/**
 * Pin the rider's hug hands onto the mount's face (over the eyes).
 */
export function poseHugCling(riderRoot, mountRoot) {
  const rd = riderRoot?.userData;
  const md = mountRoot?.userData;
  if (!rd?.hugHandL || !md?.head) return;

  if (rd.hugHandL.parent !== md.head) {
    md.head.add(rd.hugHandL);
    md.head.add(rd.hugHandR);
  }
  rd.hugHandL.visible = true;
  rd.hugHandR.visible = true;
  rd.hugHandL.position.set(-0.1, 0.04, 0.24);
  rd.hugHandR.position.set(0.1, 0.04, 0.24);
}

/** Re-home the hug hands onto the rider and hide them after a hug ends. */
export function clearHugCling(root) {
  const d = root?.userData;
  if (!d?.hugHandL) return;
  if (d.hugHandL.parent !== root) {
    root.add(d.hugHandL);
    root.add(d.hugHandR);
  }
  d.hugHandL.visible = false;
  d.hugHandR.visible = false;
}

/** Reset skeleton to bind pose before applying a new animation frame. */
function resetSkeleton(d) {
  const { hips, spine, torso, neck, head, legL, legR, armL, armR } = d;
  const hipBaseY = hips.userData.baseY ?? (hips.userData.baseY = hips.position.y);

  hips.position.y = hipBaseY;
  hips.rotation.set(0, 0, 0);
  if (spine) spine.rotation.set(0, 0, 0);
  torso.rotation.set(0, 0, 0);
  if (neck) neck.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);

  for (const limb of [armL, armR, legL, legR]) {
    limb.rotation.set(0, 0, 0);
    limb.quaternion.identity();
    if (limb.userData.upper) limb.userData.upper.rotation.set(0, 0, 0);
    if (limb.userData.lower) limb.userData.lower.rotation.set(0, 0, 0);
    if (limb.userData.wrist) limb.userData.wrist.rotation.set(0, 0, 0);
    if (limb.userData.ankle) limb.userData.ankle.rotation.set(0, 0, 0);
  }

  if (d.baseArmL) {
    armL.position.copy(d.baseArmL);
    armR.position.copy(d.baseArmR);
  }
  if (d.baseLegL) {
    legL.position.copy(d.baseLegL);
    legR.position.copy(d.baseLegR);
  }
  if (d.baseHead) head.position.copy(d.baseHead);

  // Rest hang: arms clear the torso (outward = -Z for left, +Z for right)
  armL.rotation.z = -0.28;
  armR.rotation.z = 0.28;
  setLimb(legL, 0, 0);
  setLimb(legR, 0, 0);
  setLimb(armL, 0.05, 0.12);
  setLimb(armR, 0.05, 0.12);

  return hipBaseY;
}

/**
 * Pose arm with clip-safe shoulder abduction.
 * shoulderZ is "outward amount" (positive = away from body for both sides).
 */
function poseArm(limb, { shoulderX = 0, shoulderY = 0, shoulderOut = 0.28, upperX = 0, lowerX = 0, wristX = 0 } = {}) {
  const side = limb.userData.side ?? (limb.position.x < 0 ? -1 : 1);
  // Positive Z rotation swings a hanging arm toward +X, so "outward" for the
  // left arm (-X side) is negative Z and vice versa: z = side * shoulderOut.
  limb.rotation.set(shoulderX, shoulderY, side * shoulderOut);
  setLimb(limb, upperX, lowerX);
  if (limb.userData.wrist) limb.userData.wrist.rotation.x = wristX;
}

function setLimb(limb, upperX, lowerX) {
  if (!limb?.userData?.upper) return;
  limb.userData.upper.rotation.x = upperX;
  limb.userData.lower.rotation.x = lowerX;
}

/** Smooth 0→1 ramp between edges a..b. */
function smooth01(t, a, b) {
  if (b <= a) return t >= b ? 1 : 0;
  const x = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Pose the character from gameplay state.
 */
export function animateCharacter(root, s) {
  const d = root.userData;
  if (!d?.hips) return;

  const { hips, torso, head, legL, legR, armL, armR, anim, neck } = d;
  anim.phase += s.dt * (s.moving && s.grounded ? 10 + s.speed * 0.4 : 2.2);
  const p = anim.phase;

  const hipBaseY = resetSkeleton(d);
  if (s.pose !== 'hugRide') clearHugCling(root);

  if (s.pose === 'hugRide') {
    const steer = THREE.MathUtils.clamp(s.headLean || 0, -1, 1);
    const hs = s.headSteer ?? 0.55;

    hips.position.y = hipBaseY + 0.02;
    hips.rotation.x = 0.18;
    hips.rotation.z = steer * 0.03;
    torso.rotation.x = 0.14;
    torso.rotation.y = steer * 0.06;
    torso.rotation.z = -steer * 0.04;

    head.position.set(0.06, 0.2, 0.04);
    head.rotation.x = 0.22;
    head.rotation.y = 0.2 + steer * hs;
    head.rotation.z = -0.08 - steer * 0.08;

    armL.position.set(-0.3, 0.16, 0.1);
    armR.position.set(0.3, 0.16, 0.1);
    poseArm(armL, { shoulderY: 0.35, shoulderOut: 0.15, upperX: -1.35, lowerX: -0.3 });
    poseArm(armR, { shoulderY: -0.35, shoulderOut: 0.15, upperX: -1.35, lowerX: -0.3 });

    legL.position.set(-0.16, 0, 0.06);
    legR.position.set(0.16, 0, 0.06);
    legL.rotation.set(0, -0.4, 0);
    legR.rotation.set(0, 0.4, 0);
    setLimb(legL, -1.35, 1.9);
    setLimb(legR, -1.35, 1.9);
    return;
  }

  if (s.pose === 'hugMount') {
    const fight = !!s.struggling;
    const thrash = fight ? Math.sin(p * 11) : Math.sin(p * 2) * 0.1;

    hips.rotation.x = 0.02 + (fight ? thrash * 0.05 : 0);
    hips.rotation.z = thrash * (fight ? 0.08 : 0.02);
    torso.rotation.x = 0.04;
    torso.rotation.y = thrash * (fight ? 0.1 : 0.02);
    head.rotation.x = 0.22;
    head.rotation.y = thrash * (fight ? 0.15 : 0.03);

    poseArm(armL, {
      shoulderX: 0.45 + (fight ? thrash * 0.2 : 0),
      shoulderY: 0.15,
      shoulderOut: 0.22,
      upperX: 0.65,
      lowerX: 1.0,
    });
    poseArm(armR, {
      shoulderX: 0.45 - (fight ? thrash * 0.2 : 0),
      shoulderY: -0.15,
      shoulderOut: 0.22,
      upperX: 0.65,
      lowerX: 1.0,
    });
    setLimb(legL, 0.1, 0.12);
    setLimb(legR, 0.08, 0.1);
    return;
  }

  if (s.dodging) {
    // Forward roll: dive → tucked ball → spring to feet (driven by dodgeT 0..1)
    const t = THREE.MathUtils.clamp(s.dodgeT ?? anim.roll ?? 0, 0, 1);
    anim.roll = t;
    const dive = smooth01(t, 0, 0.18);
    const tuck = smooth01(t, 0.1, 0.32) * (1 - smooth01(t, 0.72, 0.92));
    const spring = smooth01(t, 0.78, 1);

    hips.position.y = hipBaseY - 0.1 * dive - 0.22 * tuck + 0.08 * spring;
    hips.rotation.x = 0.45 * dive + 1.05 * tuck - 0.15 * spring;
    hips.rotation.z = Math.sin(t * Math.PI * 2) * 0.06 * tuck;
    torso.rotation.x = 0.5 * dive + 0.95 * tuck - 0.1 * spring;
    if (neck) neck.rotation.x = 0.35 * tuck;
    head.rotation.x = 0.55 * dive + 1.15 * tuck; // chin hard into chest
    head.rotation.y = Math.sin(t * 8) * 0.04 * tuck;

    // Arms wrap the shins — never a T-pose abduct
    poseArm(armL, {
      shoulderX: 0.55 * dive + 1.05 * tuck - 0.2 * spring,
      shoulderY: 0.15 + 0.45 * tuck,
      shoulderOut: 0.12 + 0.2 * tuck,
      upperX: 0.7 * dive + 1.45 * tuck,
      lowerX: 1.1 * dive + 1.55 * tuck,
      wristX: 0.3 * tuck,
    });
    poseArm(armR, {
      shoulderX: 0.55 * dive + 1.05 * tuck - 0.2 * spring,
      shoulderY: -(0.15 + 0.45 * tuck),
      shoulderOut: 0.12 + 0.2 * tuck,
      upperX: 0.7 * dive + 1.45 * tuck,
      lowerX: 1.1 * dive + 1.55 * tuck,
      wristX: 0.3 * tuck,
    });

    // Knees yanked into the chest, then plant on the spring-up
    setLimb(legL, 0.55 * dive + 1.35 * tuck - 0.35 * spring, 0.7 * dive + 1.65 * tuck - 0.4 * spring);
    setLimb(legR, 0.5 * dive + 1.3 * tuck - 0.3 * spring, 0.65 * dive + 1.6 * tuck - 0.35 * spring);
    legL.rotation.z = -0.12 - 0.1 * tuck;
    legR.rotation.z = 0.12 + 0.1 * tuck;
    legL.rotation.y = -0.15 * tuck;
    legR.rotation.y = 0.15 * tuck;
    return;
  }

  if (s.stagger) {
    hips.rotation.x = -0.28;
    torso.rotation.x = -0.22;
    head.rotation.x = 0.4;
    poseArm(armL, { shoulderX: -0.2, shoulderOut: 0.4, upperX: -0.65, lowerX: 0.35 });
    poseArm(armR, { shoulderX: -0.15, shoulderOut: 0.4, upperX: -0.5, lowerX: 0.3 });
    setLimb(legL, 0.35, 0.25);
    setLimb(legR, -0.25, 0.2);
    return;
  }

  if (s.spinning) {
    // Hammer-throw wind-up: both hands locked on the pillow in front,
    // body weight leaning AWAY so centrifugal force loads the throw.
    // Footwork: one pivot foot stays planted; the free foot occasionally scoots.
    const power = THREE.MathUtils.clamp(s.spinFrac ?? 0.25, 0, 1);
    const sign = s.spinSign || 1;
    const leanBack = 0.28 + power * 0.62;

    // Drive footwork a bit with spin power (still mostly anchored)
    anim.phase += s.dt * (1.2 + power * 2.4);
    const fw = anim.phase;

    hips.position.y = hipBaseY - 0.04 - power * 0.08;
    hips.rotation.x = -leanBack * 0.5;
    hips.rotation.y = sign * (0.12 + power * 0.18);
    hips.rotation.z = -sign * (0.1 + power * 0.32);
    torso.rotation.x = -leanBack * 0.75;
    torso.rotation.y = sign * (0.06 + power * 0.1);
    torso.rotation.z = -sign * (0.08 + power * 0.22);
    if (neck) neck.rotation.x = 0.12 + power * 0.08;
    head.rotation.x = 0.2 + power * 0.15;
    head.rotation.y = sign * (0.1 + power * 0.12);
    head.rotation.z = sign * power * 0.08;

    poseArm(armL, {
      shoulderX: -0.55 - power * 0.2,
      shoulderY: 0.62,
      shoulderOut: 0.08 + power * 0.06,
      upperX: -1.15 - power * 0.2,
      lowerX: 0.7 + power * 0.35,
      wristX: 0.35,
    });
    poseArm(armR, {
      shoulderX: -0.55 - power * 0.2,
      shoulderY: -0.62,
      shoulderOut: 0.08 + power * 0.06,
      upperX: -1.15 - power * 0.2,
      lowerX: 0.7 + power * 0.35,
      wristX: 0.35,
    });

    // Pivot = outside foot for the spin direction; free foot adjusts in short bursts
    const pivotRight = sign >= 0;
    const wave = Math.sin(fw);
    // Narrow peaks → occasional scoot, not a march
    const scoot = Math.max(0, (wave - 0.72) / 0.28);

    if (d.baseLegL) {
      legL.position.copy(d.baseLegL);
      legR.position.copy(d.baseLegR);
    }

    if (pivotRight) {
      // Right foot glued to the mattress
      legR.rotation.set(0.04, sign * 0.08, 0.12 + power * 0.08);
      setLimb(legR, 0.12 + power * 0.18, 0.18 + power * 0.12);
      // Left foot: mostly loaded, then a quick tangential adjust
      legL.rotation.set(
        -0.05 - scoot * 0.25,
        -sign * (0.2 + scoot * 0.45),
        -0.16 - power * 0.1
      );
      setLimb(
        legL,
        0.35 + power * 0.35 + scoot * 0.55,
        0.45 + power * 0.25 + scoot * 0.7
      );
      legL.position.z += scoot * 0.07 * sign;
      legL.position.x -= scoot * 0.03;
      hips.position.y += scoot * 0.02; // tiny hop on the adjust
      hips.rotation.y += sign * scoot * 0.08;
    } else {
      // Left foot glued
      legL.rotation.set(0.04, sign * 0.08, -0.12 - power * 0.08);
      setLimb(legL, 0.12 + power * 0.18, 0.18 + power * 0.12);
      // Right foot scoots occasionally
      legR.rotation.set(
        -0.05 - scoot * 0.25,
        -sign * (0.2 + scoot * 0.45),
        0.16 + power * 0.1
      );
      setLimb(
        legR,
        0.35 + power * 0.35 + scoot * 0.55,
        0.45 + power * 0.25 + scoot * 0.7
      );
      legR.position.z += scoot * 0.07 * sign;
      legR.position.x += scoot * 0.03;
      hips.position.y += scoot * 0.02;
      hips.rotation.y += sign * scoot * 0.08;
    }

    return;
  }

  if (!s.grounded) {
    const up = s.jumpUp;
    hips.rotation.x = up ? -0.18 : 0.3;
    setLimb(legL, up ? -0.55 : 0.7, up ? 0.45 : 0.8);
    setLimb(legR, up ? -0.4 : 0.5, up ? 0.4 : 0.6);
    poseArm(armL, { shoulderOut: up ? 0.5 : 0.35, upperX: up ? -0.85 : 0.5, lowerX: 0.4 });
    poseArm(armR, { shoulderOut: up ? 0.5 : 0.35, upperX: up ? -0.75 : 0.45, lowerX: 0.35 });
    head.rotation.x = up ? -0.18 : 0.25;
    return;
  }

  if (s.moving) {
    const a = Math.sin(p);
    const b = Math.sin(p + Math.PI);
    setLimb(legL, a * 0.75, Math.max(0, -a) * 0.55);
    setLimb(legR, b * 0.75, Math.max(0, -b) * 0.55);
    poseArm(armL, { shoulderOut: 0.22, upperX: b * 0.55, lowerX: 0.28 });
    poseArm(armR, { shoulderOut: 0.22, upperX: a * 0.55, lowerX: 0.28 });
    hips.position.y = hipBaseY + Math.abs(Math.sin(p * 2)) * 0.045;
    torso.rotation.y = a * 0.1;
    torso.rotation.x = 0.14;
    head.rotation.y = -a * 0.07;
    return;
  }

  const breathe = Math.sin(p * 0.7) * 0.02;
  hips.position.y = hipBaseY + breathe;
  torso.rotation.x = breathe * 0.5;
  if (neck) neck.rotation.x = breathe * 0.3;
  poseArm(armL, { shoulderOut: 0.26, upperX: 0.06 + breathe, lowerX: 0.16 });
  poseArm(armR, { shoulderOut: 0.26, upperX: 0.06 - breathe, lowerX: 0.16 });
  head.rotation.y = Math.sin(p * 0.35) * 0.1;
}

/**
 * Yoga holds — steady poses with a gentle breath cycle.
 * Each receives (userData, phase, hipBaseY). Arms use poseArm so shoulders
 * abduct outward and never sweep through the torso.
 */
const YOGA_POSES = {
  /** Tree — right foot tucked to the standing thigh, prayer arms overhead. */
  yogaTree(d, p, baseY) {
    const { hips, torso, head, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY + br;
    legR.rotation.y = 0.85;
    setLimb(legR, -0.7, 2.05);
    poseArm(armL, { shoulderX: -0.25, shoulderOut: 2.9, lowerX: 0.1 + br });
    poseArm(armR, { shoulderX: -0.25, shoulderOut: 2.9, lowerX: 0.1 + br });
    torso.rotation.x = -0.04;
    head.rotation.x = -0.06;
  },

  /** Chair — deep sit, arms reaching up along the ears. */
  yogaChair(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY - 0.18 + br;
    setLimb(legL, -0.85, 1.1);
    setLimb(legR, -0.85, 1.1);
    torso.rotation.x = 0.35;
    poseArm(armL, { shoulderX: -2.0, shoulderOut: 0.45, lowerX: 0.1 });
    poseArm(armR, { shoulderX: -2.0, shoulderOut: 0.45, lowerX: 0.1 });
    head.rotation.x = -0.3;
  },

  /** Warrior I — lunge with arms overhead. */
  yogaWarrior1(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY - 0.1 + br;
    setLimb(legL, -0.7, 0.85); // front leg bent
    setLimb(legR, 0.55, 0.05); // back leg extended
    torso.rotation.x = 0.05;
    poseArm(armL, { shoulderX: -0.25, shoulderOut: 2.9 });
    poseArm(armR, { shoulderX: -0.25, shoulderOut: 2.9 });
    head.rotation.x = -0.12;
  },

  /** Warrior II — lunge with arms in a T, gaze over the front hand. */
  yogaWarrior2(d, p, baseY) {
    const { hips, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY - 0.1 + br;
    setLimb(legL, -0.7, 0.85);
    setLimb(legR, 0.55, 0.05);
    poseArm(armL, { shoulderOut: 1.5, lowerX: 0.05 });
    poseArm(armR, { shoulderOut: 1.5, lowerX: 0.05 });
    head.rotation.y = 0.45;
  },

  /** Triangle — wide stance, side bend, top arm to the sky. */
  yogaTriangle(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    hips.position.y = baseY - 0.04;
    legL.rotation.z = -0.32;
    legR.rotation.z = 0.32;
    torso.rotation.z = 0.85;
    poseArm(armL, { shoulderOut: 0.1, lowerX: 0.05 }); // reaches down the shin
    poseArm(armR, { shoulderOut: 2.6, lowerX: 0.05 }); // to the sky
    head.rotation.z = -0.5;
    head.rotation.y = 0.25;
  },

  /** Star — everything spread wide. */
  yogaStar(d, p, baseY) {
    const { hips, torso, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY + br;
    legL.rotation.z = -0.4;
    legR.rotation.z = 0.4;
    torso.rotation.x = -0.05;
    poseArm(armL, { shoulderOut: 1.35 + br, lowerX: 0.05 });
    poseArm(armR, { shoulderOut: 1.35 + br, lowerX: 0.05 });
  },

  /** Goddess — wide squat, knees out, cactus-ish arms. */
  yogaGoddess(d, p, baseY) {
    const { hips, legL, legR, armL, armR, head } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY - 0.22 + br;
    legL.rotation.z = -0.45;
    legR.rotation.z = 0.45;
    legL.rotation.y = -0.5;
    legR.rotation.y = 0.5;
    setLimb(legL, -0.7, 1.2);
    setLimb(legR, -0.7, 1.2);
    poseArm(armL, { shoulderOut: 1.5, lowerX: -0.9 });
    poseArm(armR, { shoulderOut: 1.5, lowerX: -0.9 });
    head.rotation.x = -0.05;
  },

  /** Eagle — right leg wrapped over, arms crossed and coiled up. */
  yogaEagle(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    hips.position.y = baseY - 0.08;
    setLimb(legL, -0.15, 0.3); // standing leg soft
    legR.rotation.z = -0.45;
    setLimb(legR, -0.35, 0.9); // wrapped over
    torso.rotation.x = 0.12;
    poseArm(armL, { shoulderX: -1.3, shoulderY: 0.5, shoulderOut: 0.08, lowerX: -1.4 });
    poseArm(armR, { shoulderX: -1.3, shoulderY: -0.5, shoulderOut: 0.08, lowerX: -1.4 });
    head.rotation.x = 0.08;
  },

  /** Forward fold — hinge at the hips, arms dangling to the mat. */
  yogaFold(d, p, baseY) {
    const { hips, torso, neck, head, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY - 0.03;
    torso.rotation.x = 1.3;
    if (neck) neck.rotation.x = 0.3;
    head.rotation.x = 0.2;
    poseArm(armL, { shoulderX: -1.1 + br, shoulderOut: 0.3, lowerX: 0.15 });
    poseArm(armR, { shoulderX: -1.1 - br, shoulderOut: 0.3, lowerX: 0.15 });
  },

  /** Crescent moon — arms overhead, whole body arcing sideways. */
  yogaMoon(d, p, baseY) {
    const { hips, torso, head, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY + br;
    hips.rotation.z = 0.12;
    torso.rotation.z = 0.4;
    head.rotation.z = 0.2;
    poseArm(armL, { shoulderX: -0.25, shoulderOut: 2.9 });
    poseArm(armR, { shoulderX: -0.25, shoulderOut: 2.9 });
  },

  /** Dancer — back leg caught behind, front arm reaching forward. */
  yogaDancer(d, p, baseY) {
    const { hips, torso, head, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY + br;
    setLimb(legR, 1.1, 1.5); // caught behind
    torso.rotation.x = 0.35;
    poseArm(armL, { shoulderX: -1.7, shoulderOut: 0.3, lowerX: 0.1 }); // reach forward-up
    poseArm(armR, { shoulderX: 0.9, shoulderOut: 0.4, lowerX: -0.3 }); // back to the foot
    head.rotation.x = -0.15;
  },

  /** Standing backbend — upward salute, chest open, gaze up. */
  yogaBackbend(d, p, baseY) {
    const { hips, torso, head, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY + br;
    hips.rotation.x = -0.08;
    torso.rotation.x = -0.35;
    poseArm(armL, { shoulderX: -0.5, shoulderOut: 2.8 });
    poseArm(armR, { shoulderX: -0.5, shoulderOut: 2.8 });
    head.rotation.x = -0.35;
  },

  // ----- ground & floor poses (hips dropped toward the mat) -----

  /** Cobra — prone, chest lifted, arms press the mat, gaze up. */
  yogaCobra(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.55) * 0.02;
    hips.position.y = baseY - 0.62 + br;
    hips.rotation.x = 0.15;
    torso.rotation.x = -0.85 + br; // open the chest
    if (neck) neck.rotation.x = -0.35;
    head.rotation.x = -0.45;
    // Legs long behind
    setLimb(legL, 0.15, 0.08);
    setLimb(legR, 0.12, 0.08);
    // Arms push under the shoulders
    poseArm(armL, { shoulderX: 0.9, shoulderOut: 0.35, upperX: 0.35, lowerX: 1.4 });
    poseArm(armR, { shoulderX: 0.9, shoulderOut: 0.35, upperX: 0.35, lowerX: 1.4 });
  },

  /** Upward dog — fuller backbend on the tops of the feet, thighs off the mat. */
  yogaUpDog(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY - 0.48 + br;
    hips.rotation.x = -0.15;
    torso.rotation.x = -1.05;
    if (neck) neck.rotation.x = -0.4;
    head.rotation.x = -0.55;
    setLimb(legL, 0.25, 0.1);
    setLimb(legR, 0.22, 0.1);
    poseArm(armL, { shoulderX: 0.55, shoulderOut: 0.4, upperX: 0.15, lowerX: 0.2 });
    poseArm(armR, { shoulderX: 0.55, shoulderOut: 0.4, upperX: 0.15, lowerX: 0.2 });
  },

  /** Downward-facing dog — inverted V, hips to the sky, hands & heels reach mat. */
  yogaDownDog(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.45) * 0.025;
    hips.position.y = baseY - 0.12 + br;
    hips.rotation.x = 1.15; // pike
    torso.rotation.x = 0.55;
    if (neck) neck.rotation.x = 0.35;
    head.rotation.x = 0.5; // between the arms
    setLimb(legL, 0.15, 0.1);
    setLimb(legR, 0.12, 0.1);
    // Arms reach "down" the mat (forward after the pike)
    poseArm(armL, { shoulderX: -1.6, shoulderOut: 0.25, upperX: -0.2, lowerX: 0.1 });
    poseArm(armR, { shoulderX: -1.6, shoulderOut: 0.25, upperX: -0.2, lowerX: 0.1 });
  },

  /** Cat/cow — all-fours spine wave (cow arch ↔ cat round). */
  yogaCatCow(d, p, baseY) {
    const { hips, torso, spine, neck, head, legL, legR, armL, armR } = d;
    const wave = Math.sin(p * 0.7); // -1 cow … +1 cat
    hips.position.y = baseY - 0.42;
    hips.rotation.x = 0.55 - wave * 0.2;
    torso.rotation.x = 0.15 + wave * 0.55; // round on cat
    if (spine) spine.rotation.x = wave * 0.25;
    if (neck) neck.rotation.x = -wave * 0.45;
    head.rotation.x = -wave * 0.55;
    // Kneeling: thighs vertical-ish, shins back
    setLimb(legL, 1.35, 0.15);
    setLimb(legR, 1.35, 0.15);
    poseArm(armL, { shoulderX: -1.35, shoulderOut: 0.2, upperX: 0.1, lowerX: 0.15 });
    poseArm(armR, { shoulderX: -1.35, shoulderOut: 0.2, upperX: 0.1, lowerX: 0.15 });
  },

  /** Child's pose — knees tucked, torso folded over thighs, arms soft forward. */
  yogaChild(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.4) * 0.01;
    hips.position.y = baseY - 0.55 + br;
    hips.rotation.x = 0.35;
    torso.rotation.x = 1.25;
    if (neck) neck.rotation.x = 0.4;
    head.rotation.x = 0.35;
    setLimb(legL, 1.55, 0.2);
    setLimb(legR, 1.55, 0.2);
    poseArm(armL, { shoulderX: -1.5, shoulderOut: 0.35, upperX: -0.15, lowerX: 0.1 });
    poseArm(armR, { shoulderX: -1.5, shoulderOut: 0.35, upperX: -0.15, lowerX: 0.1 });
  },

  /** Plank — long low line, shoulders over wrists. */
  yogaPlank(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.8) * 0.015;
    hips.position.y = baseY - 0.5 + br;
    hips.rotation.x = 1.05;
    torso.rotation.x = 0.15;
    head.rotation.x = 0.2;
    setLimb(legL, 0.1, 0.08);
    setLimb(legR, 0.08, 0.08);
    poseArm(armL, { shoulderX: -1.45, shoulderOut: 0.2, upperX: 0.05, lowerX: 0.1 });
    poseArm(armR, { shoulderX: -1.45, shoulderOut: 0.2, upperX: 0.05, lowerX: 0.1 });
  },

  /** Side plank — stacked feet, top arm to the sky. */
  yogaSidePlank(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.6) * 0.015;
    hips.position.y = baseY - 0.45 + br;
    hips.rotation.z = 1.05;
    hips.rotation.x = 0.2;
    torso.rotation.z = 0.15;
    head.rotation.z = -0.3;
    head.rotation.y = 0.35;
    setLimb(legL, 0.1, 0.05);
    setLimb(legR, 0.1, 0.05);
    poseArm(armL, { shoulderX: -0.4, shoulderOut: 0.15, upperX: 0.1, lowerX: 0.15 }); // plant
    poseArm(armR, { shoulderOut: 2.7, lowerX: 0.05 }); // sky
  },

  /** Locust — prone, chest + legs lift, arms back along the body. */
  yogaLocust(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.55) * 0.03;
    hips.position.y = baseY - 0.64;
    hips.rotation.x = -0.15 - br;
    torso.rotation.x = -0.45 - br;
    head.rotation.x = -0.35;
    setLimb(legL, -0.55 - br, 0.15);
    setLimb(legR, -0.5 - br, 0.15);
    poseArm(armL, { shoulderX: 0.85, shoulderOut: 0.35, upperX: 0.4, lowerX: 0.3 });
    poseArm(armR, { shoulderX: 0.85, shoulderOut: 0.35, upperX: 0.4, lowerX: 0.3 });
  },

  /** Bridge — on the back, hips pressed up, arms along the mat. */
  yogaBridge(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.025;
    hips.position.y = baseY - 0.35 + br;
    hips.rotation.x = -0.95; // pelvis tipped open
    torso.rotation.x = -0.55;
    head.rotation.x = 0.4; // crown toward mat
    setLimb(legL, -1.1, 1.55);
    setLimb(legR, -1.1, 1.55);
    poseArm(armL, { shoulderX: 0.6, shoulderOut: 0.2, upperX: 0.3, lowerX: 0.2 });
    poseArm(armR, { shoulderX: 0.6, shoulderOut: 0.2, upperX: 0.3, lowerX: 0.2 });
  },

  /** Boat — seated V, legs + torso lifted, arms forward. */
  yogaBoat(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.7) * 0.02;
    hips.position.y = baseY - 0.4 + br;
    hips.rotation.x = 0.35;
    torso.rotation.x = -0.35;
    head.rotation.x = -0.1;
    setLimb(legL, -0.95, 0.15);
    setLimb(legR, -0.95, 0.15);
    poseArm(armL, { shoulderX: -1.2, shoulderOut: 0.25, upperX: -0.15, lowerX: 0.1 });
    poseArm(armR, { shoulderX: -1.2, shoulderOut: 0.25, upperX: -0.15, lowerX: 0.1 });
  },

  /** Pigeon — front shin across, back leg long, chest soft over the front. */
  yogaPigeon(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.45) * 0.015;
    hips.position.y = baseY - 0.5 + br;
    hips.rotation.x = 0.4;
    hips.rotation.y = 0.25;
    torso.rotation.x = 0.85;
    head.rotation.x = 0.25;
    // Front (L) folded, back (R) extended
    legL.rotation.y = 0.9;
    setLimb(legL, -0.4, 1.6);
    setLimb(legR, 0.85, 0.15);
    poseArm(armL, { shoulderX: -1.2, shoulderOut: 0.35, upperX: 0.2, lowerX: 0.4 });
    poseArm(armR, { shoulderX: -1.2, shoulderOut: 0.35, upperX: 0.2, lowerX: 0.4 });
  },

  /** Camel — kneeling backbend, hands reach toward the heels. */
  yogaCamel(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY - 0.38 + br;
    hips.rotation.x = -0.25;
    torso.rotation.x = -0.75;
    if (neck) neck.rotation.x = -0.45;
    head.rotation.x = -0.55;
    setLimb(legL, 1.4, 0.15);
    setLimb(legR, 1.4, 0.15);
    poseArm(armL, { shoulderX: 1.1, shoulderOut: 0.45, upperX: 0.5, lowerX: 0.35 });
    poseArm(armR, { shoulderX: 1.1, shoulderOut: 0.45, upperX: 0.5, lowerX: 0.35 });
  },

  /** Crow — knees on the upper arms, perched on the hands. */
  yogaCrow(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.9) * 0.02;
    hips.position.y = baseY - 0.28 + br;
    hips.rotation.x = 0.85;
    torso.rotation.x = 0.55;
    head.rotation.x = 0.35;
    setLimb(legL, 1.15, 1.5);
    setLimb(legR, 1.15, 1.5);
    legL.rotation.z = -0.35;
    legR.rotation.z = 0.35;
    poseArm(armL, { shoulderX: -1.5, shoulderOut: 0.15, upperX: 0.25, lowerX: 1.2 });
    poseArm(armR, { shoulderX: -1.5, shoulderOut: 0.15, upperX: 0.25, lowerX: 1.2 });
  },

  /** Happy baby — on the back, knees bent toward armpits, hands to the feet. */
  yogaHappyBaby(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.6) * 0.02;
    hips.position.y = baseY - 0.55;
    hips.rotation.x = -1.2; // reclined
    torso.rotation.x = -0.2;
    head.rotation.x = 0.25;
    legL.rotation.z = -0.55;
    legR.rotation.z = 0.55;
    setLimb(legL, -1.2 + br, 1.7);
    setLimb(legR, -1.2 - br, 1.7);
    poseArm(armL, { shoulderX: -1.0, shoulderY: 0.4, shoulderOut: 0.5, upperX: -0.3, lowerX: 0.4 });
    poseArm(armR, { shoulderX: -1.0, shoulderY: -0.4, shoulderOut: 0.5, upperX: -0.3, lowerX: 0.4 });
  },

  /** Warrior III — flying balance, torso + back leg parallel to the mat. */
  yogaWarrior3(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.55) * 0.02;
    hips.position.y = baseY + br;
    hips.rotation.x = 0.95;
    torso.rotation.x = 0.15;
    head.rotation.x = 0.1;
    setLimb(legL, 0.05, 0.08); // standing
    setLimb(legR, -0.05, 0.08); // flying back (after hip pitch)
    poseArm(armL, { shoulderX: -1.7, shoulderOut: 0.2, lowerX: 0.05 });
    poseArm(armR, { shoulderX: -1.7, shoulderOut: 0.2, lowerX: 0.05 });
  },

  /** Half moon — standing side balance, top arm sky, bottom hand to the mat. */
  yogaHalfMoon(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.02;
    hips.position.y = baseY - 0.08 + br;
    hips.rotation.z = 0.55;
    hips.rotation.x = 0.35;
    torso.rotation.z = 0.35;
    head.rotation.z = -0.25;
    head.rotation.y = 0.4;
    setLimb(legL, 0.1, 0.1);
    setLimb(legR, -0.15, 0.1); // lifted
    legR.rotation.z = 0.9;
    poseArm(armL, { shoulderX: 0.4, shoulderOut: 0.2, upperX: 0.3, lowerX: 0.2 }); // down
    poseArm(armR, { shoulderOut: 2.75, lowerX: 0.05 }); // up
  },

  /** Twisted chair — chair seat with a deep torso twist. */
  yogaTwistedChair(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.015;
    hips.position.y = baseY - 0.2 + br;
    setLimb(legL, -0.85, 1.1);
    setLimb(legR, -0.85, 1.1);
    torso.rotation.x = 0.3;
    torso.rotation.y = 0.85;
    head.rotation.y = 0.7;
    poseArm(armL, { shoulderX: -0.4, shoulderY: 0.6, shoulderOut: 0.5, upperX: 0.4, lowerX: 1.1 });
    poseArm(armR, { shoulderX: -0.4, shoulderY: -0.3, shoulderOut: 0.5, upperX: 0.4, lowerX: 1.1 });
  },

  /** Pyramid — long stance, flat back folding over the front leg. */
  yogaPyramid(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    hips.position.y = baseY - 0.06;
    setLimb(legL, 0.15, 0.1);
    setLimb(legR, 0.55, 0.1);
    torso.rotation.x = 1.15;
    if (neck) neck.rotation.x = 0.25;
    head.rotation.x = 0.2;
    poseArm(armL, { shoulderX: -1.2, shoulderOut: 0.25, lowerX: 0.15 });
    poseArm(armR, { shoulderX: -1.2, shoulderOut: 0.25, lowerX: 0.15 });
  },

  /** Wide-legged forward fold. */
  yogaWideFold(d, p, baseY) {
    const { hips, torso, neck, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.45) * 0.015;
    hips.position.y = baseY - 0.08 + br;
    legL.rotation.z = -0.55;
    legR.rotation.z = 0.55;
    torso.rotation.x = 1.35;
    if (neck) neck.rotation.x = 0.35;
    head.rotation.x = 0.3;
    poseArm(armL, { shoulderX: -1.0, shoulderOut: 0.55, lowerX: 0.2 });
    poseArm(armR, { shoulderX: -1.0, shoulderOut: 0.55, lowerX: 0.2 });
  },

  /** Seated twist — long sit, one knee bent, deep spinal rotation. */
  yogaSeatedTwist(d, p, baseY) {
    const { hips, torso, head, legL, legR, armL, armR } = d;
    const br = Math.sin(p * 0.5) * 0.01;
    hips.position.y = baseY - 0.52 + br;
    hips.rotation.x = 0.15;
    torso.rotation.y = 0.95;
    head.rotation.y = 0.85;
    setLimb(legL, 0.1, 0.1); // long
    setLimb(legR, -0.9, 1.5); // bent in
    poseArm(armL, { shoulderX: -0.3, shoulderOut: 0.4, upperX: 0.3, lowerX: 0.6 });
    poseArm(armR, { shoulderX: 0.5, shoulderOut: 0.35, upperX: 0.4, lowerX: 0.8 });
  },
};

/** Labels for the character-select test board (keeps buttons in a sensible order). */
export const YOGA_MOVES = [
  { id: 'yogaTree', label: 'Tree' },
  { id: 'yogaChair', label: 'Chair' },
  { id: 'yogaTwistedChair', label: 'Twisted Chair' },
  { id: 'yogaWarrior1', label: 'Warrior I' },
  { id: 'yogaWarrior2', label: 'Warrior II' },
  { id: 'yogaWarrior3', label: 'Warrior III' },
  { id: 'yogaTriangle', label: 'Triangle' },
  { id: 'yogaStar', label: 'Star' },
  { id: 'yogaGoddess', label: 'Goddess' },
  { id: 'yogaEagle', label: 'Eagle' },
  { id: 'yogaFold', label: 'Forward Fold' },
  { id: 'yogaWideFold', label: 'Wide Fold' },
  { id: 'yogaPyramid', label: 'Pyramid' },
  { id: 'yogaMoon', label: 'Crescent Moon' },
  { id: 'yogaHalfMoon', label: 'Half Moon' },
  { id: 'yogaDancer', label: 'Dancer' },
  { id: 'yogaBackbend', label: 'Backbend' },
  // Ground
  { id: 'yogaCobra', label: 'Cobra' },
  { id: 'yogaUpDog', label: 'Up Dog' },
  { id: 'yogaDownDog', label: 'Down Dog' },
  { id: 'yogaCatCow', label: 'Cat / Cow' },
  { id: 'yogaChild', label: "Child's Pose" },
  { id: 'yogaPlank', label: 'Plank' },
  { id: 'yogaSidePlank', label: 'Side Plank' },
  { id: 'yogaLocust', label: 'Locust' },
  { id: 'yogaBridge', label: 'Bridge' },
  { id: 'yogaBoat', label: 'Boat' },
  { id: 'yogaPigeon', label: 'Pigeon' },
  { id: 'yogaCamel', label: 'Camel' },
  { id: 'yogaCrow', label: 'Crow' },
  { id: 'yogaHappyBaby', label: 'Happy Baby' },
  { id: 'yogaSeatedTwist', label: 'Seated Twist' },
];

export const YOGA_MODE_IDS = Object.keys(YOGA_POSES);

/**
 * Lobby / character-select: idle loops, clip-safe dances, and yoga holds.
 * mode: idleBreathe | idleSway | idleStretch | idleWave | idleLook
 *     | floss | orange | takeTheL | groove | yoga* (see YOGA_POSES)
 */
export function animateLobby(root, s) {
  const d = root.userData;
  if (!d?.hips) return;

  const { hips, torso, head, legL, legR, armL, armR, anim, neck, spine } = d;
  const speed = s.tempo ?? 1;
  anim.phase += s.dt * (7.2 * speed);
  const p = anim.phase;
  const mode = s.dance || s.mode || 'idleBreathe';

  const hipBaseY = resetSkeleton(d);

  const yoga = YOGA_POSES[mode];
  if (yoga) {
    yoga(d, p, hipBaseY);
    return;
  }

  if (mode === 'idleBreathe') {
    const b = Math.sin(p * 0.55);
    hips.position.y = hipBaseY + b * 0.025;
    torso.rotation.x = b * 0.04;
    if (spine) spine.rotation.x = b * 0.02;
    if (neck) neck.rotation.x = b * 0.03;
    head.rotation.y = Math.sin(p * 0.28) * 0.12;
    poseArm(armL, { shoulderOut: 0.3, upperX: 0.08 + b * 0.04, lowerX: 0.2 });
    poseArm(armR, { shoulderOut: 0.3, upperX: 0.08 - b * 0.04, lowerX: 0.2 });
    setLimb(legL, 0.04, 0.06);
    setLimb(legR, 0.03, 0.05);
    return;
  }

  if (mode === 'idleSway') {
    const w = Math.sin(p * 0.7);
    hips.rotation.y = w * 0.12;
    hips.position.y = hipBaseY + Math.abs(w) * 0.02;
    torso.rotation.z = w * 0.08;
    head.rotation.y = w * 0.2;
    poseArm(armL, { shoulderOut: 0.35 + w * 0.08, upperX: 0.1, lowerX: 0.25 + w * 0.1 });
    poseArm(armR, { shoulderOut: 0.35 - w * 0.08, upperX: 0.1, lowerX: 0.25 - w * 0.1 });
    setLimb(legL, 0.05 + w * 0.12, 0.08);
    setLimb(legR, 0.05 - w * 0.12, 0.08);
    return;
  }

  if (mode === 'idleStretch') {
    const t = (Math.sin(p * 0.45) + 1) * 0.5; // 0→1 reach
    hips.position.y = hipBaseY + t * 0.04;
    torso.rotation.x = -t * 0.12;
    if (neck) neck.rotation.x = -t * 0.15;
    head.rotation.x = -t * 0.1;
    // Arms up and out — never through the chest
    poseArm(armL, {
      shoulderX: -0.2 - t * 0.9,
      shoulderOut: 0.55 + t * 0.55,
      upperX: -0.15,
      lowerX: 0.2 + t * 0.35,
    });
    poseArm(armR, {
      shoulderX: -0.2 - t * 0.9,
      shoulderOut: 0.55 + t * 0.55,
      upperX: -0.15,
      lowerX: 0.2 + t * 0.35,
    });
    setLimb(legL, -0.05, 0.08);
    setLimb(legR, -0.05, 0.08);
    return;
  }

  if (mode === 'idleWave') {
    const w = Math.sin(p);
    hips.rotation.y = 0.15;
    head.rotation.y = 0.35 + w * 0.08;
    poseArm(armL, { shoulderOut: 0.28, upperX: 0.15, lowerX: 0.35 });
    // Right arm waves high and out
    poseArm(armR, {
      shoulderX: -0.35,
      shoulderOut: 1.05,
      upperX: -0.2,
      lowerX: -0.35 + w * 0.55,
      wristX: w * 0.4,
    });
    setLimb(legL, 0.08, 0.1);
    setLimb(legR, 0.05, 0.08);
    return;
  }

  if (mode === 'idleLook') {
    const look = Math.sin(p * 0.4);
    const bob = Math.sin(p * 0.8) * 0.015;
    hips.position.y = hipBaseY + bob;
    torso.rotation.y = look * 0.18;
    if (neck) neck.rotation.y = look * 0.25;
    head.rotation.y = look * 0.45;
    head.rotation.x = Math.sin(p * 0.55) * 0.08;
    poseArm(armL, { shoulderOut: 0.32, upperX: 0.1, lowerX: 0.22 });
    poseArm(armR, { shoulderOut: 0.32, upperX: 0.1, lowerX: 0.22 });
    setLimb(legL, 0.06, 0.08);
    setLimb(legR, 0.05, 0.07);
    return;
  }

  if (mode === 'floss') {
    // Side-to-side — arms stay OUTSIDE the body (outward abduction + forward swing)
    const w = Math.sin(p);
    const w2 = Math.sin(p * 2);
    hips.rotation.y = w * 0.4;
    hips.position.y = hipBaseY + Math.abs(w2) * 0.03;
    torso.rotation.y = -w * 0.28;
    torso.rotation.z = w * 0.08;
    head.rotation.y = w * 0.2;
    poseArm(armL, {
      shoulderX: -0.15 + w * 0.35,
      shoulderY: 0.15,
      shoulderOut: 0.95,
      upperX: 0.25 + w * 0.2,
      lowerX: 0.55,
    });
    poseArm(armR, {
      shoulderX: -0.15 - w * 0.35,
      shoulderY: -0.15,
      shoulderOut: 0.95,
      upperX: 0.25 - w * 0.2,
      lowerX: 0.55,
    });
    setLimb(legL, w * 0.28, 0.18);
    setLimb(legR, -w * 0.28, 0.18);
    return;
  }

  if (mode === 'orange') {
    // Bounce + arms circling OUTWARD (never through torso)
    const bounce = Math.abs(Math.sin(p));
    const circ = p;
    hips.position.y = hipBaseY + bounce * 0.08;
    hips.rotation.z = Math.sin(p) * 0.06;
    torso.rotation.x = -0.1 + bounce * 0.08;
    head.rotation.x = 0.12;
    head.rotation.y = Math.sin(p * 0.5) * 0.15;
    poseArm(armL, {
      shoulderX: -0.55 + Math.sin(circ) * 0.45,
      shoulderOut: 0.85 + Math.cos(circ) * 0.25,
      upperX: -0.35,
      lowerX: 0.7 + bounce * 0.2,
    });
    poseArm(armR, {
      shoulderX: -0.55 + Math.cos(circ) * 0.45,
      shoulderOut: 0.85 + Math.sin(circ) * 0.25,
      upperX: -0.35,
      lowerX: 0.7 + (1 - bounce) * 0.2,
    });
    setLimb(legL, 0.2 + bounce * 0.3, 0.45);
    setLimb(legR, 0.2 + (1 - bounce) * 0.3, 0.45);
    return;
  }

  if (mode === 'takeTheL') {
    const step = Math.sin(p);
    hips.position.y = hipBaseY + Math.abs(step) * 0.04;
    hips.rotation.y = step * 0.15;
    torso.rotation.y = step * 0.1;
    torso.rotation.z = 0.06;
    head.rotation.y = 0.3 + step * 0.08;
    // L: right arm up and out, forearm bent into L
    poseArm(armR, {
      shoulderX: -0.15,
      shoulderOut: 1.2,
      upperX: -0.1,
      lowerX: -1.35,
      wristX: 0.2,
    });
    poseArm(armL, { shoulderOut: 0.4, upperX: 0.35, lowerX: 0.45 });
    setLimb(legL, step * 0.45, 0.22);
    setLimb(legR, -step * 0.35, 0.18);
    return;
  }

  // groove (default dance)
  const g = Math.sin(p);
  hips.position.y = hipBaseY + Math.abs(Math.sin(p * 2)) * 0.05;
  hips.rotation.y = g * 0.1;
  torso.rotation.y = g * 0.06;
  head.rotation.y = g * 0.12;
  poseArm(armL, {
    shoulderX: -0.1,
    shoulderOut: 0.55 + g * 0.2,
    upperX: -0.35 + g * 0.2,
    lowerX: 0.55,
  });
  poseArm(armR, {
    shoulderX: -0.1,
    shoulderOut: 0.55 - g * 0.2,
    upperX: -0.35 - g * 0.2,
    lowerX: 0.55,
  });
  setLimb(legL, g * 0.2, 0.12);
  setLimb(legR, -g * 0.2, 0.12);
}

/** @deprecated use animateLobby — kept for callers */
export function animateDance(root, s) {
  animateLobby(root, s);
}

/**
 * Gameplay poses available on the character-select test board.
 * `loop` = seconds per preview cycle (dodge/flip restart).
 */
export const PLAY_MOVES = [
  { id: 'playRun', label: 'Run', loop: 0 },
  { id: 'playJumpUp', label: 'Jump ↑', loop: 0 },
  { id: 'playJumpFall', label: 'Jump ↓', loop: 0 },
  { id: 'playDodge', label: 'Dodge Roll', loop: 0.55 },
  { id: 'playStagger', label: 'Stagger', loop: 0 },
  { id: 'playSpin', label: 'Pillow Spin', loop: 0 },
  { id: 'playSpinMax', label: 'Spin Max', loop: 0 },
  { id: 'playHugRide', label: 'Hug Ride', loop: 0 },
  { id: 'playHugMount', label: 'Hug Mount', loop: 0 },
  { id: 'playHugFight', label: 'Hug Fight', loop: 0 },
  { id: 'playFlip', label: 'Kick Flip', loop: 0.7 },
  { id: 'playRagdoll', label: 'Ragdoll', loop: 1.1 },
  { id: 'playGetup', label: 'Get Up', loop: 0.7 },
];

/**
 * Unified select-screen / debug preview.
 * Returns mesh extras: { y, roll } — roll is radians of forward tumble about local X.
 */
export function animatePreview(root, s) {
  const mode = s.dance || s.mode || 'idleBreathe';
  const dt = s.dt ?? 0;
  const time = s.time ?? 0;

  const play = mode.startsWith('play');
  if (!play) {
    animateLobby(root, s);
    return { y: 0, roll: 0, yawAdd: 0 };
  }

  // Looping one-shots (dodge / flip / ragdoll / getup)
  const loopFor = {
    playDodge: 0.55,
    playFlip: 0.7,
    playRagdoll: 1.1,
    playGetup: 0.7,
  };
  const loop = loopFor[mode] || 0;
  const u = loop > 0 ? (time % loop) / loop : 0;

  if (mode === 'playRun') {
    animateCharacter(root, {
      moving: true,
      grounded: true,
      speed: 7,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: false,
      jumpUp: false,
      dt,
    });
    return { y: 0, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playJumpUp') {
    animateCharacter(root, {
      moving: false,
      grounded: false,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: false,
      jumpUp: true,
      dt,
    });
    return { y: 0.35 + Math.sin(time * 3) * 0.05, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playJumpFall') {
    animateCharacter(root, {
      moving: false,
      grounded: false,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: false,
      jumpUp: false,
      dt,
    });
    return { y: 0.15, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playDodge') {
    const dodgeT = u;
    animateCharacter(root, {
      moving: false,
      grounded: false,
      speed: 0,
      dodging: true,
      dodgeT,
      spinning: false,
      stagger: false,
      jumpUp: false,
      dt,
    });
    // Ease the roll so dive/tuck/spring read (slow mid-tuck, faster spring)
    const eased = dodgeT < 0.2
      ? dodgeT * 0.6
      : dodgeT < 0.75
        ? 0.12 + (dodgeT - 0.2) * 1.15
        : 0.12 + 0.55 * 1.15 + (dodgeT - 0.75) * 1.4;
    const roll = Math.min(Math.PI * 2, eased * Math.PI * 2);
    const hop = Math.sin(dodgeT * Math.PI) * 0.18;
    return { y: -0.06 + hop, roll, yawAdd: 0 };
  }

  if (mode === 'playStagger') {
    animateCharacter(root, {
      moving: false,
      grounded: true,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: true,
      jumpUp: false,
      dt,
    });
    return { y: 0, roll: 0, yawAdd: Math.sin(time * 6) * 0.08 };
  }

  if (mode === 'playSpin' || mode === 'playSpinMax') {
    const power = mode === 'playSpinMax' ? 1 : 0.35 + 0.25 * (0.5 + 0.5 * Math.sin(time * 1.2));
    animateCharacter(root, {
      moving: false,
      grounded: true,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: true,
      spinFrac: power,
      spinSign: 1,
      stagger: false,
      jumpUp: false,
      dt,
    });
    return { y: 0, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playHugRide') {
    animateCharacter(root, {
      pose: 'hugRide',
      headLean: Math.sin(time * 1.4) * 0.55,
      headSteer: 0.55,
      moving: false,
      grounded: false,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: false,
      jumpUp: false,
      dt,
    });
    return { y: 0.15, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playHugMount' || mode === 'playHugFight') {
    animateCharacter(root, {
      pose: 'hugMount',
      struggling: mode === 'playHugFight',
      moving: false,
      grounded: true,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: false,
      jumpUp: false,
      dt,
    });
    return { y: 0, roll: 0, yawAdd: 0 };
  }

  if (mode === 'playFlip') {
    animateCharacter(root, {
      moving: false,
      grounded: false,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: true,
      jumpUp: u < 0.45,
      dt,
    });
    return {
      y: Math.sin(u * Math.PI) * 0.85,
      roll: u * Math.PI * 2,
      yawAdd: 0,
    };
  }

  if (mode === 'playRagdoll') {
    animateCharacter(root, {
      moving: false,
      grounded: false,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: true,
      jumpUp: false,
      dt,
    });
    return {
      y: 0.1 + Math.abs(Math.sin(u * Math.PI)) * 0.35,
      roll: u * Math.PI * 2.5,
      yawAdd: u * 0.8,
    };
  }

  if (mode === 'playGetup') {
    animateCharacter(root, {
      moving: false,
      grounded: true,
      speed: 0,
      dodging: false,
      dodgeT: 0,
      spinning: false,
      stagger: u < 0.55,
      jumpUp: false,
      dt,
    });
    const roll = (1 - smooth01(u, 0.15, 0.85)) * Math.PI * 0.85;
    return { y: 0, roll, yawAdd: 0 };
  }

  animateLobby(root, { ...s, dance: 'idleBreathe' });
  return { y: 0, roll: 0, yawAdd: 0 };
}

