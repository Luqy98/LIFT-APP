// Things that must keep running whichever screen you're on: the rest timer (and its bell)
// and the "Workout in progress" bar shown above the tabs.
import { h, toast } from './ui.js';
import * as S from './store.js';
import { fmtDuration } from './calc.js';
import { scheduleBell, buzz, hasNativeBell, scheduleNativeBell, cancelNativeBell } from './sound.js';

let rest = null;       // { end:ms, bell:{cancel}|null, rung:boolean }
let onChange = () => {};
let resumeFn = () => {};

export const setOnChange = (fn) => { onChange = fn; };
export const setResume = (fn) => { resumeFn = fn; };
export const getRest = () => rest;


// ---- Survive the app being closed: the rest timer is saved as a timestamp and picked up on reopening ----
const LIVE_KEY = 'lift-live';
function saveLive() {
  try { localStorage.setItem(LIVE_KEY, JSON.stringify({ restEnd: rest ? rest.end : null })); } catch { /* ignore */ }
  syncNotify();
}
/** Call once after the vault opens. */
export function restoreLive() {
  try {
    const x = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null');
    if (x && S.activeSession() && x.restEnd && x.restEnd > Date.now()) { rest = { end: x.restEnd, bell: null, rung: false }; plan(); }
  } catch { /* ignore */ }
  saveLive();
}

// ---- Android app: the rest timer counting down in the notification bar (ticks on its own, even with the app closed) ----
const notifier = () => (window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.LiftNotify : null);
let lastNote = '';
function syncNotify() {
  const N = notifier();
  if (!N || !S.isUnlocked()) return;
  const act = S.activeSession();
  if (!rest || !act || rest.end <= Date.now()) {
    if (lastNote !== 'off') { lastNote = 'off'; N.hide().catch(() => {}); }
    return;
  }
  const msg = { title: 'Rest timer', text: `${S.workoutName(act) || 'Workout'} · tap to open`, endsAt: rest.end, leftMs: Math.max(0, rest.end - Date.now()) };
  const key = JSON.stringify([msg.text, msg.endsAt]);
  if (key === lastNote) return;
  lastNote = key;
  N.show(msg).catch(() => {});
}
let asked = false;
function askNotify() {
  const N = notifier();
  if (!N || asked) return;
  asked = true;
  N.requestPerm().then((r) => {
    lastNote = '';
    syncNotify();
    if (r && r.granted === false) toast('Notifications are off for LIFT, so the rest timer can’t show in the notification bar. Turn them on in Android Settings → Apps → LIFT → Notifications.', { ms: 7000 });
  }).catch(() => {});
}

function plan() {
  rest.bell?.cancel();
  rest.bell = null;
  const mine = rest, end = rest.end;
  const token = mine.token = (mine.token || 0) + 1;
  mine.native = false;
  if (S.data.settings.restBell === false) { cancelNativeBell(); return; }
  if (hasNativeBell()) {
    // Android app: the phone rings the bell itself at the exact end time. If it refuses, fall back to the in-app bell.
    mine.native = true;
    scheduleNativeBell(end).then((ok) => {
      if (ok || rest !== mine || mine.token !== token) return;
      mine.native = false;
      mine.bell = scheduleBell(end - Date.now());
    });
    return;
  }
  rest.bell = scheduleBell(end - Date.now());
}

/** Ticking a set starts (or restarts) the rest timer, replacing any running one. Manual starts from the
 *  rest timer card use the same length, falling back to 90 s if automatic rest is switched off. */
export function startRest({ manual = false, sec: over } = {}) {
  clearRest();
  let sec = !manual && Number.isFinite(over) ? over : S.data.settings.restSec;
  if (!(sec > 0)) { if (!manual) return; sec = 90; }
  rest = { end: Date.now() + sec * 1000, bell: null, rung: false };
  plan();
  saveLive();
  askNotify();
}
export function adjustRest(ms) {
  if (!rest) return;
  rest.end += ms;
  rest.rung = false;
  plan();
  saveLive();
}
export function clearRest() {
  rest?.bell?.cancel();
  if (rest?.native) cancelNativeBell();
  rest = null;
  saveLive();
}

const left = () => Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));

setInterval(() => {
  try {
    if (!S.isUnlocked()) return; // locked: keep timers as they are, nothing to draw
    if (rest) {
      if (!S.activeSession()) { clearRest(); onChange(); return; }
      if (Date.now() >= rest.end) {
        // Ring now if the pre-scheduled bell hasn't started (no audio support, or the audio clock fell behind).
        if (S.data.settings.restBell !== false && !rest.native && !(rest.bell && rest.bell.started())) { rest.bell?.cancel(); scheduleBell(0); }
        const wasNative = rest.native;
        rest = null;
        saveLive();
        if (S.data.settings.restBell !== false && !wasNative) buzz();
        onChange(true);
        return;
      }
      // Keep the bell pinned to the timer: if the audio clock has wandered from the wall clock, place it again.
      const dr = rest.bell?.driftMs?.();
      if (dr != null && Math.abs(dr) > 120) plan();
      for (const el of document.querySelectorAll('[data-rest-time]')) el.textContent = fmtDuration(left() * 1000);
    }
  } catch { /* ignore */ }
}, 500);

// Coming back to the app (or the audio waking up) re-pins the bell to the timer.
document.addEventListener('visibilitychange', () => { if (!document.hidden && rest && rest.end > Date.now()) plan(); });

/** The bar above the tabs. Pass the session id of the screen being shown so it hides on the workout's own screen. */
export function liveBar(currentSessionId) {
  const act = S.activeSession();
  if (!act || act.id === currentSessionId) return null;
  return h('button', { class: 'livebar', 'aria-label': 'Return to workout in progress', onclick: () => resumeFn(act.id) },
    h('span', { class: 'banner-dot' }),
    h('span', { class: 'livebar-main' },
      h('span', { class: 'livebar-title', text: 'Workout in progress' }),
      h('span', { class: 'livebar-sub', text: `${S.workoutName(act)} · ${S.weekName(act)}` })),
    rest ? h('span', { class: 'livebar-rest' }, h('span', { text: 'Rest ' }), h('span', { 'data-rest-time': '', text: fmtDuration(left() * 1000) })) : null,
    h('span', { class: 'banner-go', text: 'Resume' }));
}
