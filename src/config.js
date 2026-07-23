// Central tuning knobs. Everything gameplay-feel lives here so playtesting is
// a one-file edit.

export const BED = {
  width: 44, // world X extent — retreat-sized bed
  depth: 30, // world Z extent
  cell: 0.5, // heightfield sample spacing (also the visual poly size)
  amplitude: 1.15, // scales the ridge function (steeper = ramps matter more)
  blanketBase: 1.55, // lifts the whole red blanket above the white mattress
  contourStep: 0.35, // height between topo bands (readable slope cues)
  rimFlat: 3.0, // flat border width at the bed edge
  padFlat: 3.2, // radius of the flattened spawn / goal pads
};

export const PLAYER = {
  radius: 0.5, // physics sphere radius
  mass: 1,

  moveSpeed: 7.0,
  groundAccel: 55, // how fast we reach moveSpeed on the ground
  airAccel: 26, // reduced but present -> "controllable" air steering

  jumpSpeed: 9.2,
  gravity: -20,
  fallMultiplier: 1.9, // heavier on the way down = snappy but still floaty up
  lowJumpMultiplier: 2.6, // applied when jump is released early

  coyoteTime: 0.12, // grace period after walking off a ledge
  jumpBuffer: 0.12, // grace period for pressing jump before landing
  groundTolerance: 0.22, // feet-to-terrain gap still counted as grounded
};

export const TACKLE = {
  range: 1.2, // centre-to-centre distance that counts as contact
  minAirSpeed: 2.2, // |vertical velocity| that proves this is a jump
  extraMass: 0.9, // combined pair is heavier

  // Impact tiers, keyed on the relative speed of the collision:
  //   gentle  (>= staggerSpeed)          -> both stagger (a shove)
  //   solid   (>= lockSpeed, airborne)   -> tackle-hug LOCK (the win move)
  //   massive (>= ragdollSpeed)          -> both RAGDOLL, head over heels
  staggerSpeed: 3.2, // below this, contact is ignored entirely
  lockSpeed: 5.0, // a clean airborne tackle locks the hug
  ragdollSpeed: 12.0, // too much force -> everyone wipes out instead

  // Piggyback cling — seat by PELVIS on mid-back (not by feet).
  ridePelvisY: 0.98, // pelvis at mid-back — rider head lands beside the mount's
  rideBack: 0.44, // riding on the back, bodies touching but not merged
  rideSide: 0.05, // near-centered, tiny offset for the over-shoulder peek

  riderPitch: 0,
  maxLean: 0.3,
  leanResponse: 10,
  headSteer: 0.55,

  // Fight for control — mount holds a direction long enough to steal the wheel
  wrestleNeed: 0.48, // seconds of committed mount steer to punch through
  fightDuration: 0.62, // how long the mount steers
  fightCooldown: 1.25, // quiet period before another steal
  wrestleDecay: 0.9, // how fast the wrestle meter drains when mount lets go

  // Break free / kick off while locked
  breakDodgeTaps: 4, // mount mashes dodge this many times to escape
  breakTapWindow: 1.35, // seconds to land those taps
  kickUp: 8.5, // mount knock-up on kick-off
  kickAway: 11, // how hard the mount is yeeted
  /** Tackler's sky launch — clears the loft with room to spare. */
  kickLaunchUp: 22,
  kickLaunchAway: 2.8, // mostly vertical
  /** Seconds after kick-off before short-hop gravity can cut the arc. */
  kickLaunchHang: 1.35,
  flipTime: 0.72, // flip pose during the ascent
  flipSpin: 14, // rad/s of the perfect flip
};

export const GOAL = {
  radius: 1.7,
};

// Collision groups. The player is driven kinematically over the terrain via the
// exact heightAt() snap, so it must NOT physically collide with the heightfield
// (that fight cancels horizontal velocity). It only collides with the edge
// walls that keep it on the mattress.
export const GROUP = {
  player: 1,
  terrain: 2,
  wall: 4,
};

// Blanket slopes speed you up or slow you down depending on which way you run.
// Running downhill accelerates (and can launch you off a crest); running uphill
// drags. Feedback: a green ▼ / speed glow means boosted, a red ▲ means slowed.
export const SLOPE = {
  sampleEps: 0.4, // finite-difference distance for the terrain gradient
  speedFactor: 1.15, // how strongly the along-travel slope scales speed
  minMul: 0.45, // uphill can't drop you below this fraction of moveSpeed
  maxMul: 1.9, // downhill can't push you past this multiple
  deadzone: 0.07, // |slope| below this reads as flat (no boost/drag, no chevron)
  launchSlope: 0.5, // downhill steepness needed to ramp off a crest
  launchScale: 3.4, // how much speed converts to a launch pop
};

export const STAGGER = {
  time: 0.42, // input-locked stun after a shove
  knockback: 6.5, // horizontal push away from the impact
  up: 2.6, // little pop so it reads
  damping: 5.0, // how fast the knockback bleeds off
};

// A "massive" tackle (or a thrown pillow) sends bodies tumbling head over heels.
export const RAGDOLL = {
  time: 1.25, // minimum flail time before recovery is allowed
  launch: 9.5, // horizontal launch speed away from impact
  up: 8.5, // upward launch
  spin: 14, // tumble rate (rad/s), head-over-foot
  restitution: 0.46, // bounciness against the mattress
  groundFriction: 0.62, // horizontal speed kept per bounce
  spinFriction: 0.72, // spin kept per bounce
  settleSpeed: 1.6, // |velocity| under which a bounce is treated as landed
  recoverSpeed: 2.2, // settled + this slow + timer done -> get up
  getup: 0.32, // seconds to lerp back upright
};

// Dodge: a quick i-frame dash. Time it just before an incoming tackle to COUNTER
// — the incoming attacker whiffs and you steal the ride (roles flip).
export const DODGE = {
  speed: 12.5, // dash burst velocity
  hop: 2.4, // loft during the roll arc
  invuln: 0.42, // i-frame / counter window (matches reworked roll)
  cooldown: 0.55,
  rollSpins: 1.0, // one full forward roll
};

// The giant pillow: comically bigger than a player. Rests as a walkable platform;
// grip it by a CORNER and it swings on a tether. There is no point-and-throw — you
// must spin in place to wind up angular momentum, then release on the beat so the
// tangent flings it at your target. Power = spin speed; aim = release timing.
export const PILLOW = {
  size: [3.2, 0.85, 2.4], // slightly puffier slab
  grabRange: 2.4,

  // Hammer-throw geometry (all while 'held'):
  // Near corner stays at CHEST/HAND height so the two-hand lean-away reads clearly
  // (a high orbit made the grip look like a T-pose from the iso camera).
  tether: 0.65,
  reach: 0.85,
  anchorHeight: 0.52,
  sag: 0.12,

  // Wind-up:
  spinAccel: 9.0,
  omegaMax: 7.5,
  spinDrag: 1.6,
  riseGain: 0.02,
  riseMax: 0.22,
  spinMoveMul: 0.28,

  // Release:
  minThrowOmega: 1.4,
  throwGain: 1.0,
  throwUp: 3.2,
  tumbleGain: 0.75,
  dropHitGrace: 0.35,
  /** After a real throw, ignore hits briefly so the near pillow clears the thrower. */
  throwSafeTime: 0.55,
  /** Nudge the pillow along the release tangent so it leaves the grip zone. */
  throwClearance: 0.85,

  // Contesting a spinning pillow
  contestTime: 0.3,

  // Soft pillow flight / landing (flops, doesn't ping like a ball)
  gravity: -18,
  airDrag: 1.15,
  restitution: 0.22,
  groundFriction: 0.42,
  spinFriction: 0.48,
  settleSpeed: 1.8,
  maxBounces: 4,

  // Ground response — pillows dent easier than body slams
  dentMinImpact: 2.2,
  dentForceScale: 1.35,

  // Squash & jiggle
  squashFromImpact: 0.09,
  squashMax: 0.55,
  squashRecover: 7.5,
  restSquash: 0.08,
  jiggleFreq: 14,
  jiggleDecay: 5,

  hitRange: 2.1,
  hitHeight: 1.65,
  hitKnockback: 8.0,
};

export const CAMERA = {
  // Classic isometric: 45 degrees of yaw, ~30 degrees of tilt.
  offset: [18, 18, 18],
  viewSize: 18, // base ortho half-height; zooms out when players separate
  viewSizeMin: 16,
  viewSizeMax: 32,
  zoomPerMeter: 0.55, // extra size per metre of player separation
  follow: 5.5, // higher = tighter follow
};

export const COLORS = {
  bg: 0x1b1226,
  blanketLow: 0xb05c72,
  blanketHigh: 0xf3a98c,
  blanketMid: 0xd4788a, // mid elevation band
  blanketContour: 0x6e2f42, // topo contour stitch lines
  blanketDeep: 0x8a3d54, // valley / under-blanket bulk
  bedFrame: 0x6b4630,
  sheet: 0xf2e6dd,
  man: 0xe8c44a, // yellow shorts (legacy shirt color fallback)
  woman: 0xd4789a, // pink pajamas
  skin: 0xe0a888, // default / legacy
  manSkin: 0xe0a888,
  womanSkin: 0xb87858,
  manHair: 0xd4652a,
  manBeard: 0xb45528,
  womanHair: 0x2a1810,
  pajama: 0xd4789a,
  pajamaDark: 0xb85f82,
  shorts: 0xe8c44a,
  shortsPattern: 0xf5e6a8,
  goal: 0xffe27a,
  spark: 0xffe9a8,
  pillow: 0xf6ede0, // cream
  pillowSeam: 0xd8c7b2,
  boost: 0x54e06a, // downhill / sped-up feedback (green)
  drag: 0xff5d5d, // uphill / slowed feedback (red)
  rope: 0xf5d4a8,
  catFur: 0xd4a05a, // warm tabby orange
  catCream: 0xf0d9b0, // belly / muzzle
  catDark: 0x6b4423, // stripe brown
  catStripe: 0x8a5a2b,
  catNose: 0xe8899a,
  catEye: 0x3d8f4a,
  catPupil: 0x1a1210,
};

// Sumo ring-out: open mid-edges let you get knocked off; corner L-rails block escape.
export const RINGOUT = {
  margin: 0.35, // how far past the mattress rim counts as out
  pointsToWin: 3,
};

// Hard L-shaped corner rails — two short segments per corner that block falling off.
export const CORNER_RAIL = {
  arm: 2.8, // length of each L arm along the rim
  height: 1.35,
  thickness: 0.22,
  inset: 0.15, // how far inward from the absolute rim
};

// Blanket dents from heavy landings; bulge ripples around impacts.
export const DEFORM = {
  minImpact: 5.5, // landing speed needed to dent (body slam)
  pillowMinImpact: 2.2, // soft pillows still leave a mark
  dentDepth: 0.42,
  bulgeHeight: 0.22,
  bulgeRadius: 2.8,
  pillowFortBump: 0.28, // resting pillows raise the blanket locally
  recovery: 0.015, // very slow spring-back (mostly permanent forts)
};

// Human hammer throw — grab a nearby player and spin to hurl them.
export const PLAYER_GRAB = {
  range: 1.55,
  tether: 0.95,
  spinAccel: 8.5,
  omegaMax: 6.8,
  spinDrag: 1.55,
  minThrowOmega: 2.0,
  throwGain: 1.15,
  spinMoveMul: 0.28,
};

// The point of the game now: find the glowing circle, step in, and flow through
// a rhythm-timed yoga sequence. Zen wins matches; everything else is warm chaos.
export const YOGA = {
  circleRadius: 4.6, // recycled goal spotlight, super-sized
  matOffset: 2.1, // each player's mat sits on their own fair half
  posesPerSession: 6,
  zenToWin: 3,

  // Rhythm (very slow to start — this is a calm game)
  beatTimeStart: 5.2, // seconds of wind-up before the first chime
  beatTimeMin: 3.4, // never faster than this
  beatTimeStep: 0.35, // each pose trims the wind-up slightly
  beatWindow: 0.55, // press inside this much of the chime = hit
  missGrace: 0.65, // this long past the chime = gentle retry
  holdTime: 1.6, // savour each pose before the next wind-up

  sessionCooldown: 2.5, // after leaving, before you can restart
  relocateDelay: 1.5, // circle drifts to a new spot after a session
};

// Tato — giant tabby on the blanket. Mostly a peaceful roamer now: he wanders
// the bed, and only turns aggressor when pillow-bonked (rage chase) or when
// someone is deep in yoga — then he occasionally stalks over to interrupt.
export const CAT = {
  spawnX: 5.2,
  spawnZ: -5.5,
  scale: 3.6,
  mountRange: 2.2,
  mountMinAbove: 1.4, // jump onto his back
  hitRange: 3.6,
  hitHeight: 3.6,
  eatRange: 2.35, // must close to this to gulp during a chase
  eatProximity: 2.8, // legacy alias used by old nearest-in-range picks
  eatTime: 1.4,
  chaseTime: 4.5, // angry sprint after a pillow bonk — long enough to read as rage
  chaseSpeed: 9.2, // faster than players, but you can still outrun if you start far
  chaseAccel: 40,
  moveSpeed: 6.2,
  accel: 28,
  maxLean: 0.14, // much softer than tackle-hug lean
  leanResponse: 8,
  rideUp: 2.25, // sit on Tato's back — high enough to see the body, not floating
  rideBack: 0.2,
  bedMargin: 1.4, // keep paws on the mattress

  // Passive roaming (default behaviour)
  wanderSpeed: 2.3,
  wanderAccel: 7,
  wanderPauseMin: 1.5, // sit and blink between strolls
  wanderPauseMax: 4.5,
  wanderMargin: 3.5, // stay away from the rim

  // Yoga hunting — while someone flows, he sometimes stalks over to ruin it.
  // Tuned so a clean ~40s flow usually finishes; the threat is spice, not a wall.
  huntFuseMin: 24, // seconds of active yoga before he MIGHT come
  huntFuseMax: 55,
  huntSpeed: 6.8, // padding over with intent — escapable if you bail early
  pounceRange: 2.3,
  huntCooldown: 30, // grace period after a pounce (or a failed hunt)
};

// Floating loft platforms — randomized each match.
export const PLATFORMS = {
  count: 5,
  minY: 4.6,
  maxY: 8.4,
  margin: 7, // keep clear of the rim
  minGap: 7.5, // spacing between platforms
};
