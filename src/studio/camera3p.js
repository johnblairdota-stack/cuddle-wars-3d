import * as THREE from 'three';

/**
 * Distant, free third-person camera. Yaw/pitch orbit from mouse or right
 * stick with gentle follow lag. It is allowed to climb above the roof and
 * outside the walls — the shell is one-sided, so from out there the studio
 * reads like a dollhouse.
 */
export class ThirdPersonCam {
  constructor(aspect) {
    this.cam = new THREE.PerspectiveCamera(50, aspect, 0.08, 120);
    this.yaw = Math.PI; // start looking north into the room
    this.pitch = 0.52;
    this.dist = 6.6;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.snapped = false;
  }

  /** target: {x, z}; focus (optional): world point to frame instead of orbit. */
  update(dt, target, input, focus = null) {
    this.yaw += input.camDX;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.camDY, 0.1, 1.25);

    const head = 1.35;
    let wantLook;
    let wantPos;
    if (focus) {
      // Session framing: pull to a calm fixed shot of the station
      wantLook = new THREE.Vector3(focus.x, focus.y ?? 1.0, focus.z);
      const a = focus.camYaw ?? this.yaw;
      const d = focus.camDist ?? 4.6;
      wantPos = new THREE.Vector3(
        focus.x + Math.sin(a) * d,
        (focus.y ?? 1.0) + 1.7,
        focus.z + Math.cos(a) * d
      );
    } else {
      wantLook = new THREE.Vector3(target.x, head, target.z);
      const horiz = Math.cos(this.pitch) * this.dist;
      wantPos = new THREE.Vector3(
        target.x + Math.sin(this.yaw) * horiz,
        head + Math.sin(this.pitch) * this.dist,
        target.z + Math.cos(this.yaw) * horiz
      );
    }

    // Never dip under the floor; the sky is fair game
    wantPos.y = Math.max(0.45, wantPos.y);

    if (!this.snapped) {
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
      this.snapped = true;
    }
    const k = 1 - Math.exp(-9 * dt);
    const kl = 1 - Math.exp(-12 * dt);
    this.pos.lerp(wantPos, k);
    this.look.lerp(wantLook, kl);

    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.look);
  }

  resize(aspect) {
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
  }
}
