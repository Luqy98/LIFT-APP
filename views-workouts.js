// Workouts tab: routines -> weeks -> workouts -> exercises -> sets (the plan), plus the History segment.
import { h, icon, iconBtn, confirmDialog, formDialog, choiceSheet, toast, segmented, emptyState, colorSheet, modeBanner, pickFile } from './ui.js';
import { notesList, addNote, canAddNote, editFreeNote } from './notes.js';
import * as S from './store.js';
import * as nav from './nav.js';
import { exerciseArt } from './art.js';
import { SET_TYPES, typeInfo, parseNum, fmtW, fmtDate, WORKOUT_COLORS } from './calc.js';
import { pickMovement } from './picker.js';
import { deliver } from './backup.js';
import { programmeToFile, programmeFileName } from './share.js';
import { openReorder } from './views-reorder.js';
import { pickRest, restChipText, restText } from './rest-pick.js';
import { startWorkout, historyContent, sessionView, movementHistoryView } from './views-session.js';

const ui = { seg: 'programmes', showHidden: false };

const notFound = (what) => ({ title: what, content: emptyState('Not found', 'This item no longer exists. Go back and pick another.') });
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function routineProgress(r) {
  let total = 0, done = 0;
  for (const wk of r.weeks) for (const w of wk.workouts) { total++; if (S.statusOfWorkout(w.id).done) done++; }
  return { total, done };
}
function weekProgress(wk) {
  let done = 0;
  for (const w of wk.workouts) if (S.statusOfWorkout(w.id).done) done++;
  return { total: wk.workouts.length, done };
}

// ---- Root: routines | history ----------------------------------------------------------
export function workoutsRoot() {
  const body = ui.seg === 'programmes' ? routinesContent() : historyContent();
  return {
    title: 'Workouts',
    actions: ui.seg === 'programmes' ? [iconBtn('plus', 'Add or organise programmes', addMenu)] : [],
    content: h('div', { class: 'page' }, segmented([['programmes', 'Programmes'], ['history', 'History']], ui.seg, (v) => { ui.seg = v; nav.refresh(); }), body),
  };
}

function routinesContent() {
  if (!S.data.routines.length) {
    return emptyState('Plan your first programme', 'A programme is made of weeks, each week of workouts, each workout of exercises and sets. You control every level.',
      h('div', { class: 'empty-actions' },
        h('button', { class: 'btn btn-primary btn-pill', onclick: newRoutine }, icon('plus', 18), h('span', { text: 'Create' })),
        h('button', { class: 'btn btn-pill btn-outline', onclick: importProgrammeFile }, icon('import', 18), h('span', { text: 'Import' }))));
  }
  const hiddenCount = S.data.folders.filter((f) => f.hidden).length + S.data.routines.filter((r) => r.hidden && !S.folderById(r.folderId)?.hidden).length;
  const showing = (r) => ui.showHidden || !isHidden(r);
  const card = (r) => {
    const p = routineProgress(r);
    return h('div', { class: 'row-card' + (r.hidden ? ' is-hidden-item' : '') },
      h('button', { class: 'row-main row-btn', onclick: () => nav.push(routineView, { routineId: r.id }) },
        h('span', { class: 'row-title' }, h('span', { text: r.name }), r.hidden ? h('span', { class: 'tag-hidden', text: 'Hidden' }) : null),
        h('span', { class: 'row-sub', text: `${plural(r.weeks.length, 'week')} · ${plural(p.total, 'workout')}${p.total ? ` · ${p.done} done` : ''}` })),
      iconBtn('more', `Options for ${r.name}`, () => routineMenu(r)));
  };
  const out = [];
  for (const f of S.data.folders) {
    if (f.hidden && !ui.showHidden) continue;
    const inside = S.data.routines.filter((r) => r.folderId === f.id);
    const shown = inside.filter((r) => ui.showHidden || !r.hidden);
    if (!shown.length && inside.length && !ui.showHidden) continue; // everything inside is hidden
    out.push(h('section', { class: 'folder' + (f.hidden ? ' is-hidden-item' : '') + (f.collapsed ? ' is-collapsed' : '') },
      h('div', { class: 'folder-head' },
        h('button', { class: 'folder-toggle', 'aria-expanded': String(!f.collapsed), 'aria-label': `Folder ${f.name}, ${plural(shown.length, 'programme')}. ${f.collapsed ? 'Expand' : 'Collapse'}`,
          onclick: () => { S.setFolderCollapsed(f.id, !f.collapsed); nav.refresh(); } },
        h('span', { class: 'folder-ic' }, icon('folder', 20)),
        h('span', { class: 'folder-name', text: f.name }),
        f.hidden ? h('span', { class: 'tag-hidden', text: 'Hidden' }) : null,
        h('span', { class: 'folder-count', text: String(shown.length) }),
        h('span', { class: 'folder-chev' }, icon(f.collapsed ? 'right' : 'down', 16))),
        iconBtn('more', `Options for folder ${f.name}`, () => folderMenu(f))),
      f.collapsed ? null : h('div', { class: 'list folder-list' }, shown.length ? shown.map(card) : h('p', { class: 'folder-empty', text: 'Empty. Open a programme’s ⋯ menu and choose Move to folder.' }))));
  }
  const loose = S.data.routines.filter((r) => (!r.folderId || !S.folderById(r.folderId)) && showing(r));
  if (loose.length) out.push(h('div', { class: 'list' }, loose.map(card)));
  if (!out.length) out.push(h('p', { class: 'hint', text: 'Everything here is hidden.' }));
  if (hiddenCount) out.push(h('button', { class: 'hidden-toggle', 'aria-pressed': String(!!ui.showHidden), onclick: () => { ui.showHidden = !ui.showHidden; nav.refresh(); } },
    h('span', { text: ui.showHidden ? 'Hide the hidden items again' : `${hiddenCount} hidden · Show` })));
  return out;
}

/** The + menu: everything that adds or organises, so the page itself stays clean. */
async function addMenu() {
  const v = await choiceSheet({
    title: 'Programmes',
    options: [
      { label: 'New programme', value: 'new', sub: 'Build one from scratch' },
      { label: 'New folder', value: 'folder', sub: 'Group programmes together' },
      { label: 'Import programme', value: 'import', sub: 'From a .lift.json file' },
      ...(S.data.routines.length > 1 ? [{ label: 'Reorder programmes', value: 'order', sub: 'Drag them into a new order' }] : []),
      ...(S.data.folders.length > 1 ? [{ label: 'Reorder folders', value: 'forder', sub: 'Drag folders into a new order' }] : []),
    ],
  });
  if (v === 'new') await newRoutine();
  else if (v === 'folder') await newFolder();
  else if (v === 'import') await importProgrammeFile();
  else if (v === 'order') reorderProgrammes(() => S.data.routines, 'Reorder Programmes', (r) => S.folderById(r.folderId)?.name || 'No folder');
  else if (v === 'forder') {
    openReorder({ title: 'Reorder Folders', rows: () => S.data.folders.map((f) => ({ id: f.id, name: f.name, sub: plural(S.data.routines.filter((r) => r.folderId === f.id).length, 'programme') })), apply: (ids) => S.reorderList(S.data.folders, ids) });
  }
}
const reorderProgrammes = (list, title, sub) => openReorder({
  title, rows: () => list().map((r) => ({ id: r.id, name: r.name, sub: sub(r) })), apply: (ids) => S.reorderRoutines(ids),
});

/** A programme is hidden by itself, or by sitting in a hidden folder. */
const isHidden = (r) => !!r.hidden || !!(r.folderId && S.folderById(r.folderId)?.hidden);

async function newFolder() {
  const v = await formDialog({ title: 'New folder', fields: [{ key: 'name', label: 'Folder name', placeholder: 'e.g. Old blocks', capitalize: 'words' }], ok: 'Create', validate: (x) => (!x.name.trim() ? 'Give the folder a name.' : null) });
  if (!v) return null;
  const f = S.addFolder(v.name);
  nav.refresh();
  return f;
}

async function folderMenu(f) {
  const v = await choiceSheet({
    title: f.name,
    options: [
      { label: 'Rename folder', value: 'rename' },
      ...(S.data.routines.filter((r) => r.folderId === f.id).length > 1 ? [{ label: 'Reorder programmes', value: 'order', sub: 'Drag the ones in this folder' }] : []),
      { label: f.hidden ? 'Unhide folder' : 'Hide folder', value: 'hide', sub: f.hidden ? 'Show it in the list again' : 'Hides it and everything inside from this list' },
      { label: 'Delete folder', value: 'del', danger: true, sub: 'Programmes inside are kept and move out of the folder' },
    ],
  });
  if (v === 'rename') {
    const x = await formDialog({ title: 'Rename folder', fields: [{ key: 'name', label: 'Folder name', value: f.name, capitalize: 'words' }], validate: (g) => (!g.name.trim() ? 'Name can’t be empty.' : null) });
    if (x) { S.renameFolder(f.id, x.name); nav.refresh(); }
  } else if (v === 'order') {
    reorderProgrammes(() => S.data.routines.filter((r) => r.folderId === f.id), 'Reorder Programmes', () => f.name);
  } else if (v === 'hide') {
    S.setFolderHidden(f.id, !f.hidden);
    if (!f.hidden) { /* unhidden */ } else toast('Folder hidden. “Show hidden” at the bottom brings it back.');
    nav.refresh();
  } else if (v === 'del') {
    if (await confirmDialog({ title: `Delete folder “${f.name}”?`, message: 'Only the folder goes. Its programmes stay in your list.', ok: 'Delete folder', danger: true })) { S.deleteFolder(f.id); nav.refresh(); }
  }
}

async function moveToFolder(r) {
  const v = await choiceSheet({
    title: 'Move to folder',
    options: [
      { label: 'No folder', value: '__none', selected: !r.folderId || !S.folderById(r.folderId) },
      ...S.data.folders.map((f) => ({ label: f.name, value: f.id, selected: r.folderId === f.id })),
      { label: 'New folder…', value: '__new' },
    ],
  });
  if (!v) return;
  if (v === '__new') {
    const f = await newFolder();
    if (f) S.moveRoutineToFolder(r.id, f.id);
  } else S.moveRoutineToFolder(r.id, v === '__none' ? null : v);
  nav.refresh();
}

/** Adds a programme from a .json plan file. Your other programmes, logs and settings are not touched. */
async function importProgrammeFile() {
  const file = await pickFile();
  if (!file) return;
  let p;
  try { p = JSON.parse(await file.text()); } catch { toast('That file couldn’t be read'); return; }
  let pv;
  try { pv = S.previewProgramme(p); } catch (e) { toast(e.message); return; }
  if (!(await confirmDialog({ title: 'Import programme?', body: importPreview(pv), ok: 'Import' }))) return;
  let res;
  try { res = S.importProgramme(p); } catch (e) { toast(e.message); return; }
  toast(`Imported “${res.routine.name}”: ${plural(res.weeks, 'week')}, ${plural(res.workouts, 'workout')}` + (res.newExercises ? ` · ${plural(res.newExercises, 'exercise')} added to your library` : ''));
  nav.push(routineView, { routineId: res.routine.id });
}

/** What an import will add, shown before anything changes. */
function importPreview(pv) {
  const nWorkouts = pv.weeks.reduce((n, w) => n + w.workouts.length, 0);
  return h('div', { class: 'import-preview' },
    h('div', { class: 'ip-name', text: pv.name }),
    pv.goal ? h('div', { class: 'ip-goal', text: pv.goal }) : null,
    h('div', { class: 'ip-count', text: `${plural(pv.weeks.length, 'week')} · ${plural(nWorkouts, 'workout')} · ${plural(pv.sets, 'set')}` }),
    h('div', { class: 'ip-weeks' }, pv.weeks.map((w) => h('div', { class: 'ip-week' },
      h('div', { class: 'ip-week-name', text: w.name }),
      w.workouts.length
        ? w.workouts.map((x) => h('div', { class: 'ip-workout', text: `${x.name} · ${plural(x.exercises, 'exercise')}${x.deload ? ' · deload' : ''}` }))
        : h('div', { class: 'ip-workout', text: 'No workouts' })))),
    pv.newExercises.length ? h('div', { class: 'ip-block' },
      h('div', { class: 'ip-label', text: `New to your library (${pv.newExercises.length})` }),
      pv.newExercises.map((e) => h('div', { class: 'ip-item', text: `${e.name}${e.picture ? '' : ' · plain icon'}` })),
      h('div', { class: 'ip-hint', text: 'Check for typos: a misspelt name becomes a new exercise with no history.' })) : null,
    pv.restored.length ? h('div', { class: 'ip-block' },
      h('div', { class: 'ip-label', text: 'Brought back from deleted exercises' }),
      pv.restored.map((n) => h('div', { class: 'ip-item', text: n }))) : null,
    pv.fixes.length ? h('div', { class: 'ip-block ip-warn' },
      h('div', { class: 'ip-label', text: 'Fixed on import' }),
      pv.fixes.map((f) => h('div', { class: 'ip-item', text: f }))) : null,
    h('div', { class: 'ip-hint', text: 'It’s added as a new programme. Nothing you already have changes.' }));
}

/** Saves a programme as a .lift.json plan file (no logs) through the share sheet. */
async function exportProgramme(r) {
  const how = await deliver(programmeFileName(r), JSON.stringify(programmeToFile(r), null, 1), { title: r.name });
  if (how === 'shared') toast('Programme shared');
  else if (how === 'saved') toast('Programme saved to your downloads');
}

/** A plan note (on a week or workout) shown as a General Note block; tap to edit. */
const PLAN_NOTE_HINT = 'e.g. How to approach this, rest times, what to focus on';
function planNote(owner, label) {
  if (!owner.note) return null;
  return h('button', { class: 'note note-general', 'aria-label': `Edit ${label}`, onclick: async () => { if (await editFreeNote(owner, 'note', label, () => S.touch(), PLAN_NOTE_HINT)) nav.refresh(); } },
    h('span', { class: 'note-label', text: label }), h('span', { class: 'note-text', text: owner.note }));
}

const EQUIP_HINT = 'e.g. Weight belt, dip belt, wrist wraps';
function equipNote(w) {
  if (!w.equipment) return null;
  return h('button', { class: 'note note-equip', 'aria-label': 'Edit equipment', onclick: async () => { if (await editFreeNote(w, 'equipment', 'Equipment', () => S.touch(), EQUIP_HINT)) nav.refresh(); } },
    h('span', { class: 'note-label', text: 'Equipment' }), h('span', { class: 'note-text', text: w.equipment }));
}

async function newRoutine() {
  const v = await formDialog({
    title: 'New programme',
    message: 'Weeks and workouts are created blank so you can rename and fill them in. Use 0 to start empty.',
    fields: [
      { key: 'name', label: 'Programme name', placeholder: 'e.g. Strength block', capitalize: 'words' },
      { key: 'weeks', label: 'Weeks', type: 'number', value: '4', inputmode: 'numeric', min: 0, max: 52 },
      { key: 'per', label: 'Workouts per week', type: 'number', value: '5', inputmode: 'numeric', min: 0, max: 14 },
    ],
    ok: 'Create',
    validate: (x) => (!x.name.trim() ? 'Give the programme a name.' : null),
  });
  if (!v) return;
  const weeks = Math.max(0, Math.min(52, parseInt(v.weeks, 10) || 0));
  const per = Math.max(0, Math.min(14, parseInt(v.per, 10) || 0));
  const r = S.addRoutine(v.name, { weeks, perWeek: per });
  nav.refresh();
  nav.push(routineView, { routineId: r.id });
}

async function routineMenu(r, thenPop = false) {
  const v = await choiceSheet({
    title: r.name,
    options: [
      { label: 'Rename', value: 'rename' },
      { label: 'Move to folder', value: 'move', sub: S.folderById(r.folderId)?.name || 'Not in a folder' },
      { label: r.hidden ? 'Unhide programme' : 'Hide programme', value: 'hide', sub: r.hidden ? 'Show it in the list again' : 'Keeps everything, just out of the list' },
      { label: 'Duplicate programme', value: 'dup', sub: 'Copies every week and workout. History starts fresh.' },
      { label: 'Export programme', value: 'export', sub: 'Save or send the plan as a file. No logs included.' },
      { label: 'Delete programme', value: 'del', danger: true },
    ],
  });
  if (v === 'rename') {
    const x = await formDialog({ title: 'Rename programme', fields: [{ key: 'name', label: 'Programme name', value: r.name, capitalize: 'words' }], validate: (f) => (!f.name.trim() ? 'Name can’t be empty.' : null) });
    if (x) { S.renameRoutine(r.id, x.name); nav.refresh(); }
  } else if (v === 'move') {
    await moveToFolder(r);
    if (thenPop) nav.refresh();
  } else if (v === 'hide') {
    S.setRoutineHidden(r.id, !r.hidden);
    if (r.hidden) toast('Programme hidden. “Show hidden” at the bottom of Programmes brings it back.');
    if (thenPop) nav.pop(); else nav.refresh();
  } else if (v === 'export') {
    await exportProgramme(r);
  } else if (v === 'dup') {
    S.duplicateRoutine(r.id);
    toast('Programme duplicated');
    nav.refresh();
  } else if (v === 'del') {
    const ok = await confirmDialog({ title: `Delete “${r.name}”?`, message: 'The plan is removed. Workouts you have already logged stay in your history and charts.', ok: 'Delete programme', danger: true });
    if (!ok) return;
    S.deleteRoutine(r.id);
    if (thenPop) nav.pop(); else nav.refresh();
  }
}

// ---- Routine: weeks ------------------------------------------------------------------------
export function routineView({ routineId }) {
  const r = S.routineById(routineId);
  if (!r) return notFound('Programme');
  const content = h('div', { class: 'page' });
  content.append(h('button', { type: 'button', class: 'goal-box' + (r.goal ? '' : ' is-empty'), 'aria-label': 'Edit programme goals', onclick: async () => {
    const v = await formDialog({ title: 'Programme goals', message: 'One sentence on what this programme is for.', ok: 'Save', fields: [{ key: 'goal', label: 'Goal', value: r.goal || '', multiline: true, rows: 3, placeholder: 'e.g. Build strength in the big lifts while adding size to the upper body.' }] });
    if (v) { S.setRoutineGoal(r.id, v.goal); nav.refresh(); }
  } }, h('span', { class: 'goal-label', text: 'Programme goals' }), h('span', { class: 'goal-text', text: r.goal || 'Tap to add a sentence describing this programme' })));
  if (!r.weeks.length) content.append(emptyState('No weeks yet', 'Add a week, then add workouts to it.'));
  else {
    content.append(h('div', { class: 'list' }, r.weeks.map((wk) => {
      const p = weekProgress(wk);
      return h('div', { class: 'row-card' },
        h('button', { class: 'row-main row-btn', onclick: () => nav.push(weekView, { routineId, weekId: wk.id }) },
          h('span', { class: 'row-title', text: wk.name }),
          h('span', { class: 'row-sub', text: `${plural(p.total, 'workout')}${p.total ? ` · ${p.done} done` : ''}` })),
        iconBtn('more', `Options for ${wk.name}`, () => weekMenu(r, wk)));
    })));
  }
  content.append(h('button', { class: 'btn btn-block btn-ghost', onclick: () => addWeek(r) }, icon('plus', 18), h('span', { text: 'Add week' })));
  return { title: r.name, subtitle: plural(r.weeks.length, 'week'), actions: [iconBtn('more', 'Programme options', () => routineMenu(r, true))], content };
}

async function addWeek(r) {
  let copyFrom = null;
  if (r.weeks.length) {
    const last = r.weeks[r.weeks.length - 1];
    const v = await choiceSheet({
      title: 'Add week',
      options: [
        { label: `Copy ${last.name}`, sub: 'Same workouts, exercises and planned sets. Workout history stays linked.', value: 'copy' },
        { label: 'Blank week', value: 'blank' },
      ],
    });
    if (!v) return;
    if (v === 'copy') copyFrom = last.id;
  }
  const wk = S.addWeek(r.id, { copyFromWeekId: copyFrom });
  nav.refresh();
  nav.push(weekView, { routineId: r.id, weekId: wk.id });
}

async function weekMenu(r, wk) {
  const i = r.weeks.indexOf(wk);
  const v = await choiceSheet({
    title: wk.name,
    options: [
      { label: 'Rename', value: 'rename' },
      { label: wk.note ? 'Edit week notes' : 'Add week notes', value: 'note', sub: 'How to approach this week' },
      { label: 'Duplicate week', value: 'dup' },
      ...(r.weeks.length > 1 ? [{ label: 'Reorder weeks', value: 'reorder', sub: 'Drag them into a new order' }] : []),
      { label: 'Delete week', value: 'del', danger: true },
    ],
  });
  if (v === 'note') { if (await editFreeNote(wk, 'note', 'Week Notes', () => S.touch(), PLAN_NOTE_HINT)) nav.refresh(); return; }
  if (v === 'rename') {
    const x = await formDialog({ title: 'Rename week', fields: [{ key: 'name', label: 'Week name', value: wk.name, capitalize: 'words' }], validate: (f) => (!f.name.trim() ? 'Name can’t be empty.' : null) });
    if (x) { S.renameWeek(r.id, wk.id, x.name); nav.refresh(); }
  } else if (v === 'dup') { S.duplicateWeek(r.id, wk.id); nav.refresh(); }
  else if (v === 'reorder') {
    openReorder({
      title: 'Reorder Weeks', subtitle: r.name,
      rows: () => r.weeks.map((x) => ({ id: x.id, name: x.name, sub: plural(x.workouts.length, 'workout') })),
      apply: (ids) => S.reorderList(r.weeks, ids),
    });
  }
  else if (v === 'del') {
    if (await confirmDialog({ title: `Delete ${wk.name}?`, message: 'Its workouts and planned sets are removed. Anything you logged stays in your history.', ok: 'Delete week', danger: true })) {
      S.deleteWeek(r.id, wk.id);
      nav.refresh();
    }
  }
}

// ---- Week: workouts -----------------------------------------------------------------------
export function weekView({ routineId, weekId }) {
  const r = S.routineById(routineId);
  const wk = S.weekById(routineId, weekId);
  if (!r || !wk) return notFound('Week');
  const content = h('div', { class: 'page' });
  const wn = planNote(wk, 'Week Notes');
  if (wn) content.append(wn);
  if (!wk.workouts.length) content.append(emptyState('No workouts in this week', 'Add the workouts you’ll do, then fill each with exercises.'));
  else {
    content.append(h('div', { class: 'list' }, wk.workouts.map((w) => {
      const st = S.statusOfWorkout(w.id);
      const sets = w.items.reduce((n, it) => n + it.sets.length, 0);
      return h('div', { class: `row-card wk wk-${w.color ?? 0}` },
        h('button', { class: 'row-main row-btn', onclick: () => nav.push(workoutView, { routineId, weekId, workoutId: w.id }) },
          h('span', { class: 'row-title' }, h('span', { class: 'wk-dot' }), h('span', { text: w.name }), w.deload ? h('span', { class: 'tag-deload', text: 'Deload' }) : null),
          h('span', { class: 'row-sub', text: w.items.length ? `${plural(w.items.length, 'exercise')} · ${plural(sets, 'set')}` : 'No exercises yet' })),
        st.active ? h('span', { class: 'status status-live', text: 'In progress' })
          : st.done ? h('span', { class: 'status status-done' }, icon('check', 14), h('span', { text: fmtDate(st.done.startedAt) })) : null,
        iconBtn('more', `Options for ${w.name}`, () => workoutMenu(r, wk, w)));
    })));
  }
  content.append(h('button', { class: 'btn btn-block btn-ghost', onclick: () => addWorkout(r, wk) }, icon('plus', 18), h('span', { text: 'Add workout' })));
  return {
    title: wk.name, subtitle: r.name,
    actions: [iconBtn('more', 'Week options', () => weekMenu(r, wk).then(() => { if (!S.weekById(routineId, weekId)) nav.pop(); }))],
    content,
  };
}

async function addWorkout(r, wk) {
  const v = await formDialog({
    title: 'Add workout',
    fields: [{ key: 'name', label: 'Workout name', value: 'Workout ' + (wk.workouts.length + 1), capitalize: 'words' }],
    checks: [],
    validate: (f) => (!f.name.trim() ? 'Give the workout a name.' : null),
  });
  if (!v) return;
  const w = S.addWorkout(r.id, wk.id, v.name);
  nav.refresh();
  nav.push(workoutView, { routineId: r.id, weekId: wk.id, workoutId: w.id });
}

async function workoutMenu(r, wk, w) {
  const i = wk.workouts.indexOf(w);
  const links = S.linkCandidates(w.id);
  const v = await choiceSheet({
    title: w.name,
    options: [
      { label: 'Rename', value: 'rename' },
      { label: w.note ? 'Edit workout notes' : 'Add workout notes', value: 'note', sub: 'How to run it, rest times' },
      { label: w.equipment ? 'Edit equipment' : 'Add equipment', value: 'equip', sub: 'What to bring for this workout' },
      { label: 'Colour', value: 'color', sub: WORKOUT_COLORS[w.color ?? 0] },
      w.deload
        ? { label: 'Remove deload', value: 'deload', sub: 'Make this a normal workout again' }
        : { label: 'Mark as deload workout', value: 'deload', sub: 'Suggests 60% of your 1RM. Left out of 1RM and charts' },
      { label: 'Duplicate', value: 'dup', sub: 'A separate workout with its own history' },
      ...(links.length ? [{ label: 'Share history with another workout…', value: 'link', sub: 'Previous values and history carry over between them' }] : []),
      ...(wk.workouts.length > 1 ? [{ label: 'Reorder workouts', value: 'reorder', sub: 'Drag them into a new order' }] : []),
      { label: 'Delete workout', value: 'del', danger: true },
    ],
  });
  if (v === 'equip') { if (await editFreeNote(w, 'equipment', 'Equipment', () => S.touch(), EQUIP_HINT)) nav.refresh(); return; }
  if (v === 'note') { if (await editFreeNote(w, 'note', 'Workout Notes', () => S.touch(), PLAN_NOTE_HINT)) nav.refresh(); return; }
  if (v === 'rename') {
    const multi = r.weeks.some((x) => x !== wk && x.workouts.some((o) => o.slotId === w.slotId));
    const x = await formDialog({
      title: 'Rename workout',
      fields: [{ key: 'name', label: 'Workout name', value: w.name, capitalize: 'words' }],
      checks: multi ? [{ key: 'all', label: 'Rename it in every week too', checked: true }] : [],
      validate: (f) => (!f.name.trim() ? 'Name can’t be empty.' : null),
    });
    if (x) { S.renameWorkout(r.id, w.id, x.name, !!x.all); nav.refresh(); }
  } else if (v === 'deload') { S.setWorkoutDeload(w.id, !w.deload); toast(w.deload ? 'Marked as deload' : 'Deload removed'); nav.refresh();
  } else if (v === 'color') {
    const c = await colorSheet(w.color ?? 0, WORKOUT_COLORS);
    if (c != null) { S.setWorkoutColor(r.id, w.id, c); nav.refresh(); }
  } else if (v === 'dup') { S.duplicateWorkout(r.id, wk.id, w.id); nav.refresh(); }
  else if (v === 'link') {
    const pick = await choiceSheet({
      title: 'Share history with…',
      message: `“${w.name}” will use the same history and previous values as the one you pick.`,
      options: links.map((l) => ({ label: l.name, sub: l.week, value: l.slotId })),
    });
    if (pick) { S.linkWorkoutSlot(w.id, pick); toast('History linked'); nav.refresh(); }
  } else if (v === 'reorder') {
    openReorder({
      title: 'Reorder Workouts', subtitle: `${wk.name} · ${r.name}`,
      rows: () => wk.workouts.map((x) => ({ id: x.id, name: x.name, color: x.color ?? 0, deload: x.deload })),
      apply: (ids) => S.reorderList(wk.workouts, ids),
    });
  }
  else if (v === 'del') {
    if (await confirmDialog({ title: `Delete ${w.name}?`, message: 'The plan is removed. Logs you already saved stay in your history.', ok: 'Delete workout', danger: true })) {
      S.deleteWorkout(r.id, wk.id, w.id);
      nav.refresh();
    }
  }
}

// ---- Workout: exercises and planned sets -------------------------------------------------------
export function workoutView({ routineId, weekId, workoutId }) {
  const loc = S.locateWorkout(workoutId);
  if (!loc) return notFound('Workout');
  const { routine, week, workout } = loc;
  const st = S.statusOfWorkout(workout.id);
  const content = h('div', { class: 'page' }, modeBanner('plan', 'Planning', 'Set up exercises and target sets. Nothing here is logged until you start the workout.'));
  if (workout.deload) content.append(h('div', { class: 'deload-banner' }, h('span', { class: 'tag-deload', text: 'Deload' }), h('span', { text: 'Starting this workout suggests 60% of your best 1RM for each exercise. It won’t count towards 1RM or exercise charts.' })));

  const eqn = equipNote(workout);
  if (eqn) content.append(eqn);
  const won = planNote(workout, 'Workout Notes');
  if (won) content.append(won);
  if (!workout.items.length) content.append(emptyState('No exercises yet', 'Add the exercises for this workout, then set the sets, reps and any target weight.'));
  workout.items.forEach((item, i) => content.append(itemCard(workout, item, i)));
  content.append(h('button', { class: 'btn btn-block btn-ghost', onclick: async () => {
    const id = await pickMovement();
    if (id) { workout.items.push(S.mkItem(id)); S.touch(); nav.refresh(); }
  } }, icon('plus', 18), h('span', { text: 'Add exercise' })));

  const bar = [];
  bar.push(h('button', {
    class: 'btn btn-primary btn-lg grow', text: st.active ? 'Resume workout' : 'Start workout',
    disabled: !workout.items.length && !st.active, onclick: () => startWorkout(workout.id),
  }));
  if (st.done && !st.active) bar.push(h('button', { class: 'btn btn-lg', text: `Last log · ${fmtDate(st.done.startedAt)}`, onclick: () => nav.push(sessionView, { sessionId: st.done.id }) }));

  return {
    title: workout.name, subtitle: `${routine.name} · ${week.name}`, color: workout.color ?? 0, mode: 'plan',
    actions: [iconBtn('more', 'Workout options', () => workoutMenu(routine, week, workout))],
    content, footer: h('div', { class: 'footer-bar' }, bar),
  };
}

function itemCard(workout, item, index) {
  const ex = S.exerciseById(item.exerciseId);
  let n = 0;
  const rows = item.sets.map((set, i) => {
    const label = set.type === 'normal' ? String(++n) : typeInfo(set.type).short;
    return [h('div', { class: 'srow srow-plan' },
      h('button', { class: 'pill pill-' + set.type, 'aria-label': `Set ${label}, ${typeInfo(set.type).label}. Change type`, text: label, onclick: () => planSetType(item, set) }),
      h('input', { class: 'num', type: 'text', inputmode: 'text', autocomplete: 'off', placeholder: set.type === 'hold' ? 'seconds' : 'reps', 'aria-label': set.type === 'hold' ? 'Target seconds' : 'Target reps', value: set.reps ?? '', oninput: (e) => { set.reps = e.target.value.trim(); S.touch(); } }),
      h('input', { class: 'num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'kg', 'aria-label': 'Target weight in kilograms', value: set.weight ?? '', oninput: (e) => { set.weight = e.target.value.trim() === '' ? null : parseNum(e.target.value); S.touch(); } }),
      h('input', { class: 'num', type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '3', placeholder: 'RIR', 'aria-label': 'Target reps in reserve', value: set.rir ?? '', oninput: (e) => { const v = e.target.value.trim(); if (v) set.rir = v; else delete set.rir; S.touch(); } }),
      iconBtn('x', 'Remove set', () => { item.sets = item.sets.filter((x) => x !== set); S.touch(); nav.refresh(); }, 'icon-btn-sm')),
    setRestNote(set.rest, () => planSetRest(item, set))];
  }).flat();
  return h('section', { class: `card entry entry-plan wk wk-${workout.color ?? 0}` },
    h('div', { class: 'entry-head' },
      h('span', { class: 'art-tile art-sm', 'aria-hidden': 'true' }, exerciseArt(ex?.name || '', 28)),
      h('button', { class: 'entry-name', text: ex?.name || 'Deleted exercise', onclick: () => itemMenu(workout, item, index) }),
      iconBtn('more', 'Exercise options', () => itemMenu(workout, item, index))),
    restChip(restChipText(item.rest), () => editItemRest(item)),
    notesList(item, () => S.touch(), () => nav.refresh()),
    h('div', { class: 'sets' },
      h('div', { class: 'srow srow-plan srow-head' }, h('span', { text: 'Set' }), h('span', { text: 'Reps' }), h('span', { text: 'Kg' }), h('span', { text: 'RIR' }), h('span', {})),
      rows),
    h('button', { class: 'btn btn-block btn-ghost btn-add', text: '+ Add set', onclick: () => {
      const last = item.sets[item.sets.length - 1];
      item.sets.push(S.mkSet({ type: last?.type || 'normal', reps: last?.reps ?? '', weight: last?.weight ?? null, ...(last?.rir ? { rir: last.rir } : {}), ...(last?.rest != null ? { rest: last.rest } : {}) }));
      S.touch(); nav.refresh();
    } }));
}

async function planSetType(item, set) {
  const v = await choiceSheet({ title: 'Set type', options: [
    ...SET_TYPES.map((t) => ({ label: t.label, sub: t.hint, value: t.id, selected: set.type === t.id })),
    { label: 'Rest timer after this set', sub: set.rest != null ? restText(set.rest) : 'Not a set type. Sets a rest time for this set only.', value: '__rest', accent: true, icon: 'timer' },
  ] });
  if (v === '__rest') await planSetRest(item, set);
  else if (v) { set.type = v; S.touch(); nav.refresh(); }
}

/** The little line under a set that has its own rest time. */
export const setRestNote = (sec, onclick) => {
  if (sec == null) return null;
  const text = sec === 0 ? 'No rest timer after this set' : `Rest ${restText(sec)} after this set`;
  return h('button', { class: 'set-rest', 'aria-label': text + '. Change', onclick }, icon('timer', 13), h('span', { text }));
};
async function planSetRest(item, set) {
  const r = await pickRest({ title: 'Rest after this set', current: set.rest, inherit: item.rest });
  if (r) { if (r.sec == null) delete set.rest; else set.rest = r.sec; S.touch(); nav.refresh(); }
}

const restChip = (text, onclick) => (text ? h('button', { class: 'rest-chip', 'aria-label': text + '. Change', onclick }, icon('timer', 14), h('span', { text })) : null);
async function editItemRest(item) {
  const r = await pickRest({ title: 'Rest timer for this exercise', current: item.rest });
  if (!r) return;
  if (r.sec == null) delete item.rest; else item.rest = r.sec;
  S.touch(); nav.refresh();
}

async function itemMenu(workout, item, index) {
  const ex = S.exerciseById(item.exerciseId);
  const v = await choiceSheet({
    title: ex?.name || 'Exercise',
    options: [
      ...(canAddNote(item) ? [{ label: 'Add note', value: 'note', sub: 'Lifting cues or a general note' }] : []),
      { label: 'History in this workout', value: 'history' },
      { label: 'Rest timer', value: 'rest', sub: item.rest != null ? restText(item.rest) : 'Optional, starts when you tick a set' },
      { label: 'Replace exercise', value: 'replace' },
      ...(workout.items.length > 1 ? [{ label: 'Reorder exercises', value: 'reorder', sub: 'Drag them into a new order' }] : []),
      { label: 'Remove from workout', value: 'remove', danger: true },
    ],
  });
  if (v === 'note') await addNote(item, () => S.touch(), () => nav.refresh());
  else if (v === 'history') nav.push(movementHistoryView, { exerciseId: item.exerciseId, slotId: workout.slotId });
  else if (v === 'rest') await editItemRest(item);
  else if (v === 'replace') {
    const id = await pickMovement({ title: 'Replace with' });
    if (id) { item.exerciseId = id; S.touch(); nav.refresh(); }
  } else if (v === 'reorder') {
    openReorder({
      title: 'Reorder Exercises', subtitle: workout.name,
      rows: () => workout.items.map((x) => ({ id: x.id, name: S.exerciseName(x.exerciseId), art: S.exerciseName(x.exerciseId), sub: plural(x.sets.length, 'set') })),
      apply: (ids) => S.reorderList(workout.items, ids),
    });
  }
  else if (v === 'remove') {
    workout.items = workout.items.filter((x) => x !== item);
    S.touch(); nav.refresh();
  }
}
