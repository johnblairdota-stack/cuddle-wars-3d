/**
 * Kinematic character controller for the flat studio floor: camera-relative
 * movement, circle-vs-AABB sliding against walls and furniture. No physics
 * engine — the room is small and honest.
 */

const SPEED = 3.6;
const ACCEL = 22;
const RADIUS = 0.34;

export class StudioBody {
  constructor(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
  }

  /** camYaw: camera yaw so sticks are camera-relative. */
  update(dt, input, camYaw, colliders, frozen = false) {
    let dx = 0;
    let dz = 0;
    if (!frozen && input.moving) {
      // Camera-relative: "up" walks away from the camera, "right" is screen-right.
      // Camera sits at player + (sin yaw, cos yaw)·d, so forward = -(sin, cos)
      // and screen-right = (cos, -sin).
      const sin = Math.sin(camYaw);
      const cos = Math.cos(camYaw);
      dx = input.mx * cos + input.mz * sin;
      dz = -input.mx * sin + input.mz * cos;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }

    const t = Math.min(1, (ACCEL * dt) / SPEED);
    this.vx += (dx * SPEED - this.vx) * t;
    this.vz += (dz * SPEED - this.vz) * t;
    if (frozen) {
      this.vx = 0;
      this.vz = 0;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.collide(colliders);

    this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.4) {
      const want = Math.atan2(this.vx, this.vz);
      let diff = want - this.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.yaw += diff * Math.min(1, 14 * dt);
    }
  }

  collide(colliders) {
    for (const c of colliders) {
      const nx = Math.max(c.minX, Math.min(c.maxX, this.x));
      const nz = Math.max(c.minZ, Math.min(c.maxZ, this.z));
      const ddx = this.x - nx;
      const ddz = this.z - nz;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 >= RADIUS * RADIUS) continue;
      const d = Math.sqrt(d2);
      if (d > 1e-5) {
        const push = (RADIUS - d) / d;
        this.x += ddx * push;
        this.z += ddz * push;
      } else {
        // Centre inside the box — push out along the shallowest axis
        const left = Math.abs(this.x - c.minX);
        const right = Math.abs(c.maxX - this.x);
        const near = Math.abs(this.z - c.minZ);
        const far = Math.abs(c.maxZ - this.z);
        const m = Math.min(left, right, near, far);
        if (m === left) this.x = c.minX - RADIUS;
        else if (m === right) this.x = c.maxX + RADIUS;
        else if (m === near) this.z = c.minZ - RADIUS;
        else this.z = c.maxZ + RADIUS;
      }
    }
  }
}
