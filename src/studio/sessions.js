import { YOGA_MOVES } from '../character.js';
import { STUDIO } from './level.js';
import { GROUND_POSES } from './poseBlend.js';

/**
 * Host-authoritative studio sessions.
 *
 * Yoga: claim a mat, then a slow rhythm of poses — a halo closes on a gold
 * ring; confirm on the chime. Misses just breathe and retry. Completing the
 * flow earns +1 calm.
 *
 * Massage: one person lies on the table, the other gives — a gentler, shorter
 * beat loop. Completing it earns BOTH +1 calm (it is a kindness machine).
 *
 * All timing uses the host clock; snapshots carry absolute beat deadlines so
 * guests render rings from synced time.
 */

export const CALM_TARGET = 3;

const YOGA_POSES_PER_FLOW = 5;
const YOGA_DUR_START = 4.6;
const YOGA_DUR_MIN = 3.2;
const YOGA_DUR_STEP = 0.35;
const BEAT_WINDOW = 0.5;
const MISS_GRACE = 0.6;
const HOLD_TIME = 1.5;

const MASSAGE_BEATS = 5;
const MASSAGE_DUR = 3.0;

/**
 * Proximity → possible interaction. Shared by host (live state) and guest
 * (latest snapshot), so prompts agree on both screens.
 * view: { yogaOccupied: [bool, bool], lying: id|-1, massageActive: bool }
 */
export function availableAt(view, id, pos, twoPresent) {
  for (let m = 0; m < STUDIO.mats.length; m++) {
    if (view.yogaOccupied[m]) continue;
    const mat = STUDIO.mats[m];
    if (Math.hypot(pos.x - mat.x, pos.z - mat.z) < 1.15) {
      return { kind: 'yoga', mat: m, label: 'begin a yoga flow' };
    }
  }
  const t = STUDIO.table;
  const gs = t.giveSpot;
  if (view.lying >= 0 && view.lying !== id && !view.massageActive) {
    if (Math.hypot(pos.x - gs.x, pos.z - gs.z) < 1.25) {
      return { kind: 'give', label: 'give a massage' };
    }
  }
  if (view.lying < 0 && Math.hypot(pos.x - t.x, pos.z - t.z) < 1.7) {
    if (!twoPresent) return { kind: 'tableSolo', label: 'massage needs a guest' };
    return { kind: 'lie', label: 'lie on the table' };
  }
  return null;
}

/**
 * A flow reads like a real class: standing work first, then come down to the
 * mat. Within each half, poses keep the authored YOGA_MOVES order (which is
 * already sequenced like a teacher would call it).
 */
function pickFlow() {
  const sample = (arr, n) => {
    const pool = [...arr];
    const picks = [];
    while (picks.length < n && pool.length) {
      picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return picks.sort((a, b) => YOGA_MOVES.indexOf(a) - YOGA_MOVES.indexOf(b));
  };
  const standing = YOGA_MOVES.filter((m) => !GROUND_POSES.has(m.id));
  const ground = YOGA_MOVES.filter((m) => GROUND_POSES.has(m.id));
  return [...sample(standing, 3), ...sample(ground, YOGA_POSES_PER_FLOW - 3)];
}

export class StudioSessions {
  /**
   * @param opts { clock: () => seconds, toast(msg), chime(kind), onCalm(id, total) }
   */
  constructor(opts) {
    this.o = opts;
    this.calm = [0, 0];
    this.yoga = [null, null]; // per mat
    this.lying = -1; // player id on the massage table (may be waiting for a giver)
    this.massage = null; // { giver, idx, beatAt, dur }
    this.closed = false;
  }

  reset() {
    this.calm = [0, 0];
    this.yoga = [null, null];
    this.lying = -1;
    this.massage = null;
    this.closed = false;
  }

  /** 'yoga' | 'lie' | 'give' | null */
  busy(id) {
    if (this.yoga.some((s) => s && s.who === id)) return 'yoga';
    if (this.lying === id) return 'lie';
    if (this.massage && this.massage.giver === id) return 'give';
    return null;
  }

  yogaFor(id) {
    return this.yoga.find((s) => s && s.who === id) || null;
  }

  /** What COULD this player start from here? Used for prompts + interact. */
  available(id, pos, guestPresent) {
    if (this.closed || this.busy(id)) return null;
    return availableAt(
      { yogaOccupied: this.yoga.map(Boolean), lying: this.lying, massageActive: !!this.massage },
      id,
      pos,
      guestPresent
    );
  }

  /** Player pressed interact while free. Returns true if something started. */
  tryStart(id, pos, guestPresent) {
    const a = this.available(id, pos, guestPresent);
    if (!a) return false;
    const now = this.o.clock();
    if (a.kind === 'yoga') {
      this.yoga[a.mat] = {
        mat: a.mat,
        who: id,
        seq: pickFlow(),
        idx: 0,
        performed: false, // becomes true after the first hit (pose shown)
        dur: YOGA_DUR_START,
        beatAt: now + YOGA_DUR_START,
        phase: 'wind',
        holdUntil: 0,
      };
      this.o.toast(`Class in session — flow of ${YOGA_POSES_PER_FLOW}`);
      return true;
    }
    if (a.kind === 'lie') {
      this.lying = id;
      this.o.toast('On the table — waiting for caring hands');
      return true;
    }
    if (a.kind === 'give') {
      this.massage = {
        giver: id,
        idx: 0,
        dur: MASSAGE_DUR,
        beatAt: now + MASSAGE_DUR,
      };
      this.o.toast('Massage begins — slow hands, on the chime');
      return true;
    }
    if (a.kind === 'tableSolo') {
      this.o.toast('The table needs a guest — send your invite link');
      return false;
    }
    return false;
  }

  /** Player pressed confirm while inside a session. */
  beat(id) {
    const now = this.o.clock();

    const ys = this.yogaFor(id);
    if (ys && ys.phase === 'wind') {
      const off = now - ys.beatAt;
      if (off >= -BEAT_WINDOW && off <= MISS_GRACE) {
        ys.performed = true;
        ys.phase = 'hold';
        ys.holdUntil = now + HOLD_TIME;
        this.o.chime(Math.abs(off) < BEAT_WINDOW * 0.4 ? 'perfect' : 'good');
      } else if (off < -BEAT_WINDOW) {
        ys.beatAt = now + ys.dur; // breathe out, wind again
        this.o.chime('early');
      }
      return;
    }

    if (this.massage && this.massage.giver === id) {
      const ms = this.massage;
      const off = now - ms.beatAt;
      if (off >= -BEAT_WINDOW && off <= MISS_GRACE) {
        ms.idx++;
        this.o.chime('good');
        if (ms.idx >= MASSAGE_BEATS) {
          const receiver = this.lying;
          this.massage = null;
          this.lying = -1;
          this.award(id);
          if (receiver >= 0) this.award(receiver);
          this.o.toast('Massage complete — both of you are glowing');
        } else {
          ms.beatAt = now + ms.dur;
        }
      } else if (off < -BEAT_WINDOW) {
        ms.beatAt = now + ms.dur;
        this.o.chime('early');
      }
    }
  }

  /** Player walked away / cancelled. */
  leave(id, reason = '') {
    let left = false;
    for (let m = 0; m < 2; m++) {
      if (this.yoga[m]?.who === id) {
        this.yoga[m] = null;
        left = true;
      }
    }
    if (this.massage?.giver === id) {
      this.massage = null;
      left = true;
      this.o.toast('The massage paused — the giver stepped away');
    }
    if (this.lying === id) {
      this.lying = -1;
      if (this.massage) this.massage = null;
      left = true;
    }
    if (left && reason === 'cat') this.o.toast('The cat claimed the mat — flow broken');
    if (left && reason === 'prop') this.o.toast('Bonked mid-flow — very unprofessional');
    return left;
  }

  award(id) {
    this.calm[id] = Math.min(CALM_TARGET, this.calm[id] + 1);
    this.o.onCalm(id, this.calm[id]);
  }

  update() {
    if (this.closed) return;
    const now = this.o.clock();

    for (let m = 0; m < 2; m++) {
      const ys = this.yoga[m];
      if (!ys) continue;
      if (ys.phase === 'hold') {
        if (now >= ys.holdUntil) {
          ys.idx++;
          if (ys.idx >= ys.seq.length) {
            const who = ys.who;
            this.yoga[m] = null;
            this.award(who);
            this.o.toast('Flow complete — deep breath out');
          } else {
            ys.dur = Math.max(YOGA_DUR_MIN, YOGA_DUR_START - ys.idx * YOGA_DUR_STEP);
            ys.beatAt = now + ys.dur;
            ys.phase = 'wind';
          }
        }
      } else if (now > ys.beatAt + MISS_GRACE) {
        ys.beatAt = now + ys.dur; // gentle retry, no punishment
        this.o.chime('miss');
      }
    }

    if (this.massage && now > this.massage.beatAt + MISS_GRACE) {
      this.massage.beatAt = now + this.massage.dur;
      this.o.chime('miss');
    }
  }

  snapshot() {
    return {
      calm: this.calm,
      closed: this.closed,
      lying: this.lying,
      yoga: this.yoga.map((s) =>
        s
          ? {
              mat: s.mat,
              who: s.who,
              poseId: s.seq[s.idx].id,
              poseLabel: s.seq[s.idx].label,
              performed: s.performed,
              idx: s.idx,
              total: s.seq.length,
              beatAt: s.beatAt,
              dur: s.dur,
              phase: s.phase,
            }
          : null
      ),
      massage: this.massage
        ? {
            giver: this.massage.giver,
            receiver: this.lying,
            idx: this.massage.idx,
            total: MASSAGE_BEATS,
            beatAt: this.massage.beatAt,
            dur: this.massage.dur,
          }
        : null,
    };
  }
}
