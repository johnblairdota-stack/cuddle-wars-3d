import * as THREE from 'three';

/**
 * The whole business fits in one warm room: reception by the door, a yoga bay
 * with two mats under a soft class light, one massage table, a props shelf,
 * and the house cat's bed. Small on purpose — readable in a single screenshot.
 */

export const STUDIO = {
  w: 16, // x extent
  d: 12, // z extent
  wallH: 3.1,
  doorHalf: 1.1, // door gap half-width on the south wall, centred on x=0

  guestSpawn: { x: 0, z: 4.9, yaw: Math.PI }, // just inside the door, facing in
  hostSpawn: { x: 2.4, z: 3.4, yaw: Math.PI * 0.85 },

  // Two mats, one per person — the "fair halves" of the studio class
  mats: [
    { x: -4.9, z: -2.4, yaw: Math.PI * 0.5 }, // faces east, toward the room
    { x: -2.7, z: -2.4, yaw: Math.PI * 0.5 },
  ],

  table: {
    x: 4.8,
    z: -2.3,
    topY: 0.78,
    giveSpot: { x: 3.7, z: -2.3, yaw: Math.PI * 0.5 }, // giver stands west side
  },

  shelf: { x: -5.4, z: -5.35 },
  propSpots: [
    { x: -6.3, z: -5.25 },
    { x: -5.4, z: -5.25 },
    { x: -4.5, z: -5.25 },
  ],

  catBed: { x: 6.9, z: 4.7 },
};

const P = {
  wall: 0x9fb59a,
  wallLow: 0x86a081,
  floorA: 0xb98d5f,
  floorB: 0xa87d52,
  rug: 0xefe6d4,
  rugTrim: 0xc96f4a,
  wood: 0x6f5138,
  woodLight: 0x8a6a49,
  matA: 0x8fb98b,
  matB: 0xd08a6a,
  cushion: 0xf1e4cd,
  window: 0xffe3ad,
  plant: 0x4f7a45,
};

function lam(hex) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
}

function box(w, h, d, hex, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(hex));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * @returns {{ group, colliders: Array<{minX,maxX,minZ,maxZ}>, matMeshes, classLight }}
 */
export function buildStudio(scene) {
  const g = new THREE.Group();
  const HW = STUDIO.w / 2;
  const HD = STUDIO.d / 2;
  const colliders = [];

  const addCollider = (cx, cz, hw, hd) => {
    colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
  };

  // ---- floor: warm planks ----
  const plankW = 1.6;
  for (let i = 0; i < STUDIO.w / plankW; i++) {
    const px = -HW + plankW * (i + 0.5);
    const f = box(plankW - 0.04, 0.12, STUDIO.d, i % 2 ? P.floorA : P.floorB, px, -0.06, 0);
    f.castShadow = false;
    g.add(f);
  }

  // ---- rug in the middle ----
  const rugTrim = box(4.6, 0.02, 3.4, P.rugTrim, 0.4, 0.015, 0.6);
  rugTrim.castShadow = false;
  g.add(rugTrim);
  const rug = box(4.2, 0.02, 3.0, P.rug, 0.4, 0.03, 0.6);
  rug.castShadow = false;
  g.add(rug);

  // ---- walls: one-sided panels facing inward. From outside or above the
  // camera sees straight through, so a distant orbit reads like a dollhouse.
  const wallY = STUDIO.wallH / 2;
  const panel = (w, h, x, y, z, yawRot, hex = P.wall) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lam(hex));
    m.position.set(x, y, z);
    m.rotation.y = yawRot;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  // North wall, built around two real window openings (x spans of 2.4 at
  // centres -4.4 and 0.6; opening runs y 1.1 → 2.6)
  const WIN = { y0: 1.1, y1: 2.6, half: 1.2, centers: [-4.4, 0.6] };
  panel(2.4, STUDIO.wallH, -6.8, wallY, -HD, 0);
  panel(2.6, STUDIO.wallH, -1.9, wallY, -HD, 0);
  panel(HW - 1.8, STUDIO.wallH, (1.8 + HW) / 2, wallY, -HD, 0);
  for (const wx of WIN.centers) {
    panel(WIN.half * 2, WIN.y0, wx, WIN.y0 / 2, -HD, 0); // below sill
    panel(WIN.half * 2, STUDIO.wallH - WIN.y1, wx, (WIN.y1 + STUDIO.wallH) / 2, -HD, 0); // above
    // glass — see the street through it from either side
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(WIN.half * 2, WIN.y1 - WIN.y0),
      new THREE.MeshBasicMaterial({ color: 0xd6e8ef, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    );
    glass.position.set(wx, (WIN.y0 + WIN.y1) / 2, -HD);
    g.add(glass);
    // frame
    g.add(box(2.6, 0.1, 0.1, P.wood, wx, WIN.y1 + 0.05, -HD + 0.04));
    g.add(box(2.6, 0.12, 0.14, P.wood, wx, WIN.y0 - 0.05, -HD + 0.06)); // sill
    g.add(box(0.1, WIN.y1 - WIN.y0 + 0.2, 0.1, P.wood, wx - WIN.half - 0.04, 1.85, -HD + 0.04));
    g.add(box(0.1, WIN.y1 - WIN.y0 + 0.2, 0.1, P.wood, wx + WIN.half + 0.04, 1.85, -HD + 0.04));
    g.add(box(0.06, WIN.y1 - WIN.y0, 0.05, P.wood, wx, 1.85, -HD + 0.03)); // mullion
  }
  addCollider(0, -HD - 0.1, HW, 0.15);

  // East and west walls (inner faces)
  panel(STUDIO.d, STUDIO.wallH, HW, wallY, 0, -Math.PI / 2);
  addCollider(HW + 0.1, 0, 0.15, HD);
  panel(STUDIO.d, STUDIO.wallH, -HW, wallY, 0, Math.PI / 2);
  addCollider(-HW - 0.1, 0, 0.15, HD);

  // South wall, split around the door
  const segW = HW - STUDIO.doorHalf;
  panel(segW, STUDIO.wallH, -(STUDIO.doorHalf + segW / 2), wallY, HD, Math.PI);
  addCollider(-(STUDIO.doorHalf + segW / 2), HD + 0.1, segW / 2, 0.15);
  panel(segW, STUDIO.wallH, STUDIO.doorHalf + segW / 2, wallY, HD, Math.PI);
  addCollider(STUDIO.doorHalf + segW / 2, HD + 0.1, segW / 2, 0.15);
  // door frame + open door leaf
  g.add(box(0.14, 2.3, 0.4, P.wood, -STUDIO.doorHalf, 1.15, HD));
  g.add(box(0.14, 2.3, 0.4, P.wood, STUDIO.doorHalf, 1.15, HD));
  g.add(box(0.14, 2.3, 0.12, P.wood, 0, 1.15, HD + 0.22).rotateY(0.9));
  // back-stop just outside the door so nobody wanders into the street (yet)
  addCollider(0, HD + 1.1, STUDIO.doorHalf + 0.4, 0.3);

  // Ceiling: a down-facing plane — cozy from inside, invisible from the sky
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(STUDIO.w, STUDIO.d),
    lam(0xe8ddc8)
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = STUDIO.wallH;
  g.add(ceil);

  // wainscoting stripe
  const skirt = box(STUDIO.w, 0.5, 0.06, P.wallLow, 0, 0.25, -HD + 0.04);
  skirt.castShadow = false;
  g.add(skirt);

  // ---- reception desk near the door ----
  g.add(box(2.2, 0.95, 0.85, P.wood, 2.7, 0.475, 4.4));
  g.add(box(2.4, 0.08, 1.0, P.woodLight, 2.7, 0.99, 4.4));
  addCollider(2.7, 4.4, 1.2, 0.52);
  // little sign on the desk
  g.add(box(0.5, 0.32, 0.05, P.rug, 2.2, 1.2, 4.25));

  // ---- yoga bay: two mats + class light disc ----
  const matMeshes = [];
  STUDIO.mats.forEach((m, i) => {
    const wrap = new THREE.Group();
    wrap.position.set(m.x, 0, m.z);
    wrap.rotation.y = m.yaw;
    const trim = box(0.86, 0.03, 2.0, i === 0 ? P.matA : P.matB, 0, 0.015, 0);
    trim.castShadow = false;
    wrap.add(trim);
    const top = box(0.74, 0.03, 1.88, P.cushion, 0, 0.035, 0);
    top.castShadow = false;
    wrap.add(top);
    g.add(wrap);
    matMeshes.push(wrap);
  });
  // soft "class in session" disc under the bay
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xffdf9e, transparent: true, opacity: 0.13, depthWrite: false })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(-3.8, 0.075, -2.3);
  g.add(disc);

  // ---- massage table ----
  const t = STUDIO.table;
  g.add(box(0.95, 0.14, 2.05, P.wood, t.x, t.topY - 0.07, t.z));
  g.add(box(0.85, 0.16, 1.95, P.cushion, t.x, t.topY + 0.06, t.z));
  // face cradle
  g.add(box(0.4, 0.1, 0.34, P.matB, t.x, t.topY + 0.12, t.z + 1.12));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(box(0.1, t.topY, 0.1, P.wood, t.x + sx * 0.38, t.topY / 2 - 0.07, t.z + sz * 0.88));
    }
  }
  addCollider(t.x, t.z, 0.55, 1.1);
  // folded towel
  g.add(box(0.34, 0.08, 0.26, P.matA, t.x, t.topY + 0.18, t.z - 0.75));

  // ---- props shelf (north-west) ----
  g.add(box(2.9, 0.09, 0.6, P.woodLight, STUDIO.shelf.x, 0.72, STUDIO.shelf.z));
  g.add(box(2.9, 0.09, 0.6, P.woodLight, STUDIO.shelf.x, 0.3, STUDIO.shelf.z));
  g.add(box(0.12, 0.85, 0.55, P.wood, STUDIO.shelf.x - 1.42, 0.42, STUDIO.shelf.z));
  g.add(box(0.12, 0.85, 0.55, P.wood, STUDIO.shelf.x + 1.42, 0.42, STUDIO.shelf.z));
  addCollider(STUDIO.shelf.x, STUDIO.shelf.z, 1.55, 0.42);
  // rolled towels living on the lower shelf (decor — thrown bolsters are separate)
  for (const dx of [-0.9, -0.2, 0.5, 1.1]) {
    const towel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 8), lam(P.rug));
    towel.rotation.z = Math.PI / 2;
    towel.position.set(STUDIO.shelf.x + dx, 0.43, STUDIO.shelf.z);
    g.add(towel);
  }

  // ---- cat bed ----
  const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.22, 12), lam(P.matB));
  bed.position.set(STUDIO.catBed.x, 0.11, STUDIO.catBed.z);
  bed.receiveShadow = true;
  g.add(bed);
  const bedPad = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12), lam(P.cushion));
  bedPad.position.set(STUDIO.catBed.x, 0.22, STUDIO.catBed.z);
  g.add(bedPad);

  // ---- plants in two corners ----
  for (const [px, pz] of [[-HW + 0.8, HD - 0.8], [HW - 0.8, -HD + 0.8]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.5, 8), lam(P.rugTrim));
    pot.position.set(px, 0.25, pz);
    pot.castShadow = true;
    g.add(pot);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), lam(P.plant));
    bush.position.set(px, 0.85, pz);
    bush.castShadow = true;
    g.add(bush);
    const bushTop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), lam(P.plant));
    bushTop.position.set(px + 0.1, 1.25, pz - 0.05);
    g.add(bushTop);
    addCollider(px, pz, 0.4, 0.4);
  }

  // ---- lighting ----
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x4a4034, 0.95));
  const sun = new THREE.DirectionalLight(0xffe8c8, 1.15);
  sun.position.set(5, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  scene.add(sun);
  // warm class light over the yoga bay (its intensity breathes during flows)
  const classLight = new THREE.PointLight(0xffd9a0, 0.55, 9, 1.6);
  classLight.position.set(-3.8, 2.6, -2.3);
  scene.add(classLight);
  const tableLight = new THREE.PointLight(0xffe0b8, 0.4, 7, 1.6);
  tableLight.position.set(4.8, 2.5, -2.3);
  scene.add(tableLight);

  scene.add(g);
  return { group: g, colliders, matMeshes, classLight };
}
