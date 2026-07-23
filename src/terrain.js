import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { BED, COLORS, GROUP, DEFORM, CORNER_RAIL, RINGOUT } from './config.js';

const HALF_W = BED.width / 2;
const HALF_D = BED.depth / 2;
const COLS = Math.round(BED.width / BED.cell) + 1;
const ROWS = Math.round(BED.depth / BED.cell) + 1;

/** Top of the white mattress box — blanket sits clearly above this. */
export const MATTRESS_TOP = -0.15;

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export const SPAWN_X = -HALF_W + 4;
export const GOAL_X = HALF_W - 4;

function falloff(x, z) {
  const rim =
    smoothstep(0, BED.rimFlat, x + HALF_W) *
    smoothstep(0, BED.rimFlat, HALF_W - x) *
    smoothstep(0, BED.rimFlat, z + HALF_D) *
    smoothstep(0, BED.rimFlat, HALF_D - z);

  const spawnPad = smoothstep(0, BED.padFlat, Math.hypot(x - SPAWN_X, z));
  const goalPad = smoothstep(0, BED.padFlat, Math.hypot(x - GOAL_X, z));

  return rim * spawnPad * goalPad;
}

/**
 * Demo height map — readable landmarks so the contour pattern makes sense:
 *  - folded blanket rolls along X
 *  - a diagonal valley (clear downhill run)
 *  - two soft hills as landmarks
 *  - fine fabric wrinkles
 */
export function baseHeightAt(x, z) {
  // Long folds across the bed (classic rumpled blanket rolls)
  const rolls =
    Math.sin(x * 0.38) * 0.85 +
    Math.sin(x * 0.78 + 1.1) * 0.28 +
    Math.sin(z * 0.55 + 0.4) * 0.22;

  // Diagonal valley / ridge — easy to see slope direction
  const diagonal = Math.sin((x - z) * 0.2 + 0.35) * 0.95;

  // Landmark hills (one near mid-right, one near spawn-side)
  const hillA = Math.exp(-(Math.pow(x - 5.5, 2) + Math.pow(z + 3.2, 2)) / 14) * 1.85;
  const hillB = Math.exp(-(Math.pow(x + 3.5, 2) + Math.pow(z - 3.8, 2)) / 10) * 1.45;

  // Soft trough along the middle so the goal run has a lane
  const lane = -Math.exp(-(z * z) / 55) * Math.sin((x - SPAWN_X) * 0.12) * 0.55;

  // Fine wrinkle detail (reads as fabric, not big gameplay ramps)
  const wrinkle =
    Math.sin(x * 1.15 + z * 0.85) * 0.1 +
    Math.sin(x * 0.55 - z * 1.35 + 1.7) * 0.08;

  const shape = rolls * 0.55 + diagonal * 0.5 + hillA + hillB + lane + wrinkle;
  const y = BED.blanketBase + shape * BED.amplitude * falloff(x, z);
  // Never sink through the white mattress
  return Math.max(MATTRESS_TOP + 0.2, y);
}

class DeformField {
  constructor() {
    this.values = new Float32Array(COLS * ROWS);
    this.dirty = false;
  }

  idx(i, j) {
    return j * COLS + i;
  }

  worldToCell(x, z) {
    const i = Math.round((x + HALF_W) / BED.cell);
    const j = Math.round((HALF_D - z) / BED.cell);
    return {
      i: Math.max(0, Math.min(COLS - 1, i)),
      j: Math.max(0, Math.min(ROWS - 1, j)),
    };
  }

  sample(x, z) {
    const i = (x + HALF_W) / BED.cell;
    const j = (HALF_D - z) / BED.cell;
    const i0 = Math.floor(i);
    const j0 = Math.floor(j);
    const i1 = Math.min(COLS - 1, i0 + 1);
    const j1 = Math.min(ROWS - 1, j0 + 1);
    const tx = i - i0;
    const ty = j - j0;
    const v00 = this.values[this.idx(Math.max(0, i0), Math.max(0, j0))] || 0;
    const v10 = this.values[this.idx(Math.min(COLS - 1, i0 + 1), Math.max(0, j0))] || 0;
    const v01 = this.values[this.idx(Math.max(0, i0), Math.min(ROWS - 1, j0 + 1))] || 0;
    const v11 = this.values[this.idx(Math.min(COLS - 1, i0 + 1), Math.min(ROWS - 1, j0 + 1))] || 0;
    const a = v00 * (1 - tx) + v10 * tx;
    const b = v01 * (1 - tx) + v11 * tx;
    return a * (1 - ty) + b * ty;
  }

  addAt(i, j, amount) {
    if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return;
    this.values[this.idx(i, j)] += amount;
    this.dirty = true;
  }

  /** Big slam: dent the centre, raise a ring around it (blanket ripples). */
  addImpact(x, z, force) {
    if (force < DEFORM.minImpact) return;
    const scale = Math.min(1.6, (force - DEFORM.minImpact) / 8);
    const { i: ci, j: cj } = this.worldToCell(x, z);
    const dentR = Math.ceil(1.2 / BED.cell);
    const bulgeR = Math.ceil(DEFORM.bulgeRadius / BED.cell);

    for (let di = -bulgeR; di <= bulgeR; di++) {
      for (let dj = -bulgeR; dj <= bulgeR; dj++) {
        const i = ci + di;
        const j = cj + dj;
        const dist = Math.hypot(di * BED.cell, dj * BED.cell);
        if (dist > DEFORM.bulgeRadius) continue;
        if (dist <= dentR * BED.cell) {
          const k = 1 - dist / (dentR * BED.cell + 0.01);
          this.addAt(i, j, -DEFORM.dentDepth * scale * k * k);
        } else {
          const k = 1 - (dist - dentR * BED.cell) / (DEFORM.bulgeRadius - dentR * BED.cell + 0.01);
          this.addAt(i, j, DEFORM.bulgeHeight * scale * k * k * 0.55);
        }
      }
    }
  }

  /** Resting pillow raises the blanket under its footprint (stackable forts). */
  addPillowFort(x, z, halfW, halfD, layers = 1) {
    const { i: ci, j: cj } = this.worldToCell(x, z);
    const rx = Math.ceil(halfW / BED.cell);
    const rz = Math.ceil(halfD / BED.cell);
    const bump = DEFORM.pillowFortBump * layers;
    for (let di = -rx; di <= rx; di++) {
      for (let dj = -rz; dj <= rz; dj++) {
        const wx = x + di * BED.cell;
        const wz = z + dj * BED.cell;
        if (Math.abs(wx - x) > halfW || Math.abs(wz - z) > halfD) continue;
        const kx = 1 - Math.abs(wx - x) / (halfW + 0.01);
        const kz = 1 - Math.abs(wz - z) / (halfD + 0.01);
        this.addAt(ci + di, cj + dj, bump * kx * kz);
      }
    }
  }

  clear() {
    this.values.fill(0);
    this.dirty = true;
  }

  update(dt) {
    if (DEFORM.recovery <= 0) return;
    let changed = false;
    for (let n = 0; n < this.values.length; n++) {
      const v = this.values[n];
      if (Math.abs(v) < 0.002) continue;
      this.values[n] *= 1 - DEFORM.recovery * dt;
      changed = true;
    }
    if (changed) this.dirty = true;
  }
}

let deform = new DeformField();
let blanketMesh = null;

/** The single source of truth for bed elevation — mesh, physics, and gameplay. */
export function heightAt(x, z) {
  return baseHeightAt(x, z) + deform.sample(x, z);
}

export function applyTerrainImpact(x, z, force) {
  deform.addImpact(x, z, force);
  refreshBlanketMesh();
}

/** Pillow landings — softer threshold, still leaves a visible blanket dent. */
export function applyPillowLand(x, z, force) {
  if (force < DEFORM.pillowMinImpact) return;
  // Map soft pillow impact into the body-slam dent curve
  const boosted = DEFORM.minImpact + (force - DEFORM.pillowMinImpact) * 1.1;
  deform.addImpact(x, z, boosted);
  refreshBlanketMesh();
}

export function applyPillowFort(x, z, halfW, halfD, layers = 1) {
  deform.addPillowFort(x, z, halfW, halfD, layers);
  refreshBlanketMesh();
}

export function clearTerrainDeform() {
  deform.clear();
  refreshBlanketMesh();
}

export function updateTerrainDeform(dt) {
  deform.update(dt);
  if (deform.dirty) refreshBlanketMesh();
}

const _colLow = new THREE.Color(COLORS.blanketLow);
const _colMid = new THREE.Color(COLORS.blanketMid);
const _colHigh = new THREE.Color(COLORS.blanketHigh);
const _colContour = new THREE.Color(COLORS.blanketContour);
const _colTmp = new THREE.Color();

/**
 * Height-readable blanket paint (tuned for coarse mesh):
 *  - hard stepped elevation palette (each contour band is a distinct fill)
 *  - dark stitch on every isoheight boundary
 *  - steeper faces get a slight shade so slopes pop
 */
function paintBlanketColor(x, z, y, outRgb, i) {
  const h = y - BED.blanketBase;
  const step = BED.contourStep;
  const level = Math.floor(h / step);
  const within = h / step - level;

  // Discrete band palette — cycles so neighboring heights always contrast
  const band = ((level % 4) + 4) % 4;
  if (band === 0) _colTmp.copy(_colLow);
  else if (band === 1) _colTmp.copy(_colMid);
  else if (band === 2) _colTmp.copy(_colHigh);
  else _colTmp.copy(_colMid).lerp(_colContour, 0.35);

  // Overall brightness still tracks absolute height a little
  const elev = clamp01((h + 1.9) / 3.8);
  _colTmp.offsetHSL(0, 0, (elev - 0.45) * 0.12);

  // Hard contour stitch
  const edgeDist = Math.min(within, 1 - within);
  const stitch = edgeDist < 0.18 ? 1 - edgeDist / 0.18 : 0;
  _colTmp.lerp(_colContour, stitch * stitch * 0.92);

  // Slope shading
  const eps = BED.cell;
  const ddx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (2 * eps);
  const ddz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (2 * eps);
  const slope = Math.min(1.6, Math.hypot(ddx, ddz));
  _colTmp.offsetHSL(0, 0, -0.14 * slope);

  outRgb[i * 3] = clamp01(_colTmp.r);
  outRgb[i * 3 + 1] = clamp01(_colTmp.g);
  outRgb[i * 3 + 2] = clamp01(_colTmp.b);
}

function refreshBlanketMesh() {
  if (!blanketMesh) return;
  deform.dirty = false;
  const pos = blanketMesh.geometry.attributes.position;
  const colors = blanketMesh.geometry.attributes.color.array;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    paintBlanketColor(x, z, y, colors, i);
  }
  pos.needsUpdate = true;
  blanketMesh.geometry.attributes.color.needsUpdate = true;
  blanketMesh.geometry.computeVertexNormals();
}

function buildBlanketMesh() {
  const segX = Math.round(BED.width / BED.cell);
  const segZ = Math.round(BED.depth / BED.cell);

  const geo = new THREE.PlaneGeometry(BED.width, BED.depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    paintBlanketColor(x, z, y, colors, i);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false })
  );
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  blanketMesh = mesh;
  return mesh;
}

/**
 * Edge skirts only — a full solid bulk used to poke through valleys and
 * make characters look like they were sinking into a flat dark-red slab.
 * Thickness reads at the mattress rim; the playable top is the height mesh alone.
 */
function buildBlanketThickness() {
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COLORS.blanketDeep, flatShading: true });
  const skirtH = Math.max(0.35, BED.blanketBase - MATTRESS_TOP);
  const skirtY = MATTRESS_TOP + skirtH * 0.5;
  const t = 0.42;

  const alongX = new THREE.BoxGeometry(BED.width - 0.05, skirtH, t);
  for (const z of [HALF_D - t * 0.5 - 0.02, -HALF_D + t * 0.5 + 0.02]) {
    const mesh = new THREE.Mesh(alongX, mat);
    mesh.position.set(0, skirtY, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const alongZ = new THREE.BoxGeometry(t, skirtH, BED.depth - 0.05);
  for (const x of [HALF_W - t * 0.5 - 0.02, -HALF_W + t * 0.5 + 0.02]) {
    const mesh = new THREE.Mesh(alongZ, mat);
    mesh.position.set(x, skirtY, 0);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}

function buildHeightfieldBody() {
  const matrix = [];
  for (let i = 0; i < COLS; i++) {
    const column = [];
    const worldX = -HALF_W + i * BED.cell;
    for (let j = 0; j < ROWS; j++) {
      const worldZ = HALF_D - j * BED.cell;
      column.push(heightAt(worldX, worldZ));
    }
    matrix.push(column);
  }

  const shape = new CANNON.Heightfield(matrix, { elementSize: BED.cell });
  const body = new CANNON.Body({
    mass: 0,
    shape,
    collisionFilterGroup: GROUP.terrain,
    collisionFilterMask: GROUP.terrain,
  });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  body.position.set(-HALF_W, 0, HALF_D);
  return body;
}

/** L-shaped corner rails: two short boundary segments per corner (visual + physics). */
function buildCornerRails(scene, world) {
  const mat = new THREE.MeshLambertMaterial({ color: COLORS.rope, flatShading: true });
  const postMat = new THREE.MeshLambertMaterial({ color: COLORS.bedFrame, flatShading: true });
  const group = new THREE.Group();
  const { arm, height, thickness, inset } = CORNER_RAIL;
  // Sit rails on the raised blanket rim
  const base = BED.blanketBase;
  const y = base + height / 2;

  const corners = [
    { sx: 1, sz: 1 },
    { sx: 1, sz: -1 },
    { sx: -1, sz: 1 },
    { sx: -1, sz: -1 },
  ];

  for (const { sx, sz } of corners) {
    const cx = sx * (HALF_W - inset);
    const cz = sz * (HALF_D - inset);

    const armXLen = arm;
    const armX = new THREE.Mesh(new THREE.BoxGeometry(armXLen, height, thickness), mat);
    armX.position.set(cx - sx * (armXLen / 2 - thickness / 2), y, cz);
    armX.castShadow = true;
    group.add(armX);

    const armZLen = arm;
    const armZ = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, armZLen), mat);
    armZ.position.set(cx, y, cz - sz * (armZLen / 2 - thickness / 2));
    armZ.castShadow = true;
    group.add(armZ);

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(thickness * 1.35, height + 0.35, thickness * 1.35),
      postMat
    );
    post.position.set(cx, base + (height + 0.35) / 2, cz);
    post.castShadow = true;
    group.add(post);

    const capX = new THREE.Mesh(
      new THREE.BoxGeometry(armXLen, thickness * 0.7, thickness * 1.15),
      postMat
    );
    capX.position.set(armX.position.x, base + height + thickness * 0.2, cz);
    group.add(capX);

    const capZ = new THREE.Mesh(
      new THREE.BoxGeometry(thickness * 1.15, thickness * 0.7, armZLen),
      postMat
    );
    capZ.position.set(cx, base + height + thickness * 0.2, armZ.position.z);
    group.add(capZ);

    addWallBox(world, armX.position.x, y, cz, armXLen, height, thickness);
    addWallBox(world, cx, y, armZ.position.z, thickness, height, armZLen);
  }

  scene.add(group);
}

function addWallBox(world, x, y, z, w, h, d) {
  const body = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
    position: new CANNON.Vec3(x, y, z),
    collisionFilterGroup: GROUP.wall,
    collisionFilterMask: GROUP.player,
  });
  world.addBody(body);
}

function buildBedFrame() {
  const group = new THREE.Group();

  // White mattress — unchanged height
  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(BED.width + 0.6, 2.4, BED.depth + 0.6),
    new THREE.MeshLambertMaterial({ color: COLORS.sheet, flatShading: true })
  );
  mattress.position.y = -1.35;
  mattress.receiveShadow = true;
  group.add(mattress);

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(BED.width + 2.0, 2.0, BED.depth + 2.0),
    new THREE.MeshLambertMaterial({ color: COLORS.bedFrame, flatShading: true })
  );
  frame.position.y = -3.2;
  group.add(frame);

  const headboard = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 6, BED.depth + 2.0),
    new THREE.MeshLambertMaterial({ color: COLORS.bedFrame, flatShading: true })
  );
  headboard.position.set(-HALF_W - 1.4, -1.2, 0);
  group.add(headboard);

  return group;
}

/** Soft danger strips on open mid-edges — corners are safe behind L-rails. */
function buildSumoEdgeWarnings(scene) {
  const mat = new THREE.MeshBasicMaterial({
    color: COLORS.drag,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const group = new THREE.Group();
  const arm = CORNER_RAIL.arm;
  const openX = BED.width - arm * 2 - 0.6;
  const openZ = BED.depth - arm * 2 - 0.6;
  const y = BED.blanketBase + 0.04;
  const strip = 0.55;

  // ±Z mid-edges (along X)
  if (openX > 1) {
    for (const z of [HALF_D - 0.05, -HALF_D + 0.05]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(openX, strip), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, y, z);
      group.add(mesh);
    }
  }
  // ±X mid-edges (along Z)
  if (openZ > 1) {
    for (const x of [HALF_W - 0.05, -HALF_W + 0.05]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(strip, openZ), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, 0);
      group.add(mesh);
    }
  }

  scene.add(group);
}

/** Past the open mid-edge of the mattress (corners are blocked by L-rails). */
export function isRingOut(x, z) {
  const m = RINGOUT.margin;
  return x > HALF_W + m || x < -HALF_W - m || z > HALF_D + m || z < -HALF_D - m;
}

export function createTerrain(scene, world) {
  scene.add(buildBlanketThickness());
  scene.add(buildBlanketMesh());
  scene.add(buildBedFrame());
  buildSumoEdgeWarnings(scene);
  buildCornerRails(scene, world);
  world.addBody(buildHeightfieldBody());
}

export { HALF_W, HALF_D };
