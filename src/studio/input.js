/**
 * Merged input: keyboard + mouse-look + first connected gamepad.
 * Gamepad-first design: left stick moves, right stick orbits the camera,
 * A (0) interacts / confirms the beat, X (2) grabs / throws a prop.
 * Keyboard: WASD move, Q/E or pointer-lock mouse orbit, Space/Enter confirm,
 * F grab/throw.
 */

const DEAD = 0.18;

export class StudioInput {
  constructor(canvas) {
    this.held = new Set();
    this.pressedNow = new Set(); // cleared every frame by consume()
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.padButtons = [false, false, false, false];
    /** Debug/virtual stick so tests can drive movement without real input. */
    this.virtualMove = { x: 0, z: 0 };

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressedNow.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('click', () => {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
  }

  /** Read the whole frame's input once; edge-triggered flags reset after. */
  consume() {
    const pad = (navigator.getGamepads?.() || []).find((p) => p && p.connected);

    let mx = 0;
    let mz = 0;
    if (this.held.has('KeyW') || this.held.has('ArrowUp')) mz -= 1;
    if (this.held.has('KeyS') || this.held.has('ArrowDown')) mz += 1;
    if (this.held.has('KeyA') || this.held.has('ArrowLeft')) mx -= 1;
    if (this.held.has('KeyD') || this.held.has('ArrowRight')) mx += 1;

    let camDX = this.mouseDX * 0.0042;
    let camDY = this.mouseDY * 0.003;
    this.mouseDX = 0;
    this.mouseDY = 0;
    if (this.held.has('KeyQ')) camDX -= 0.045;
    if (this.held.has('KeyE')) camDX += 0.045;

    // Space / Enter interact + confirm the beat; Q/E orbit; F handles props
    let interactPressed = this.pressedNow.has('Space') || this.pressedNow.has('Enter');
    let grabPressed = this.pressedNow.has('KeyF');

    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const az = pad.axes[1] ?? 0;
      if (Math.abs(ax) > DEAD) mx += ax;
      if (Math.abs(az) > DEAD) mz += az;
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.abs(rx) > DEAD) camDX += rx * 0.055;
      if (Math.abs(ry) > DEAD) camDY += ry * 0.03;

      const down = (i) => !!pad.buttons[i]?.pressed;
      if (down(0) && !this.padButtons[0]) interactPressed = true; // A
      if (down(2) && !this.padButtons[2]) grabPressed = true; // X
      this.padButtons = [down(0), down(1), down(2), down(3)];
    }

    mx += this.virtualMove.x;
    mz += this.virtualMove.z;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    const out = {
      mx,
      mz,
      camDX,
      camDY,
      interactPressed,
      grabPressed,
      moving: len > 0.12,
    };
    this.pressedNow.clear();
    return out;
  }
}
