// Boxing-bell sound, synthesised with WebAudio (no audio files, works offline).
// The bell is scheduled on the audio clock ahead of time, so it still rings if the page's timers are throttled.
let ctx = null;

function context() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { ctx = null; }
  return ctx;
}

/** Call from any tap so the browser allows sound later. */
export function unlockAudio() {
  const c = context();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlockAudio, { passive: true });

// Inharmonic partials give the metallic "ding" of a ring bell.
const PARTIALS = [[1, 1], [2.01, 0.55], [2.76, 0.45], [5.4, 0.22], [8.93, 0.12]];

function strike(c, out, when, base, boost = 1) {
  const nodes = [];
  for (const [mult, amp] of PARTIALS) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = base * mult;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(amp * boost, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.3 / Math.sqrt(mult));
    o.connect(g); g.connect(out);
    o.start(when); o.stop(when + 1.5);
    nodes.push(o);
  }
  return nodes;
}

const STRIKES = [0, 0.45, 0.9];   // three separate hits, spaced so each one is heard on its own

/**
 * Ring the round-start bell `delayMs` from now (0 = now). Returns { cancel(), driftMs(), started() } or null if audio isn't available.
 * The bell is pinned to the wall clock: it is placed on the audio clock only once the audio is really running, and
 * driftMs() says how far the audio clock has wandered from the wall clock so the caller can re-pin it.
 * While waiting, a barely audible tone keeps the phone's speaker awake so the first hit isn't swallowed.
 */
export function scheduleBell(delayMs = 0) {
  const c = context();
  if (!c) return null;
  const target = Date.now() + Math.max(0, delayMs);
  let cancelled = false, t0 = null, master = null, keep = null, all = [];
  const stopAll = () => {
    for (const o of all) { try { o.stop(); } catch { /* already stopped */ } }
    all = [];
    try { keep?.stop(); } catch { /* ignore */ }
    try { master?.disconnect(); } catch { /* ignore */ }
  };
  const arm = () => {
    if (cancelled || master) return;
    const wait = Math.max(0, target - Date.now()) / 1000;
    master = c.createGain();
    master.gain.value = 0.34;
    master.connect(c.destination);
    t0 = c.currentTime + wait;
    if (wait > 0.4) {   // keep-alive: a very quiet low tone, faded in and out, from now until just before the bell
      keep = c.createOscillator();
      const g = c.createGain();
      keep.type = 'sine'; keep.frequency.value = 55;
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.002, c.currentTime + 0.3);
      g.gain.setValueAtTime(0.002, t0 - 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 - 0.02);
      keep.connect(g); g.connect(c.destination);
      keep.start(c.currentTime); keep.stop(t0);
    }
    STRIKES.forEach((dt, i) => all.push(...strike(c, master, t0 + dt, 880, i === 0 ? 1.15 : 1)));
  };
  if (c.state === 'running') arm();
  else c.resume().then(arm, arm);   // pin to the audio clock only once it is really ticking
  return {
    cancel() { cancelled = true; stopAll(); },
    /** Audio clock minus wall clock, in ms, for the time left until the bell (0 = perfectly in step). null until armed. */
    driftMs() { return t0 == null || c.state !== 'running' ? null : (t0 - c.currentTime) * 1000 - (target - Date.now()); },
    started() { return t0 != null && c.state === 'running' && c.currentTime >= t0 - 0.25; },
  };
}

/** Vibrate in the same rhythm as the bell: three pulses. Uses the app's native haptics when available. */
export function buzz() {
  try {
    const H = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Haptics;
    if (H?.vibrate) {
      H.vibrate({ duration: 300 });
      setTimeout(() => H.vibrate({ duration: 300 }), 450);
      setTimeout(() => H.vibrate({ duration: 300 }), 900);
      return;
    }
    navigator.vibrate?.([300, 150, 300, 150, 300]);
  } catch { /* vibration is optional */ }
}

// ---- Android app: the bell is rung by the phone itself at the exact end time, so it works with the screen off,
// ---- another app in front, or Spotify playing (the music ducks for a moment). Everywhere else the WebAudio bell above is used.
const nativeBell = () => {
  try {
    const N = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.LiftNotify : null;
    return N && typeof N.scheduleBell === 'function' ? N : null;
  } catch { return null; }
};
export const hasNativeBell = () => !!nativeBell();
/** Resolves true if the phone accepted the bell (an older app without it, or a refusal, resolves false). */
export function scheduleNativeBell(endMs) {
  const N = nativeBell();
  if (!N) return Promise.resolve(false);
  return N.scheduleBell({ endsAt: Math.round(endMs) }).then(() => true, () => false);
}
export function cancelNativeBell() {
  const N = nativeBell();
  if (N) N.cancelBell().catch(() => {});
}
