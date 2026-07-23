/**
 * Tiny WebAudio kit: door bell, beat chimes, and a whisper-quiet ambient pad
 * so the studio hums instead of sitting in silence. No assets, all synthesis.
 */

let ctx = null;
let padNodes = null;

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function blip(freq, dur, type = 'sine', gain = 0.08, glideTo = 0) {
  const a = ac();
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, a.currentTime + dur * 0.8);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  osc.connect(g).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + dur + 0.05);
}

export const sfx = {
  /** Call from any user gesture to unlock audio. */
  unlock() {
    try {
      ac();
    } catch {
      /* no audio available — stay silent */
    }
  },

  doorBell() {
    blip(660, 0.5, 'triangle', 0.09);
    setTimeout(() => blip(880, 0.7, 'triangle', 0.07), 140);
  },

  chime(kind) {
    if (kind === 'perfect') {
      blip(880, 0.35, 'sine', 0.09, 1320);
    } else if (kind === 'good') {
      blip(740, 0.3, 'sine', 0.07, 990);
    } else if (kind === 'early') {
      blip(300, 0.22, 'sine', 0.05);
    } else {
      blip(210, 0.3, 'sine', 0.04); // gentle miss
    }
  },

  complete() {
    blip(660, 0.4, 'sine', 0.08);
    setTimeout(() => blip(830, 0.4, 'sine', 0.08), 160);
    setTimeout(() => blip(990, 0.7, 'sine', 0.08), 330);
  },

  meow() {
    blip(620, 0.28, 'sawtooth', 0.03, 430);
  },

  padStart() {
    if (padNodes) return;
    try {
      const a = ac();
      const g = a.createGain();
      g.gain.value = 0.014;
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const o1 = a.createOscillator();
      const o2 = a.createOscillator();
      o1.type = 'sine';
      o2.type = 'sine';
      o1.frequency.value = 110;
      o2.frequency.value = 110.7;
      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g).connect(a.destination);
      o1.start();
      o2.start();
      padNodes = { o1, o2, g };
    } catch {
      /* silence is also calm */
    }
  },
};
