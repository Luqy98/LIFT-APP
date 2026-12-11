// Data model, encrypted persistence and queries.
//
// data      = { settings, exercises[], routines[ { weeks[ { workouts[ { items[ { sets[] } ] } ] } ] } ], activeSessionId }
// sessions  = one record per logged workout (kept separate so saving a set only re-encrypts that one workout)
//
// A workout has a stable `slotId`. Copying a week keeps the slotIds, so "Workout A" in week 1 and
// "Workout A" in week 2 share a slot. History and "previous values" are looked up by slot, which is how a
// bench press on a rep day never mixes with a bench press on a heavy-single day.

import * as C from './crypto.js';
import { ICONS } from './icons.js';
import { catalogNames, CATALOG_ADD, CATALOG_DROP, CATALOG_RENAMES, isCatalogRename } from './catalog.js';
import { setIconAlias, setPlainIcon, SHARED_ICONS } from './icon-match.js';
import { DAY_RE, BODY_PARTS } from './log-calc.js';
import { setStats, e1rm, weekStart, WORKOUT_COLORS, DELOAD_PCT, SET_TYPES } from './calc.js';

export const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

const STARTER = [
  'Back Squat', 'Front Squat', 'Bench Press', 'Incline Bench Press', 'Incline DB Press', 'Overhead Press',
  'Deadlift', 'Romanian Deadlift', 'Barbell Row', 'Pull-up', 'Lat Pulldown', 'Seated Cable Row',
  'Dumbbell Curl', 'Hammer Curl', 'Triceps Pushdown', 'Skull Crusher', 'Dip', 'Lateral Raise', 'Face Pull',
  'Chest Fly', 'Leg Press', 'Leg Curl', 'Leg Extension', 'Hip Thrust', 'Calf Raise',
];

// Exercises added to existing libraries by later versions (each is added once, only if you don't already have one by that name).
const LIBRARY_ADDITIONS = [
  'Dumbbell Press', 'Chest Press Machine', 'Pec Deck', 'Chest Fly High to Low', 'Chest Fly Low to High', 'JM Press', 'JM Press Machine',
  'Cable Curl (Single Arm)', 'Incline Bench Press (Smith Machine)', 'Triceps Extension Cable (Single-Arm)', 'Triceps Pushdown Single-Arm (Cable)', 'Sulek Curl',
];

const DEFAULT_SETTINGS = { name: '', weeklyGoal: 4, theme: 'dark', formula: 'blend', maxReps: 10, restSec: 120, autoLockMin: 5, lastBackup: null };

// Lock-out after repeated wrong passcodes: [failures, seconds]
const THROTTLE = [[5, 30], [6, 60], [7, 300], [8, 900], [9, 3600]];

export let data = null;
let sessionMap = new Map();
let db = null, key = null, vault = null;
const dirty = new Set();
let saveTimer = null;
let chain = Promise.resolve();
let errorHandler = () => {};
export const onSaveError = (fn) => { errorHandler = fn; };

// ---- Lifecycle -------------------------------------------------------------
export async function init(database) {
  db = database;
  vault = (await db.get('vault', 'lock')) || null;
}
export const isSetup = () => !!vault;
export const isUnlocked = () => !!key && !!data;
export const vaultInfo = () => (vault ? { numeric: !!vault.numeric, lockedUntil: vault.lockedUntil || 0, bio: !!vault.bio, open: !!vault.open } : null);

// "No lock" mode: the app opens straight away. The data key is wrapped with a fixed built-in secret instead of a PIN,
// so this is convenience, not protection. Turning the lock back on re-wraps the key with a new PIN.
const NO_LOCK = 'lift-no-lock-v1';
export async function setupWithoutLock() {
  await setup(NO_LOCK);
  vault = { ...vault, open: true, numeric: false };
  await db.batch('vault', [['lock', vault]]);
}
export const openWithoutLock = () => unlock(NO_LOCK);
export async function turnLockOff(current) {
  const wrapped = await C.changeSecret(vault.wrapped, current, NO_LOCK);
  if (!wrapped) return false;
  const { bio, ...rest } = vault;
  vault = { ...rest, wrapped, numeric: false, open: true, fails: 0, lockedUntil: 0 };
  await db.batch('vault', [['lock', vault]]);
  return true;
}
export async function turnLockOn(newSecret) {
  const wrapped = await C.changeSecret(vault.wrapped, NO_LOCK, newSecret);
  if (!wrapped) return false;
  vault = { ...vault, wrapped, numeric: /^\d+$/.test(newSecret), open: false, fails: 0, lockedUntil: 0 };
  await db.batch('vault', [['lock', vault]]);
  return true;
}

const newLog = () => ({ weight: [], baseW: null, waist: [], baseWaist: null, targetKg: 70, unit: 'cm', units: {}, body: [], hidden: {}, order: [], targets: {}, rules: { kgPerCm: 2, maxCm: 4 }, notes: {} });

function newData() {
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS },
    exercises: STARTER.map((name) => ({ id: uid(), name: CATALOG_RENAMES[name] || name, archived: false })),
    routines: [],
    achievements: [],
    targets: [],
    bulletin: [],
    log: newLog(),
    activeSessionId: null,
  };
}

export async function setup(secret) {
  const created = await C.createVault(secret);
  vault = { wrapped: created.wrapped, numeric: /^\d+$/.test(secret), fails: 0, lockedUntil: 0 };
  await db.batch('vault', [['lock', vault]]);
  key = created.key;
  data = newData();
  migrate();
  sessionMap = new Map();
  dirty.add('meta');
  await flush();
}

/** -> { ok:true } | { ok:false, wait:seconds } */
export async function unlock(secret) {
  const wait = (vault.lockedUntil || 0) - Date.now();
  if (wait > 0) return { ok: false, wait: Math.ceil(wait / 1000) };
  const k = await C.unlockVault(vault.wrapped, secret);
  if (!k) {
    vault.fails = (vault.fails || 0) + 1;
    const rule = THROTTLE.filter(([n]) => vault.fails >= n).pop();
    vault.lockedUntil = rule ? Date.now() + rule[1] * 1000 : 0;
    await db.batch('vault', [['lock', vault]]);
    return { ok: false, wait: rule ? rule[1] : 0 };
  }
  key = k;
  vault.fails = 0;
  vault.lockedUntil = 0;
  await db.batch('vault', [['lock', vault]]);
  try { await loadOnce(); } catch (e) { key = null; throw e; }
  return { ok: true };
}

// A PIN unlock and a fingerprint unlock can finish at nearly the same moment. Load the data once, so the second
// one can't replace the data (and anything already changed) with a fresh copy from storage.
let loading = null;
async function loadOnce() {
  if (data) return;
  if (!loading) loading = load().finally(() => { loading = null; });
  await loading;
}

async function load() {
  const entries = await db.all('records');
  let meta = null;
  const map = new Map();
  await Promise.all(entries.map(async ([k, rec]) => {
    if (k === 'meta') meta = await C.open(key, rec, 'meta');
    else if (typeof k === 'string' && k.startsWith('session:')) {
      const s = await C.open(key, rec, k);
      map.set(s.id, s);
    }
  }));
  data = meta || newData();
  data.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  sessionMap = map;
  if (data.activeSessionId && !sessionMap.has(data.activeSessionId)) data.activeSessionId = null;
  migrate();
}

/** Makes sure the body log exists and drops anything that could not be drawn (bad dates or numbers from an odd import). */
function cleanLog() {
  const before = JSON.stringify(data.log || null);
  const L = (data.log && typeof data.log === 'object') ? data.log : newLog();
  const arr = (x) => (Array.isArray(x) ? x : []);
  const day = (e) => e && typeof e.id === 'string' && DAY_RE.test(e.date || '');
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const reads = (r, lo, hi) => (Array.isArray(r) ? r.filter((v) => num(v, lo, hi)).slice(0, 3) : []);
  L.weight = arr(L.weight).filter((e) => day(e) && num(e.kg, 20, 400));
  L.waist = arr(L.waist).map((e) => (day(e) ? { ...e, a: reads(e.a, 30, 250), b: reads(e.b, 30, 250) } : null)).filter((e) => e && e.a.length && e.b.length);
  L.body = arr(L.body).map((e) => (day(e) && BODY_PARTS.some((p) => p.key === e.part) ? { ...e, a: reads(e.a, 5, 250), ...(e.b ? { b: reads(e.b, 5, 250) } : {}) } : null)).filter((e) => e && e.a.length);
  if (!(L.baseW && num(L.baseW.kg, 20, 400))) L.baseW = null;
  if (!(L.baseWaist && num(L.baseWaist.a, 30, 250) && num(L.baseWaist.b, 30, 250))) L.baseWaist = null;
  if (!num(L.targetKg, 20, 400)) L.targetKg = 70;
  L.rules = { kgPerCm: num(L.rules?.kgPerCm, 0.1, 50) ? L.rules.kgPerCm : 2, maxCm: num(L.rules?.maxCm, 0.5, 50) ? L.rules.maxCm : 4 };
  L.targets = Object.fromEntries(Object.entries(L.targets && typeof L.targets === 'object' ? L.targets : {}).filter(([k, v]) => BODY_PARTS.some((p) => p.key === k) && num(v, 5, 250)));
  if (L.unit !== 'in') L.unit = 'cm';
  if (!L.units || typeof L.units !== 'object') L.units = {};
  for (const k of Object.keys(L.units)) if (L.units[k] !== 'cm' && L.units[k] !== 'in') delete L.units[k];
  if (!L.hidden || typeof L.hidden !== 'object') L.hidden = {};
  if (!L.notes || typeof L.notes !== 'object') L.notes = {};
  L.order = Array.isArray(L.order) ? L.order.filter((k, i, a) => BODY_PARTS.some((p) => p.key === k) && a.indexOf(k) === i) : [];
  data.log = L;
  return JSON.stringify(L) !== before;
}

/** Brings data saved by older versions up to date (workout colours, per-log notes). */
function migrate() {
  let planChanged = false;
  if (!Array.isArray(data.achievements)) {
    data.achievements = [];
    for (const t of data.targets || []) if (t.reachedAt) data.achievements.push({ id: uid(), targetId: t.id, exerciseId: t.exerciseId, name: exerciseName(t.exerciseId), kg: t.kg, reachedKg: t.reachedKg, date: t.reachedAt });
    planChanged = true;
  }
  if (!Array.isArray(data.folders)) { data.folders = []; planChanged = true; }
  if (!Array.isArray(data.targets)) { data.targets = []; planChanged = true; }
  if (!Array.isArray(data.bulletin)) { data.bulletin = []; planChanged = true; }
  if (cleanLog()) planChanged = true;
  const have = new Set(data.exercises.map((e) => norm(e.name).toLowerCase()));
  data.libAdded = data.libAdded || [];
  for (const name of LIBRARY_ADDITIONS) {
    if (data.libAdded.includes(name)) continue;
    data.libAdded.push(name);
    if (!have.has(name.toLowerCase())) data.exercises.push({ id: uid(), name, archived: false });
    planChanged = true;
  }
  // The whole exercise catalog (every exercise that has a mascot drawing) goes into the library once; deleting one later keeps it deleted.
  if (!data.catalogAdded) {
    data.catalogAdded = true;
    const seen = new Set(have);
    for (const name of data.libAdded) seen.add(name.toLowerCase());
    for (const name of catalogNames()) {
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      data.exercises.push({ id: uid(), name, archived: false });
    }
    planChanged = true;
  }
  // Exercises added to the default library later: add each to existing libraries once (a fresh library already has them).
  data.catalogExtra = data.catalogExtra || [];
  for (const name of CATALOG_ADD) {
    if (data.catalogExtra.includes(name)) continue;
    data.catalogExtra.push(name);
    if (!data.exercises.some((x) => x.name.toLowerCase() === name.toLowerCase())) data.exercises.push({ id: uid(), name, archived: false });
    planChanged = true;
  }
  // If you had already made an exercise with a name that later became a default one, it gets the default picture (once per name).
  data.catalogUnplained = data.catalogUnplained || [];
  for (const name of CATALOG_ADD) {
    if (data.catalogUnplained.includes(name)) continue;
    data.catalogUnplained.push(name);
    const mine = data.exercises.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (mine && mine.plain) { delete mine.plain; setPlainIcon(mine.name, false); }
    planChanged = true;
  }
  // Catalog exercises later dropped from the default: take them out of libraries that got them, unless you've used them.
  data.catalogDropped = data.catalogDropped || [];
  if (data.catalogDropped.length < CATALOG_DROP.length) {
    const done = new Set(data.catalogDropped);
    for (const name of CATALOG_DROP) {
      if (done.has(name)) continue;
      data.catalogDropped.push(name);
      const e = data.exercises.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!e || e.muscles || (e.from && !isCatalogRename(e.from, e.name))) continue;   // keep ones you customised or renamed yourself
      const u = exerciseUsage(e.id);
      if (u.plan || u.logs || (data.targets || []).some((t) => t.exerciseId === e.id)) continue;
      data.exercises = data.exercises.filter((x) => x !== e);
    }
    planChanged = true;
  }
  // Catalog exercises renamed in the default: rename them in existing libraries too (once each).
  data.catalogRenamed = data.catalogRenamed || [];
  for (const [from, to] of Object.entries(CATALOG_RENAMES)) {
    if (data.catalogRenamed.includes(from)) continue;
    data.catalogRenamed.push(from);
    const e = data.exercises.find((x) => x.name.toLowerCase() === from.toLowerCase());
    if (e && !findExerciseByName(to, e.id)) { e.name = to; e.from = e.from || from; }
    planChanged = true;
  }
  // Variations that borrow a library drawing (e.g. Paused Deadlift uses the deadlift picture): give them it, once.
  for (const e of data.exercises) {
    const to = SHARED_ICONS[e.name.toLowerCase()];
    if (to && !e.from) { e.from = to; delete e.plain; setPlainIcon(e.name, false); planChanged = true; }
  }
  for (const e of data.exercises) { if (e.from) setIconAlias(e.name, e.from); if (e.plain) setPlainIcon(e.name); }
  for (const r of data.routines) {
    const bySlot = new Map();
    for (const wk of r.weeks) for (const w of wk.workouts) if (w.color != null && !bySlot.has(w.slotId)) bySlot.set(w.slotId, w.color);
    for (const wk of r.weeks) {
      for (const w of wk.workouts) {
        if (w.color != null) continue;
        let c = bySlot.get(w.slotId);
        if (c == null) { c = freeColor(wk); bySlot.set(w.slotId, c); }
        w.color = c;
        planChanged = true;
      }
    }
  }
  // Notes live on exercises. Move any workout-level or log-level notes from earlier versions onto the first exercise.
  const moveNotes = (from, items) => {
    const text = { ...(from.notes || {}) };
    if (from.note) { text.general = text.general || from.note; }
    delete from.note;
    if (!Object.keys(text).length) { delete from.notes; return false; }
    const first = items[0];
    if (!first) return false;   // nothing to attach to yet; keep it where it is
    first.notes = { ...text, ...(first.notes || {}) };
    delete from.notes;
    return true;
  };
  for (const r of data.routines) for (const wk of r.weeks) for (const w of wk.workouts) if (w.notes && moveNotes(w, w.items)) planChanged = true;
  if (planChanged) touch();
  for (const s of sessionMap.values()) {
    let changed = false;
    if ((s.notes || s.note) && moveNotes(s, s.entries)) changed = true;
    if (s.color == null) { s.color = colorForSlot(s.slotId) ?? 0; changed = true; }
    if (changed) touchSession(s);
  }
}

export async function lock() {
  try { await flush(); } catch { /* ignore */ }
  key = null; data = null; sessionMap = new Map(); dirty.clear();
}

export async function verifyPasscode(secret) {
  return !!(await C.unlockVault(vault.wrapped, secret));
}

export async function changePasscode(oldSecret, newSecret) {
  const wrapped = await C.changeSecret(vault.wrapped, oldSecret, newSecret);
  if (!wrapped) return false;
  vault = { ...vault, wrapped, numeric: /^\d+$/.test(newSecret), fails: 0, lockedUntil: 0 };
  await db.batch('vault', [['lock', vault]]);
  return true;
}

/** Sets a new PIN/passcode using the fingerprint instead of the old one (for a forgotten PIN). */
export async function resetPasscodeWithBio(newSecret, bytes) {
  if (!vault.bio) return false;
  const wrapped = await C.rewrapFromBio(vault.bio, bytes, newSecret);
  if (!wrapped) return false;
  vault = { ...vault, wrapped, numeric: /^\d+$/.test(newSecret), fails: 0, lockedUntil: 0 };
  await db.batch('vault', [['lock', vault]]);
  return true;
}

// ---- Fingerprint slot ---------------------------------------------------------
/** Stores a second copy of the data key protected by fingerprint-derived bytes. False if the PIN is wrong. */
export async function enableBio(secret, { credId, salt, bytes }) {
  const slot = await C.addBioSlot(vault.wrapped, secret, bytes);
  if (!slot) return false;
  vault = { ...vault, bio: { credId, salt, ...slot } };
  await db.batch('vault', [['lock', vault]]);
  return true;
}
export async function disableBio() {
  const { bio, ...rest } = vault;
  vault = rest;
  await db.batch('vault', [['lock', vault]]);
}
export const bioParams = () => (vault && vault.bio ? { credId: vault.bio.credId, salt: vault.bio.salt } : null);
/** Unlock using bytes returned by the fingerprint. -> { ok } */
export async function unlockBio(bytes) {
  if (!vault.bio) return { ok: false };
  const k = await C.unlockWithBytes(vault.bio, bytes);
  if (!k) return { ok: false };
  key = k;
  try { await loadOnce(); } catch (e) { key = null; throw e; }
  return { ok: true };
}

export async function wipeAll() {
  await db.clearAll();
  key = null; data = null; vault = null; sessionMap = new Map(); dirty.clear();
}

// ---- Saving ----------------------------------------------------------------
export function touch(id = 'meta') {
  dirty.add(id);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { flush(); }, 350);
}
export const touchSession = (s) => touch('session:' + (typeof s === 'string' ? s : s.id));

export function flush() {
  clearTimeout(saveTimer);
  chain = chain.then(doSave).catch((err) => { console.error(err); errorHandler(err); });
  return chain;
}

async function doSave() {
  if (!key || !db || !dirty.size) return;
  const ids = [...dirty];
  dirty.clear();
  const put = [], del = [];
  for (const id of ids) {
    if (id === 'meta') { if (data) put.push([id, await C.seal(key, data, id)]); }
    else {
      const s = sessionMap.get(id.slice(8));
      if (s) put.push([id, await C.seal(key, s, id)]);
      else del.push(id);
    }
  }
  if (put.length || del.length) await db.batch('records', put, del);
}

// ---- Exercise library ------------------------------------------------------
let catalogSet = null;
const CATALOG_NAMES = () => (catalogSet ||= new Set(ICONS.map((i) => i[0].toLowerCase())));
export const exerciseById = (id) => data.exercises.find((e) => e.id === id);
export const exerciseName = (id, fallback = 'Deleted exercise') => exerciseById(id)?.name ?? fallback;
export const findExerciseByName = (name, exceptId) => {
  const n = norm(name).toLowerCase();
  return data.exercises.find((e) => e.id !== exceptId && e.name.toLowerCase() === n);
};
export function addExercise(name) {
  name = norm(name);
  if (!name) return null;
  const existing = findExerciseByName(name);
  if (existing) { existing.archived = false; touch(); return existing; }
  const e = { id: uid(), name, archived: false, plain: true };   // made by the user: always the plain dumbbell
  data.exercises.push(e);
  setPlainIcon(name);
  touch();
  return e;
}
/** -> 'ok' | 'empty' | 'duplicate' */
export function renameExercise(id, name) {
  name = norm(name);
  if (!name) return 'empty';
  if (findExerciseByName(name, id)) return 'duplicate';
  const e = exerciseById(id);
  // Remember the catalog name it started as: keeps its picture and feeds the Library Changes list.
  if (!e.from && CATALOG_NAMES().has(e.name.toLowerCase())) e.from = e.name;
  if (e.plain) { setPlainIcon(e.name, false); setPlainIcon(name); }
  e.name = name;
  if (e.from && e.from.toLowerCase() === name.toLowerCase()) delete e.from;
  else if (e.from) setIconAlias(name, e.from);
  touch();
  return 'ok';
}
export function exerciseUsage(id) {
  let plan = 0, logs = 0;
  for (const r of data.routines) for (const w of r.weeks) for (const wo of w.workouts) {
    plan += wo.items.filter((i) => i.exerciseId === id).length;
  }
  for (const s of sessionMap.values()) logs += s.entries.filter((e) => e.exerciseId === id).length;
  return { plan, logs };
}
/** Saves the muscles the user chose for an exercise (primary/secondary names); null goes back to the built-in guess. */
export function setExerciseMuscles(id, muscles) {
  const e = exerciseById(id);
  if (!e) return;
  if (muscles) e.muscles = { primary: [...muscles.primary], secondary: [...muscles.secondary] };
  else delete e.muscles;
  touch();
}
/** Deletes an unused exercise; archives one that has history so past logs stay intact. -> 'deleted' | 'archived' */
export function removeExercise(id) {
  const u = exerciseUsage(id);
  if (u.plan || u.logs) { exerciseById(id).archived = true; touch(); return 'archived'; }
  data.exercises = data.exercises.filter((e) => e.id !== id);
  touch();
  return 'deleted';
}
export function restoreExercise(id) { exerciseById(id).archived = false; touch(); }

// ---- Plan: routines, weeks, workouts, exercises, sets ----------------------
/** A rest length in whole seconds (0 = no timer) from imported data, or null. */
const restSecs = (v) => { const n = typeof v === 'number' ? v : NaN; return Number.isInteger(n) && n >= 0 && n <= 1800 ? n : null; };
export const mkSet = (o = {}) => ({ id: uid(), type: 'normal', reps: '', weight: null, ...o });
export const mkItem = (exerciseId) => ({ id: uid(), exerciseId, sets: [mkSet({ reps: '10' }), mkSet({ reps: '10' }), mkSet({ reps: '10' })] });
const mkWorkout = (name, color = 0, slotId = uid()) => ({ id: uid(), slotId, name, color, items: [] });
const mkWeek = (name) => ({ id: uid(), name, workouts: [] });

const cloneWorkout = (w, keepSlot) => ({
  id: uid(), slotId: keepSlot ? w.slotId : uid(), name: w.name, color: w.color ?? 0, ...(w.note ? { note: w.note } : {}), ...(w.equipment ? { equipment: w.equipment } : {}),
  items: w.items.map((it) => ({ id: uid(), exerciseId: it.exerciseId, ...(it.rest != null ? { rest: it.rest } : {}), ...(it.notes ? { notes: { ...it.notes } } : {}), sets: it.sets.map((s) => ({ ...s, id: uid() })) })),
});
const cloneWeek = (wk, name, keepSlots) => ({ id: uid(), name, ...(wk.note ? { note: wk.note } : {}), workouts: wk.workouts.map((w) => cloneWorkout(w, keepSlots)) });

export const routineById = (id) => data.routines.find((r) => r.id === id);
export const weekById = (routineId, weekId) => routineById(routineId)?.weeks.find((w) => w.id === weekId);

/** Find a workout anywhere. -> { routine, week, workout } | null */
export function locateWorkout(workoutId) {
  for (const routine of data.routines) for (const week of routine.weeks) for (const workout of week.workouts) {
    if (workout.id === workoutId) return { routine, week, workout };
  }
  return null;
}

export function moveInArray(arr, item, dir) {
  const i = arr.indexOf(item), j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return false;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  touch();
  return true;
}

/** Put the items of any list (weeks, workouts, exercises…) in the given order of ids, then save. */
export function reorderList(arr, ids, save = touch) {
  const by = new Map(arr.map((x) => [x.id, x]));
  const next = ids.map((id) => by.get(id)).filter(Boolean);
  if (next.length !== arr.length) return;
  arr.splice(0, arr.length, ...next);
  save();
}

/** Put a week's workouts in the given order (ids). */
export function reorderWorkouts(routineId, weekId, ids) {
  const wk = weekById(routineId, weekId);
  if (!wk) return;
  const by = new Map(wk.workouts.map((w) => [w.id, w]));
  const next = ids.map((id) => by.get(id)).filter(Boolean);
  if (next.length !== wk.workouts.length) return;
  wk.workouts.splice(0, wk.workouts.length, ...next);
  touch();
}

export function addRoutine(name, { weeks = 0, perWeek = 0 } = {}) {
  const r = { id: uid(), name: norm(name) || 'New programme', createdAt: now(), weeks: [] };
  const slots = Array.from({ length: perWeek }, () => uid());
  for (let w = 1; w <= weeks; w++) {
    const wk = mkWeek('Week ' + w);
    slots.forEach((sid, i) => wk.workouts.push(mkWorkout('Workout ' + (i + 1), i % WORKOUT_COLORS.length, sid)));
    r.weeks.push(wk);
  }
  data.routines.push(r);
  touch();
  return r;
}
// ---- Programme folders and hiding (display only; nothing about the plan or logs changes) ----
export const folderById = (id) => data.folders.find((f) => f.id === id);
export function addFolder(name) { const f = { id: uid(), name: norm(name) || 'New folder' }; data.folders.push(f); touch(); return f; }
export function renameFolder(id, name) { const f = folderById(id); if (f) { f.name = norm(name) || f.name; touch(); } }
/** Deleting a folder keeps its programmes: they simply move out of it. */
export function deleteFolder(id) { for (const r of data.routines) if (r.folderId === id) delete r.folderId; data.folders = data.folders.filter((f) => f.id !== id); touch(); }
export function setFolderHidden(id, on) { const f = folderById(id); if (f) { if (on) f.hidden = true; else delete f.hidden; touch(); } }
export function setFolderCollapsed(id, on) { const f = folderById(id); if (f) { if (on) f.collapsed = true; else delete f.collapsed; touch(); } }
export function moveRoutineToFolder(id, folderId) { const r = routineById(id); if (!r) return; if (folderId && folderById(folderId)) r.folderId = folderId; else delete r.folderId; touch(); }
export function setRoutineHidden(id, on) { const r = routineById(id); if (!r) return; if (on) r.hidden = true; else delete r.hidden; touch(); }
/** Put the given programmes in the given order, keeping every other programme where it is. */
export function reorderRoutines(ids) {
  const set = new Set(ids);
  const slots = data.routines.map((r, i) => (set.has(r.id) ? i : -1)).filter((i) => i >= 0);
  const by = new Map(data.routines.map((r) => [r.id, r]));
  const next = ids.map((id) => by.get(id)).filter(Boolean);
  if (next.length !== slots.length) return;
  slots.forEach((pos, k) => { data.routines[pos] = next[k]; });
  touch();
}
export function setRoutineGoal(id, text) { const r = routineById(id); if (!r) return; const t = String(text || '').trim().slice(0, 240); if (t) r.goal = t; else delete r.goal; touch(); }
export function renameRoutine(id, name) { const r = routineById(id); r.name = norm(name) || r.name; touch(); }
export function deleteRoutine(id) { data.routines = data.routines.filter((r) => r.id !== id); touch(); }
export function duplicateRoutine(id) {
  const r = routineById(id);
  const slotMap = new Map();
  const copy = {
    id: uid(), name: r.name + ' (copy)', createdAt: now(), ...(r.goal ? { goal: r.goal } : {}), ...(r.folderId ? { folderId: r.folderId } : {}),
    weeks: r.weeks.map((wk) => ({
      id: uid(), name: wk.name, ...(wk.note ? { note: wk.note } : {}),
      workouts: wk.workouts.map((w) => {
        if (!slotMap.has(w.slotId)) slotMap.set(w.slotId, uid());
        const c = cloneWorkout(w, false);
        c.slotId = slotMap.get(w.slotId);
        return c;
      }),
    })),
  };
  data.routines.splice(data.routines.indexOf(r) + 1, 0, copy);
  touch();
  return copy;
}

export function addWeek(routineId, { copyFromWeekId = null, name } = {}) {
  const r = routineById(routineId);
  const nm = norm(name) || 'Week ' + (r.weeks.length + 1);
  const src = copyFromWeekId ? r.weeks.find((w) => w.id === copyFromWeekId) : null;
  const wk = src ? cloneWeek(src, nm, true) : mkWeek(nm);
  r.weeks.push(wk);
  touch();
  return wk;
}
export function renameWeek(routineId, weekId, name) { const w = weekById(routineId, weekId); w.name = norm(name) || w.name; touch(); }
export function deleteWeek(routineId, weekId) { const r = routineById(routineId); r.weeks = r.weeks.filter((w) => w.id !== weekId); touch(); }
// ---- Programme import -------------------------------------------------------
// A shareable JSON plan (no logs, no settings) added as a NEW programme. Nothing already on the phone changes.
// { app: 'lift-programme', v: 1, name, goal?, weeks: [{ name, note?, workouts: [{ name, slot?, color?, deload?, note?, equipment?,
//   items: [{ exercise: 'Back Squat', notes?: { cues?, general? }, sets: [{ type?, reps?, weight?, rir? }] }] }] }] }
// Workouts with the same name (or slot) in different weeks share history, like a copied week.
const SET_IDS = new Set(SET_TYPES.map((t) => t.id));
function exerciseForImport(name) {
  name = norm(name);
  if (!name) return null;
  const found = findExerciseByName(name);
  if (found) { found.archived = false; return found; }
  const shared = SHARED_ICONS[name.toLowerCase()];
  if (CATALOG_NAMES().has(name.toLowerCase()) || shared) {  // a library exercise you had deleted (or a variation of one): gets its drawing
    const e = { id: uid(), name, archived: false, ...(shared ? { from: shared } : {}) };
    if (shared) setIconAlias(name, shared);
    data.exercises.push(e);
    return e;
  }
  return addExercise(name);                                // anything else: your own exercise, plain icon
}
/** Dry run of importProgramme: what the file contains and what would change, without touching anything. */
export function previewProgramme(p) {
  if (!p || p.app !== 'lift-programme' || !Array.isArray(p.weeks) || !p.weeks.length) throw new Error('That file isn’t a LIFT programme.');
  const str = (x, max = 4000) => String(x ?? '').trim().slice(0, max);
  const newEx = new Map(), restored = new Set();
  let noName = 0, badType = 0, longRir = 0, emptyWorkouts = 0, sets = 0;
  const weeks = p.weeks.map((wk, i) => {
    const workouts = (wk && Array.isArray(wk.workouts) ? wk.workouts : []).map((w) => {
      const items = Array.isArray(w.items) ? w.items : [];
      if (!items.length) emptyWorkouts++;
      let n = 0;
      for (const it of items) {
        const name = norm(str(it && it.exercise, 80));
        if (!name) { noName++; continue; }
        n++;
        const found = findExerciseByName(name);
        if (found) { if (found.archived) restored.add(found.name); }
        else if (!newEx.has(name.toLowerCase())) newEx.set(name.toLowerCase(), { name, picture: CATALOG_NAMES().has(name.toLowerCase()) || !!SHARED_ICONS[name.toLowerCase()] });
        for (const s of (Array.isArray(it.sets) ? it.sets : [])) {
          sets++;
          if (s.type != null && !SET_IDS.has(s.type)) badType++;
          if (String(s.rir ?? '').trim().length > 3) longRir++;
        }
      }
      return { name: norm(str(w.name, 60)) || 'Workout', exercises: n, deload: !!w.deload };
    });
    return { name: norm(str(wk && wk.name, 60)) || `Week ${i + 1}`, workouts };
  });
  const fixes = [];
  if (noName) fixes.push(`${noName} exercise${noName > 1 ? 's' : ''} with no name will be skipped.`);
  if (badType) fixes.push(`${badType} set${badType > 1 ? 's' : ''} with an unknown set type will become normal sets.`);
  if (longRir) fixes.push(`${longRir} RIR target${longRir > 1 ? 's' : ''} longer than 3 characters will be shortened.`);
  if (emptyWorkouts) fixes.push(`${emptyWorkouts} workout${emptyWorkouts > 1 ? 's have' : ' has'} no exercises.`);
  return { name: norm(str(p.name, 80)) || 'Imported programme', goal: str(p.goal, 240), weeks, sets, newExercises: [...newEx.values()], restored: [...restored], fixes };
}

export function importProgramme(p) {
  if (!p || p.app !== 'lift-programme' || !Array.isArray(p.weeks) || !p.weeks.length) throw new Error('That file isn’t a LIFT programme.');
  const str = (x, max = 4000) => String(x ?? '').trim().slice(0, max);
  const slots = new Map();
  const before = data.exercises.length;
  const goal = str(p.goal, 240);
  const r = { id: uid(), name: norm(str(p.name, 80)) || 'Imported programme', createdAt: now(), ...(goal ? { goal } : {}), weeks: [] };
  for (const wk of p.weeks) {
    const week = mkWeek(norm(str(wk && wk.name, 60)) || `Week ${r.weeks.length + 1}`);
    if (str(wk && wk.note)) week.note = str(wk.note);
    for (const w of (wk && Array.isArray(wk.workouts) ? wk.workouts : [])) {
      const name = norm(str(w.name, 60)) || 'Workout';
      const key = str(w.slot ?? name).toLowerCase();
      if (!slots.has(key)) slots.set(key, uid());
      const color = Number.isInteger(w.color) ? Math.abs(w.color) % WORKOUT_COLORS.length : 0;
      const wo = mkWorkout(name, color, slots.get(key));
      if (str(w.note)) wo.note = str(w.note);
      if (str(w.equipment, 240)) wo.equipment = str(w.equipment, 240);
      if (w.deload) wo.deload = true;
      for (const it of (Array.isArray(w.items) ? w.items : [])) {
        const ex = exerciseForImport(str(it && it.exercise, 80));
        if (!ex) continue;
        const item = { id: uid(), exerciseId: ex.id, sets: [] };
        const ir = restSecs(it.rest); if (ir != null) item.rest = ir;
        const cues = str(it.notes && it.notes.cues), general = str(it.notes && it.notes.general);
        if (cues || general) item.notes = { ...(cues ? { cues } : {}), ...(general ? { general } : {}) };
        for (const s of (Array.isArray(it.sets) ? it.sets : [])) {
          const wt = s.weight == null || s.weight === '' ? null : Number(s.weight);
          const rir = str(s.rir, 3);
          item.sets.push(mkSet({ type: SET_IDS.has(s.type) ? s.type : 'normal', reps: str(s.reps, 12), weight: Number.isFinite(wt) ? wt : null, ...(rir ? { rir } : {}), ...(restSecs(s.rest) != null ? { rest: restSecs(s.rest) } : {}) }));
        }
        wo.items.push(item);
      }
      week.workouts.push(wo);
    }
    r.weeks.push(week);
  }
  data.routines.push(r);
  touch();
  return { routine: r, weeks: r.weeks.length, workouts: r.weeks.reduce((n, x) => n + x.workouts.length, 0), newExercises: data.exercises.length - before };
}

export function duplicateWeek(routineId, weekId) {
  const r = routineById(routineId);
  const src = r.weeks.find((w) => w.id === weekId);
  const copy = cloneWeek(src, src.name + ' (copy)', true);
  r.weeks.splice(r.weeks.indexOf(src) + 1, 0, copy);
  touch();
  return copy;
}

export function addWorkout(routineId, weekId, name) {
  const wk = weekById(routineId, weekId);
  const w = mkWorkout(norm(name) || 'Workout ' + (wk.workouts.length + 1), freeColor(wk));
  wk.workouts.push(w);
  touch();
  return w;
}
/** First palette colour not yet used by a workout in this week (cycles when all are used). */
function freeColor(wk) {
  const used = wk.workouts.map((w) => w.color);
  for (let i = 0; i < WORKOUT_COLORS.length; i++) if (!used.includes(i)) return i;
  return wk.workouts.length % WORKOUT_COLORS.length;
}
/** Colour of a workout slot, the same in every week. */
export function colorForSlot(slotId) {
  for (const r of data.routines) for (const wk of r.weeks) for (const w of wk.workouts) if (w.slotId === slotId && w.color != null) return w.color;
  return null;
}
/** Colour index for a logged session (follows the plan, falls back to the colour it had when logged). */
export const sessionColor = (s) => locateWorkout(s.workoutId)?.workout.color ?? colorForSlot(s.slotId) ?? s.color ?? 0;
export function setWorkoutColor(routineId, workoutId, color) {
  const r = routineById(routineId);
  const target = locateWorkout(workoutId).workout;
  for (const wk of r.weeks) for (const w of wk.workouts) if (w.id === workoutId || w.slotId === target.slotId) w.color = color;
  touch();
}
export function renameWorkout(routineId, workoutId, name, applyToAllWeeks) {
  name = norm(name);
  if (!name) return;
  const r = routineById(routineId);
  const target = locateWorkout(workoutId).workout;
  for (const wk of r.weeks) for (const w of wk.workouts) {
    if (w.id === workoutId || (applyToAllWeeks && w.slotId === target.slotId)) w.name = name;
  }
  touch();
}
export function deleteWorkout(routineId, weekId, workoutId) {
  const wk = weekById(routineId, weekId);
  wk.workouts = wk.workouts.filter((w) => w.id !== workoutId);
  touch();
}
export function duplicateWorkout(routineId, weekId, workoutId) {
  const wk = weekById(routineId, weekId);
  const src = wk.workouts.find((w) => w.id === workoutId);
  const copy = cloneWorkout(src, false);
  copy.name = src.name + ' (copy)';
  wk.workouts.splice(wk.workouts.indexOf(src) + 1, 0, copy);
  touch();
  return copy;
}
/** Make a workout share history with another one (same slot). Existing logs of it move to the new slot. */
export function linkWorkoutSlot(workoutId, slotId) {
  const { workout } = locateWorkout(workoutId);
  workout.slotId = slotId;
  const c = colorForSlot(slotId);
  if (c != null) workout.color = c;
  for (const s of sessionMap.values()) if (s.workoutId === workoutId) { s.slotId = slotId; touchSession(s); }
  touch();
}
/** Other workouts in the same routine that this one could be linked to (one per distinct slot). */
export function linkCandidates(workoutId) {
  const { routine, workout } = locateWorkout(workoutId);
  const seen = new Map();
  for (const wk of routine.weeks) for (const w of wk.workouts) {
    if (w.slotId !== workout.slotId && !seen.has(w.slotId)) seen.set(w.slotId, { slotId: w.slotId, name: w.name, week: wk.name });
  }
  return [...seen.values()];
}

export const statusOfWorkout = (workoutId) => {
  const list = [...sessionMap.values()].filter((s) => s.workoutId === workoutId).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const active = list.find((s) => !s.finishedAt);
  const done = list.find((s) => s.finishedAt);
  return { active, done, latest: active || done || null };
};

// ---- Sessions (the log) ----------------------------------------------------
export const allSessions = () => [...sessionMap.values()];
export const sessionById = (id) => sessionMap.get(id);
export const activeSession = () => (data?.activeSessionId ? sessionMap.get(data.activeSessionId) || null : null);
export const sessionsDesc = (filter = () => true) =>
  allSessions().filter(filter).sort((a, b) => b.startedAt.localeCompare(a.startedAt));

export function startSession(workoutId) {
  const loc = locateWorkout(workoutId);
  if (!loc) return null;
  const { routine, week, workout } = loc;
  const s = {
    id: uid(), routineId: routine.id, weekId: week.id, workoutId: workout.id, slotId: workout.slotId,
    routineName: routine.name, weekName: week.name, workoutName: workout.name,
    startedAt: now(), finishedAt: null, color: workout.color ?? 0, deload: !!workout.deload,
    ...(workout.note ? { planNote: workout.note } : {}),
    ...(workout.equipment ? { equipment: workout.equipment } : {}),
    entries: workout.items.map((it) => ({
      id: uid(), exerciseId: it.exerciseId, exerciseName: exerciseName(it.exerciseId), notes: it.notes ? { ...it.notes } : {}, ...(it.rest != null ? { rest: it.rest } : {}),
      sets: it.sets.map((p) => ({ id: uid(), type: p.type, weight: null, reps: null, done: false, tw: p.weight ?? null, tr: p.reps ?? '', ...(p.rir ? { trir: p.rir } : {}), ...(p.rest != null ? { trest: p.rest } : {}) })),
    })),
  };
  if (s.deload) applyDeloadWeights(s);
  sessionMap.set(s.id, s);
  data.activeSessionId = s.id;
  touch();
  touchSession(s);
  return s;
}

// ---- Targets and bulletin ------------------------------------------------------------------------
export const targetFor = (exerciseId) => data.targets.find((t) => t.exerciseId === exerciseId)?.kg ?? null;
/** Best estimated 1RM across normal (non-deload) sessions, or null. */
export function bestE1rm(exerciseId) {
  let best = null;
  for (const h of historyFor(exerciseId)) if (h.stats.e1rm != null && (best == null || h.stats.e1rm > best)) best = h.stats.e1rm;
  return best;
}
/** Whole days from today to a YYYY-MM-DD date (0 = today, negative = passed), or null. */
export function daysLeft(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3]), n = new Date();
  return Math.round((t - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000);
}
export const targetDateFor = (exerciseId) => data.targets.find((t) => t.exerciseId === exerciseId)?.date ?? null;
export function setTarget(exerciseId, kg, date = undefined) {
  const t = data.targets.find((x) => x.exerciseId === exerciseId);
  if (t) { t.kg = kg; if (date !== undefined) { if (date) t.date = date; else delete t.date; } }
  else data.targets.push({ id: uid(), exerciseId, kg, ...(date ? { date } : {}) });
  checkTargets(false);
  touch();
}
const localKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Marks targets as reached (or un-reaches them if the goal moved). Returns the ones newly reached. */
/** Permanent record of a reached target; survives editing or removing the target. */
function recordAchievement(t) {
  if (data.achievements.some((a) => a.targetId === t.id && a.kg === t.kg)) return;
  data.achievements.push({ id: uid(), targetId: t.id, exerciseId: t.exerciseId, name: exerciseName(t.exerciseId), kg: t.kg, reachedKg: t.reachedKg, date: t.reachedAt });
}
/** Take a reached-target record off the calendar. The target itself is unchanged. */
export function removeAchievement(id) {
  data.achievements = data.achievements.filter((a) => a.id !== id);
  touch();
}
export const targetMet = (exerciseId) => !!data.targets.find((t) => t.exerciseId === exerciseId)?.reachedAt;
export function checkTargets(record = true) {
  const hit = [];
  for (const t of data.targets) {
    const best = bestE1rm(t.exerciseId);
    if (best != null && best >= t.kg) {
      if (!t.reachedAt) {
        t.reachedAt = localKey(); t.reachedKg = best; hit.push({ ...t, best });
        if (record) recordAchievement(t);
      }
    } else if (t.reachedAt) { delete t.reachedAt; delete t.reachedKg; }
  }
  if (hit.length || data.targets.length) touch();
  return hit;
}
export const localDateKey = localKey;
export function removeTarget(exerciseId) {
  data.targets = data.targets.filter((t) => t.exerciseId !== exerciseId);
  touch();
}
export function addNote(text) {
  const n = { id: uid(), text: String(text).trim(), pinned: false, pinnedAt: null, createdAt: now(), updatedAt: now() };
  data.bulletin.push(n); touch(); return n;
}
export function updateNote(id, text) {
  const n = data.bulletin.find((x) => x.id === id);
  if (!n) return;
  n.text = String(text).trim(); n.updatedAt = now(); touch();
}
export function togglePin(id) {
  const n = data.bulletin.find((x) => x.id === id);
  if (!n) return;
  n.pinned = !n.pinned; n.pinnedAt = n.pinned ? now() : null; touch();
}
export function deleteNote(id) { data.bulletin = data.bulletin.filter((x) => x.id !== id); touch(); }
/** Pinned notes first (most recently pinned first), then the rest by last edit. */
export function notesSorted() {
  const idx = new Map(data.bulletin.map((n, i) => [n.id, i]));
  const by = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || '')) || idx.get(b.id) - idx.get(a.id);
  return [...data.bulletin.filter((n) => n.pinned).sort(by('pinnedAt')), ...data.bulletin.filter((n) => !n.pinned).sort(by('updatedAt'))];
}

// ---- Body log (weight, waist, other measurements) -----------------------------------------------
export const logData = () => data.log;
const byDate = (a, b) => a.date.localeCompare(b.date);
const num2 = (v) => Math.round(v * 100) / 100;
/** One weigh-in per day: a second one on the same date replaces the first. */
export function saveWeight(date, kg, id = null) {
  const L = data.log;
  L.weight = L.weight.filter((e) => e.id !== id && e.date !== date);
  L.weight.push({ id: id || uid(), date, kg: num2(kg) });
  L.weight.sort(byDate); touch();
}
export function deleteWeight(id) { data.log.weight = data.log.weight.filter((e) => e.id !== id); touch(); }
/** The baseline can only be set once. */
export function setBaseWeight(kg, date) { data.log.baseW = { kg: num2(kg), date }; touch(); }
export function saveWaist(date, a, b, id = null) {
  const L = data.log;
  L.waist = L.waist.filter((e) => e.id !== id && e.date !== date);
  L.waist.push({ id: id || uid(), date, a: a.map(num2), b: b.map(num2) });
  L.waist.sort(byDate); touch();
}
export function deleteWaist(id) { data.log.waist = data.log.waist.filter((e) => e.id !== id); touch(); }
export function setBaseWaist(a, b, date) { data.log.baseWaist = { a: num2(a), b: num2(b), date }; touch(); return true; }
export function saveBody(part, date, a, b = null, id = null) {
  const L = data.log;
  L.body = L.body.filter((e) => e.id !== id && !(e.part === part && e.date === date));
  L.body.push({ id: id || uid(), part, date, a: a.map(num2), ...(b ? { b: b.map(num2) } : {}) });
  L.body.sort(byDate); touch();
}
export function deleteBody(id) { data.log.body = data.log.body.filter((e) => e.id !== id); touch(); }
export function setPartTarget(key, cm) { if (cm == null) delete data.log.targets[key]; else data.log.targets[key] = num2(cm); touch(); }
export function setLogRules(r) { data.log.rules = { ...data.log.rules, ...r }; touch(); }
export function setTargetKg(kg) { data.log.targetKg = num2(kg); touch(); }
/** key null = every measurement (also clears the per-part choices); otherwise just that part or 'waist'. */
export function setUnit(key, unit) {
  const L = data.log;
  if (unit !== 'cm' && unit !== 'in') return;
  if (!key) { L.unit = unit; L.units = {}; } else if (unit === L.unit) delete L.units[key]; else L.units[key] = unit;
  touch();
}
export function setPartHidden(part, hidden) { if (hidden) data.log.hidden[part] = true; else delete data.log.hidden[part]; touch(); }
export function setPartOrder(keys) { data.log.order = keys.filter((k, i, a) => a.indexOf(k) === i); touch(); }
export function setLogNote(tab, text) { const t = String(text).trim(); if (t) data.log.notes[tab] = t; else delete data.log.notes[tab]; touch(); }

// ---- Deload ------------------------------------------------------------------------------------
/** The suggested deload weight: DELOAD_PCT of your best estimated 1RM (normal sessions only), to the nearest 2.5 kg. */
export function deloadTarget(exerciseId) {
  let best = null;
  for (const h of historyFor(exerciseId)) if (h.stats.e1rm != null && (best == null || h.stats.e1rm > best)) best = h.stats.e1rm;
  if (best == null) return null;
  return { best, weight: Math.max(2.5, Math.round((best * DELOAD_PCT) / 2.5) * 2.5) };
}
const fillable = (set) => !set.done && set.weight == null && set.type !== 'hold' && set.type !== 'warmup';
/** Fill empty, un-ticked sets with the deload weight (remembering which ones we filled so switching back can undo it). */
export function applyDeloadWeights(s, entries = s.entries) {
  for (const e of entries) {
    const t = deloadTarget(e.exerciseId);
    if (!t) continue;
    for (const set of e.sets) if (fillable(set)) { set.weight = t.weight; set.autoW = t.weight; }
  }
}
export function setSessionDeload(s, on) {
  s.deload = !!on;
  if (s.deload) applyDeloadWeights(s);
  else for (const e of s.entries) for (const set of e.sets) {
    if (set.autoW != null && !set.done && set.weight === set.autoW) set.weight = null;
    delete set.autoW;
  }
  touchSession(s);
}
export function setWorkoutDeload(workoutId, on) {
  const loc = locateWorkout(workoutId);
  if (!loc) return;
  loc.workout.deload = !!on;
  touch();
}

export function addEntry(s, exerciseId) {
  const e = {
    id: uid(), exerciseId, exerciseName: exerciseName(exerciseId),
    sets: [{ id: uid(), type: 'normal', weight: null, reps: null, done: false, tw: null, tr: '' }],
  };
  s.entries.push(e);
  if (s.deload) applyDeloadWeights(s, [e]);
  touchSession(s);
  return e;
}
export function addSessionSet(s, entry) {
  const last = entry.sets[entry.sets.length - 1];
  const set = { id: uid(), type: last?.type || 'normal', weight: null, reps: null, done: false, tw: last?.tw ?? null, tr: last?.tr ?? '', ...(last?.trir ? { trir: last.trir } : {}), ...(last?.trest != null ? { trest: last.trest } : {}) };
  entry.sets.push(set);
  if (s.deload) applyDeloadWeights(s, [{ exerciseId: entry.exerciseId, sets: [set] }]);
  touchSession(s);
  return set;
}

export const filledButUndone = (s) => s.entries.flatMap((e) => e.sets).filter((x) => !x.done && (x.reps != null || x.weight != null));
export const doneSetCount = (s) => s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);

/** mode: 'count' = tick sets that have values; 'drop' = discard them. Empty sets are always removed. */
export function finishSession(s, mode = 'drop') {
  for (const e of s.entries) {
    for (const x of e.sets) if (!x.done && x.reps != null && mode === 'count') { x.done = true; if (x.weight == null) x.weight = 0; }
    e.sets = e.sets.filter((x) => x.done);
  }
  s.entries = s.entries.filter((e) => e.sets.length);
  s.finishedAt = now();
  if (data.activeSessionId === s.id) data.activeSessionId = null;
  touch();
  touchSession(s);
}
export function deleteSession(s) {
  sessionMap.delete(s.id);
  if (data.activeSessionId === s.id) data.activeSessionId = null;
  touch();
  touchSession(s);
}
export function setSessionDate(s, iso) {
  const dur = s.finishedAt ? new Date(s.finishedAt) - new Date(s.startedAt) : 0;
  s.startedAt = iso;
  if (s.finishedAt) s.finishedAt = new Date(new Date(iso).getTime() + dur).toISOString();
  touchSession(s);
}

// ---- Names that follow renames, with fallbacks for deleted plans ------------
export const workoutName = (s) => locateWorkout(s.workoutId)?.workout.name ?? s.workoutName;
export const weekName = (s) => locateWorkout(s.workoutId)?.week.name ?? s.weekName;
export const routineName = (s) => routineById(s.routineId)?.name ?? s.routineName;
export function slotName(slotId) {
  for (const r of data.routines) for (const wk of r.weeks) for (const w of wk.workouts) if (w.slotId === slotId) return w.name;
  const s = sessionsDesc((x) => x.slotId === slotId)[0];
  return s ? s.workoutName : 'Workout';
}

// ---- Queries ---------------------------------------------------------------
export const calcOpts = () => ({ formula: data.settings.formula, maxReps: data.settings.maxReps });

/** Finished workouts per week, oldest first, ending with the current week. Weeks start on Monday. */
export function weeklyCounts(n = 12) {
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const cur = weekStart(new Date());
  const buckets = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(cur); d.setDate(d.getDate() - 7 * i); buckets.push({ start: d, count: 0, deload: 0 }); }
  const byKey = new Map(buckets.map((b) => [key(b.start), b]));
  for (const s of allSessions()) {
    if (!s.finishedAt) continue;
    const b = byKey.get(key(weekStart(s.startedAt)));
    if (b) { b.count++; if (s.deload) b.deload++; }
  }
  return buckets;
}

/** Consecutive weeks (Monday start) with at least one finished workout. This week counts once it has one; otherwise last week is where the run is measured from. */
export function weekStreak() {
  const counts = new Map();
  for (const s of allSessions()) {
    if (!s.finishedAt) continue;
    const k = weekStart(s.startedAt).getTime();
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const d = weekStart(new Date());
  if (!counts.has(d.getTime())) d.setDate(d.getDate() - 7);
  let n = 0;
  while (counts.has(d.getTime())) { n++; d.setDate(d.getDate() - 7); }
  return n;
}

/** This week's progress (Monday start): workouts done vs the weekly goal, and volume against last week. */
export function weekProgress() {
  const t0 = weekStart(new Date()).getTime();
  const t1 = t0 - 7 * 864e5;
  let done = 0, deload = 0, vol = 0, prevVol = 0, sets = 0, prevSets = 0;
  for (const s of allSessions()) {
    if (!s.finishedAt) continue;
    const t = weekStart(s.startedAt).getTime();
    if (t !== t0 && t !== t1) continue;
    let v = 0, n = 0;
    for (const e of s.entries) { const st = setStats(e.sets, calcOpts()); v += st.volume; n += st.sets; }
    if (t === t0) { done++; if (s.deload) deload++; vol += v; sets += n; } else { prevVol += v; prevSets += n; }
  }
  const goal = Math.max(1, Math.round(data.settings.weeklyGoal || 4));
  return { done, deload, goal, volume: vol, prevVolume: prevVol, volumePct: prevVol > 0 ? Math.round(((vol - prevVol) / prevVol) * 100) : null, sets, prevSets, setsPct: prevSets > 0 ? Math.round(((sets - prevSets) / prevSets) * 100) : null };
}

/** Per exercise: best estimated 1RM now and how much it rose when the latest personal best was set (vs the best before it). */
export function liftProgress(limit = 6, routineId = null) {
  const out = [];
  for (const [exerciseId, info] of exercisesWithData(routineId)) {
    let best = 0, prevBest = 0, prBest = 0, prDate = null, n = 0;
    const hist = historyFor(exerciseId, null, routineId).reverse(); // oldest first
    for (const hh of hist) {
      const e = hh.stats.e1rm;
      if (e == null) continue;
      n++;
      if (e > best + 1e-9) { prevBest = best; best = e; prDate = hh.date; }
    }
    if (n === 0) continue;
    out.push({ exerciseId, best, delta: prevBest > 0 ? best - prevBest : null, prDate, count: info.count });
  }
  return out.sort((a, b) => b.count - a.count || b.best - a.best).slice(0, limit);
}

/** Finished logs containing this exercise, newest first. slotId = null means every workout. */
/** Deload sessions are left out unless includeDeload is set (they never count towards 1RM, charts or records). */
export function historyFor(exerciseId, slotId = null, routineId = null, includeDeload = false) {
  const out = [];
  for (const s of sessionsDesc((x) => x.finishedAt && (includeDeload || !x.deload) && (!slotId || x.slotId === slotId) && (!routineId || x.routineId === routineId))) {
    const sets = s.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((x) => x.done));
    if (!sets.length) continue;
    out.push({ session: s, date: s.startedAt, sets, stats: setStats(sets, calcOpts()) });
  }
  return out;
}

/** For a log being filled in or viewed: entryId -> the same exercise's sets from the previous log of the SAME workout slot. */
export function previousFor(session) {
  const prev = sessionsDesc((x) => x.finishedAt && !x.deload && x.slotId === session.slotId && x.id !== session.id && x.startedAt < session.startedAt)[0];
  const res = new Map();
  if (!prev) return res;
  const used = new Map();
  for (const e of session.entries) {
    const n = used.get(e.exerciseId) || 0;
    used.set(e.exerciseId, n + 1);
    const matches = prev.entries.filter((x) => x.exerciseId === e.exerciseId);
    const m = matches[n] || matches[0];
    if (m) res.set(e.id, { sets: m.sets.filter((x) => x.done), session: prev });
  }
  return res;
}

export function exercisesWithData(routineId = null) {
  const map = new Map();
  for (const s of sessionsDesc((x) => x.finishedAt && !x.deload && (!routineId || x.routineId === routineId))) {
    for (const e of s.entries) {
      if (!e.sets.some((x) => x.done)) continue;
      const cur = map.get(e.exerciseId) || { count: 0, last: s.startedAt };
      cur.count++;
      map.set(e.exerciseId, cur);
    }
  }
  return map;
}

/** Routines that have at least one finished workout, newest-used first: [{id, name}]. */
export function routinesWithData() {
  const seen = new Map();
  for (const s of sessionsDesc((x) => x.finishedAt && !x.deload)) if (!seen.has(s.routineId)) seen.set(s.routineId, routineName(s));
  return [...seen.entries()].map(([id, name]) => ({ id, name }));
}

export function slotsForExercise(exerciseId, routineId = null) {
  const seen = new Map();
  for (const h of historyFor(exerciseId, null, routineId)) if (!seen.has(h.session.slotId)) seen.set(h.session.slotId, slotName(h.session.slotId));
  return [...seen.entries()].map(([slotId, name]) => ({ slotId, name }));
}

/** New estimated-1RM records set in a finished log, compared with everything logged before it. */
export function prsForSession(s) {
  const prs = [];
  if (s.deload) return prs;
  for (const e of s.entries) {
    const cur = setStats(e.sets, calcOpts()).e1rm;
    if (cur == null) continue;
    let prior = null;
    for (const h of historyFor(e.exerciseId)) {
      if (h.session.id === s.id || h.date >= s.startedAt) continue;
      if (h.stats.e1rm != null && (prior == null || h.stats.e1rm > prior)) prior = h.stats.e1rm;
    }
    if (prior != null && cur > prior + 0.05) prs.push({ exerciseId: e.exerciseId, e1rm: cur, gain: cur - prior });
  }
  return prs;
}

export function overview() {
  const day = 864e5, t = Date.now();
  let week = 0, month = 0, vol = 0;
  for (const s of allSessions()) {
    if (!s.finishedAt) continue;
    const age = t - new Date(s.startedAt).getTime();
    if (age <= 7 * day) week++;
    if (age <= 30 * day) {
      month++;
      for (const e of s.entries) vol += setStats(e.sets, calcOpts()).volume;
    }
  }
  return { week, month, volume: vol };
}

export { e1rm };

// ---- Backup / restore ------------------------------------------------------
export async function exportBackup(passphrase) {
  await flush();
  return C.sealBackup(passphrase, { app: 'gymlog', v: 1, exportedAt: now(), data, sessions: allSessions() });
}
/** Call once the backup file has actually been saved or shared. */
export function markBackedUp() {
  data.settings.lastBackup = now();
  data.settings.changesSinceBackup = 0;
  touch();
}
/** Finished workouts not yet in any backup. */
export function unbackedCount() {
  const lb = data.settings.lastBackup;
  return allSessions().filter((s) => s.finishedAt && (!lb || s.finishedAt > lb)).length;
}
/** Days since the last backup, or null if never. */
export function backupAgeDays() {
  const lb = data.settings.lastBackup;
  return lb ? Math.floor((Date.now() - new Date(lb).getTime()) / 864e5) : null;
}

export async function importBackup(passphrase, text) {
  return applyBackup(await C.openBackup(passphrase, text));
}

/** Decrypt only (no changes). */
export const readBackup = (passphrase, text) => C.openBackup(passphrase, text);

export async function applyBackup(p) {
  if (!p || p.app !== 'gymlog' || !p.data || !Array.isArray(p.data.exercises) || !Array.isArray(p.data.routines) || !Array.isArray(p.sessions)) {
    throw new Error('That backup is not in a format this app understands.');
  }
  const oldIds = [...sessionMap.keys()];
  data = p.data;
  data.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  sessionMap = new Map(p.sessions.map((s) => [s.id, s]));
  if (data.activeSessionId && !sessionMap.has(data.activeSessionId)) data.activeSessionId = null;
  migrate();
  dirty.add('meta');
  for (const id of [...oldIds, ...sessionMap.keys()]) dirty.add('session:' + id);
  await flush();
  return { sessions: sessionMap.size, routines: data.routines.length };
}
