# Cuddle Wars — 3D Prototype

A browser 3D physics platformer prototype: two chibi characters run and jump
across a lumpy 3D bed under an isometric orthographic camera, tackle-hug in
mid-air, then ride to the goal as one locked pair.

Built with **Three.js** (rendering) + **cannon-es** (physics) + **Vite**.
This is the 3D rewrite of the earlier 2D Phaser prototype in `../cuddle-wars`.

## Run

Node lives at `C:\Program Files\nodejs` (not on PATH). From this folder:

```
"C:\Program Files\nodejs\npm.cmd" install
"C:\Program Files\nodejs\npm.cmd" run dev
```

…or just launch `dev.cmd`. Dev server: http://localhost:5174

## Controls

| | Move | Jump | Dodge | Pillow (hold to grip/spin, release to throw) |
|---|---|---|---|---|
| **P1 (blue)** | `WASD` | `Space` | `Left Shift` | hold `F`, spin with `A`/`D` |
| **P2 (pink)** | Arrow keys | `Right Shift` (or Numpad 0) | `/` | hold `.`, spin with `←`/`→` |

`R` restarts. Movement is camera-relative (true isometric — "up" goes away from
the viewer).

## Mechanics

- **Slope speed (blanket ramps & valleys).** Which way you run over the lumpy bed
  matters: **downhill accelerates** (up to 1.9× — you can even ramp off a crest),
  **uphill drags** (down to 0.45×). Feedback is triple-redundant so it's obvious:
  a floating **green ▼** chevron + green body-glow when boosted, a **red ▲** +
  red glow when slowed, plus a live readout in the HUD.
- **Tackle tiers (impact matters).** Collide in mid-air and the *speed* of impact
  decides the outcome: a gentle bump **staggers** both; a clean, fast airborne hit
  locks the **tackle-hug** (the win move); an overpowered smash **WIPEOUT**s —
  both ragdoll head over heels, bounce on the mattress, and get back up. Hitting
  *too* hard is a mistake, so a controlled tackle is the skill.
- **Dodge → counter (steal the ride).** Tap dodge for a quick i-frame dash. Time
  it just as someone tackles you and you **COUNTER**: the attacker whiffs and
  *you* become the rider instead — roles flip.
- **Giant pillow (hammer throw).** A comically oversized pillow you can **walk
  on** while it rests. Grip a corner, spin to wind up, release to throw. A **quick
  tap without spinning gently drops** the pillow (no self-ragdoll). Heavy landings
  **dent** the blanket and raise a ripple around the impact; resting pillows
  **stack as forts** that reshape the terrain.
- **Grab-and-whirl (human hammer throw).** Near an opponent, grab (F / .) to seize
  them, spin in place, and release to hurl them — same wind-up feel as the pillow.
- **Corner L-rails.** Each corner has a short hard L-shaped boundary that blocks
  falling off. Mid-edges stay open for **sumo ring-outs**.
- **Tato the cat.** A high perch near the far corner — only a **big jump** mounts
  him briefly.

Once locked, the rider is elevated in a hug and the pair **leans** the way you
steer. Reach the glowing ring while locked to win.

## Architecture

| File | Role |
|---|---|
| `src/config.js` | All gameplay tuning knobs (movement, jump, tackle, camera, colors, collision groups) |
| `src/terrain.js` | `heightAt(x,z)` — the single source of truth for bed elevation, shared by the mesh and the physics heightfield; also the bed frame and edge walls |
| `src/player.js` | Character controller: a `free / stagger / ragdoll / getup` state machine over velocity-steered movement, slope physics, dodge, and kinematic ground-snap |
| `src/pillow.js` | The giant pillow: `resting / held / thrown` — walkable footprint, carried flop, ballistic tumble |
| `src/effects.js` | Particle burst + trauma-based camera shake |
| `src/main.js` | Scene/camera/lights, input, tackle-tier resolution, counter, pillow wiring, slope indicators, game loop |

### Notable design decisions

- **Kinematic ground handling.** The player sphere does *not* physically collide
  with the terrain heightfield (collision groups exclude it). Instead the
  controller snaps the body to `heightAt()` each frame and zeroes downward
  velocity when grounded. Letting cannon's soft heightfield contact hold the
  player up caused it to sink and bled off horizontal speed. Physics collision
  is used only for the bed-edge walls. See `PLAYER` / `GROUP` in config.
- **Hybrid game loop.** `requestAnimationFrame` drives smooth playback, but a
  `setInterval` watchdog keeps the sim ticking if rAF is paused (backgrounded
  tab), so the game never hard-freezes when tabbed away.
- **Rider/mount, not P1/P2.** The lock tracks a `rider` and `mount` reference
  rather than hard-coding P1, so the dodge-counter can flip who rides whom.
- **Pluggable ground sampler.** Players read ground height through a
  `groundAt(x,z)` callback; `main` passes one that returns the resting pillow's
  top when you're over it, which is what makes the pillow walkable.
- **Ragdoll is procedural.** Bodies stay fixed-rotation spheres; the tumble is a
  hand-integrated ballistic bounce (`postStep`) with the mesh spun about a
  head-over-foot axis, then a short `getup` blend back upright.

### Debug hook

`window.__cw` exposes `sim(seconds)`, `state`, `press/release(code)`,
`warpTo(x,z,which)`, `setVel`, `pillowAt`, `keys`, `poses()` for scripted
playtesting from the console. Harmless to gameplay. Note: `state.pN.pos` is a
cannon `Vec3` (`.x/.y/.z`), while `state.pillow.pos` / `poses()` return arrays.

## Deliberately out of scope (per brief)

Final art/animations, sound, menus, multiple levels, mobile touch, real blanket
texture, and real P2 AI. This is movement + terrain + tackle *feel* first.
