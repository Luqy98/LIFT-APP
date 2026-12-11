// Bulletin > Logged: weight, waist and other body measurements, with the waist rule's status badge.
import { h, icon, formDialog, confirmDialog, choiceSheet, segmented, card, toast, emptyState } from './ui.js';
import * as S from './store.js';
import * as nav from './nav.js';
import { fmtDate, fmtSign, parseNum } from './calc.js';
import { lineChart, dataTable } from './charts.js';
import * as L from './log-calc.js';
import { openReorder } from './views-reorder.js';

const KEY = 'lift-log-tab';
let tab = 'weight';
try { const t = localStorage.getItem(KEY); if (['weight', 'waist', 'body'].includes(t)) tab = t; } catch { /* ignore */ }
let showAllWeeks = false;
let noteOpen = false;

const kg = (n) => (n == null ? '–' : `${L.round1(n)} kg`);
// Measurements are stored in cm. Each part (and the waist) can be shown and entered in cm or inches; U() converts both ways.
const IN = 2.54;
const trim = (x, d) => String(Number(x.toFixed(d)));
function U(key) {
  const log = S.logData();
  const u = (log.units && log.units[key]) || log.unit || 'cm';
  const inch = u === 'in', dp = inch ? 2 : 1;
  const to = (c) => (inch ? c / IN : c);
  const from = (x) => (inch ? x * IN : x);
  const n = (c) => (c == null ? '–' : trim(to(c), dp));
  return { u, inch, to, from, n, v: (c) => (c == null ? '–' : `${n(c)} ${u}`), d: (c) => fmtSign(to(c), dp), fmtY: (y) => trim(y, dp) };
}
const day = (key) => fmtDate(L.parseDay(key).toISOString());
const today = () => L.dayKey();

// ---- Readings dialog: a date plus 3 readings for each group ------------------------------------
async function readingsDialog({ title, groups, initial = {}, lo, hi, un, date = today() }) {
  const fields = [{ key: 'date', label: 'Date', type: 'date', value: initial.date || date, max: today() }];
  for (const g of groups) for (let i = 0; i < 3; i++) {
    fields.push({ key: `${g.key}${i}`, label: `${g.label} · reading ${i + 1}`, inputmode: 'decimal', value: initial[g.key]?.[i] != null ? un.n(initial[g.key][i]) : '', placeholder: un.u, hint: i === 0 ? g.hint : undefined });
  }
  const out = await formDialog({
    title, ok: 'Save', fields, pinFields: 1,
    message: `Take 3 readings in ${un.inch ? 'inches' : 'centimetres'}. You can leave a reading blank if you only took 1 or 2; the app uses the average.`,
    validate: (v) => {
      if (!L.DAY_RE.test(v.date || '')) return 'Pick a date.';
      for (const g of groups) {
        const r = [0, 1, 2].map((i) => parseNum(v[`${g.key}${i}`])).filter((x) => x != null);
        if (!r.length) return `Enter at least one reading for ${g.label.toLowerCase()}.`;
        if (r.some((x) => un.from(x) < lo || un.from(x) > hi)) return `Readings for ${g.label.toLowerCase()} should be between ${un.n(lo)} and ${un.n(hi)} ${un.u}.`;
      }
      return null;
    },
  });
  if (!out) return null;
  const res = { date: out.date };
  for (const g of groups) res[g.key] = [0, 1, 2].map((i) => parseNum(out[`${g.key}${i}`])).filter((x) => x != null).map(un.from);
  return res;
}

async function entryMenu(label, onEdit, onDelete) {
  const c = await choiceSheet({ title: label, options: [{ label: 'Edit', value: 'edit' }, { label: 'Delete', value: 'del', danger: true }] });
  if (c === 'edit') await onEdit();
  else if (c === 'del') {
    if (await confirmDialog({ title: 'Delete this entry?', message: label, ok: 'Delete', danger: true })) { onDelete(); toast('Entry deleted'); nav.refresh(); }
  }
}

// ---- Pinned notes -------------------------------------------------------------------------------
function noteCard(which) {
  const text = S.logData().notes[which] || L.NOTE_DEFAULTS[which];
  const body = h('div', { class: 'log-note-body' }, text.split('\n').map((ln) => {
    if (!ln.trim()) return h('div', { class: 'ns' });
    if (/^\s*[•\-*]\s/.test(ln)) return h('div', { class: 'nb', text: '• ' + ln.replace(/^\s*[•\-*]\s/, '') });
    return h('div', { class: ln.length <= 28 && !/[.:]$/.test(ln.trim()) ? 'nh' : '', text: ln });
  }));
  const det = h('details', { class: 'card log-note', open: noteOpen, ontoggle: () => { noteOpen = det.open; } },
    h('summary', {}, h('span', {}, h('span', { text: 'Notes' }), h('span', { class: 'log-hint', text: ' · Tap to read' })),
      h('button', { class: 'log-icon', type: 'button', 'aria-label': 'Edit notes', onclick: async (e) => {
        e.preventDefault(); e.stopPropagation();
        const x = await formDialog({ title: 'Edit notes', ok: 'Save', fields: [{ key: 'text', label: 'Notes', value: text, multiline: true, rows: 12 }] });
        if (x) { S.setLogNote(which, x.text); nav.refresh(); }
      } }, icon('pencil', 18))),
    body);
  return det;
}

// Quiet building blocks: a soft "+ Add" pill, plain text links, and hairline-divided rows (no boxes).
const addBtn = (label, onclick) => h('button', { class: 'log-add', type: 'button', onclick }, icon('plus', 16), h('span', { text: label }));
const link = (label, onclick, aria) => h('button', { class: 'log-link', type: 'button', onclick, 'aria-label': aria || label, text: label });
// An option you can tap to change (baseline, target): accent coloured with a small pencil, so it reads as editable.
const opt = (label, onclick, aria) => h('button', { class: 'log-link is-opt', type: 'button', onclick, 'aria-label': aria || label }, h('span', { text: label }), icon('pencil', 14));
const logRow = (main, side, onclick, sub, subSide) => {
  const kids = [h('span', { class: 'log-row-main' }, h('span', { text: main }), sub ? h('small', { text: sub }) : null),
    h('span', { class: 'log-row-side' }, h('span', { text: side }), subSide ? h('small', { text: subSide }) : null)];
  return onclick ? h('button', { class: 'log-row', type: 'button', onclick }, ...kids) : h('div', { class: 'log-row' }, ...kids);
};

const legend = (items) => h('div', { class: 'log-legend' }, items.map(([label, cls]) => h('span', {}, h('i', { class: cls || '' }), label)));
const pt = (e, y, detail, fmtY = (v) => String(L.round1(v))) => ({ t: L.parseDay(e.date).getTime(), y, title: fmtY(y), detail: `${day(e.date)}${detail ? ' · ' + detail : ''}` });

// ---- Weight tab -----------------------------------------------------------------------------------
async function addWeight(entry = null) {
  const v = await formDialog({
    title: entry ? 'Edit weigh-in' : 'Add weigh-in', ok: 'Save',
    message: 'One weigh-in a day. A second one on the same date replaces the first.',
    fields: [
      { key: 'date', label: 'Date', type: 'date', value: entry?.date || today(), max: today() },
      { key: 'kg', label: 'Weight (kg)', inputmode: 'decimal', value: entry?.kg ?? '', placeholder: 'e.g. 64.2' },
    ],
    validate: (x) => { const n = parseNum(x.kg); return !L.DAY_RE.test(x.date || '') ? 'Pick a date.' : n == null || n < 20 || n > 400 ? 'Enter your weight in kg.' : null; },
  });
  if (!v) return;
  S.saveWeight(v.date, parseNum(v.kg), entry?.id || null);
  toast('Weigh-in saved'); nav.refresh();
}

/** Setting the first baseline just asks to confirm; changing a locked one asks "are you sure" first and then for the new value. */
async function setWeightBaseline() {
  const log = S.logData();
  const b = L.baselineWeightFrom(log.weight);
  if (log.baseW) {
    const sure = await confirmDialog({
      title: 'Change the baseline?',
      message: `Are you sure you want to change the baseline weight? It is ${kg(log.baseW.kg)} (locked ${day(log.baseW.date)}). Every allowance and status badge is measured from it, so changing it moves them all.`,
      ok: 'Yes, change it', danger: true,
    });
    if (!sure) return;
    const v = await formDialog({
      title: 'New baseline weight', ok: 'Lock baseline',
      message: b ? `Filled in with the average of your last ${b.n} ${b.n === 1 ? 'weigh-in' : 'weigh-ins'}. Change it if you want a different number.` : undefined,
      fields: [{ key: 'kg', label: 'Baseline weight (kg)', inputmode: 'decimal', value: b ? L.round1(b.kg) : log.baseW.kg }],
      validate: (x) => { const n = parseNum(x.kg); return n == null || n < 20 || n > 400 ? 'Enter a weight in kg.' : null; },
    });
    if (!v) return;
    S.setBaseWeight(parseNum(v.kg), b?.date || today()); toast('Baseline weight changed and locked'); nav.refresh();
    return;
  }
  if (!b) { toast('Add a weigh-in first'); return; }
  const ok = await confirmDialog({
    title: 'Set baseline weight?',
    message: `Your baseline will be ${kg(b.kg)}, the average of your last ${b.n} ${b.n === 1 ? 'weigh-in' : 'weigh-ins'} up to ${day(b.date)}. It will be locked; changing it later asks you to confirm.`,
    ok: 'Lock baseline',
  });
  if (!ok) return;
  S.setBaseWeight(b.kg, b.date); toast('Baseline weight locked'); nav.refresh();
}

async function setTarget() {
  const v = await formDialog({
    title: 'Target weight', ok: 'Save',
    message: 'The bulk-end weight. It is the line on the weight chart, and when your weekly average reaches it the waist badges turn red (end the bulk).',
    fields: [{ key: 'kg', label: 'Target weight (kg)', inputmode: 'decimal', value: S.logData().targetKg }],
    validate: (x) => { const n = parseNum(x.kg); return n == null || n < 20 || n > 400 ? 'Enter a weight in kg.' : null; },
  });
  if (!v) return;
  S.setTargetKg(parseNum(v.kg)); toast('Target weight saved'); nav.refresh();
}

function weightTab() {
  const log = S.logData();
  const weeks = L.weeklyWeights(log.weight);
  const cur = L.currentWeek(weeks);
  const base = log.baseW;
  const out = [];
  const tiles = h('div', { class: 'tiles tiles-2' },
    h('div', { class: 'tile' }, h('div', { class: 'tile-label', text: cur?.isCurrent === false ? 'Latest week average' : 'This week average' }),
      h('div', { class: 'tile-value' }, h('span', { class: 'tile-num', text: cur ? L.round1(cur.avg).toFixed(1) : '–' }), ' ', h('span', { class: 'tile-unit', text: 'kg' })),
      h('div', { class: 'tile-sub', text: cur ? (cur.change == null ? `${cur.n} ${cur.n === 1 ? 'weigh-in' : 'weigh-ins'}` : `${fmtSign(cur.change)} kg vs last week`) : 'No weigh-ins yet' })),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label', text: 'Baseline' }),
      h('div', { class: 'tile-value' }, h('span', { class: 'tile-num', text: base ? L.round1(base.kg).toFixed(1) : '–' }), ' ', h('span', { class: 'tile-unit', text: base ? 'kg' : '' })),
      h('div', { class: 'tile-sub', text: base ? `Locked ${day(base.date)}${cur ? ` · ${fmtSign(cur.avg - base.kg)} kg since` : ''}` : 'Not set yet' })));
  out.push(tiles);
  out.push(h('div', { class: 'log-bar' }, addBtn('Add weigh-in', () => addWeight()),
    h('div', { class: 'log-links' }, opt(base ? 'Change baseline' : 'Set baseline', setWeightBaseline), opt(`Target ${L.round1(log.targetKg)} kg`, setTarget, 'Change target weight'))));

  if (!log.weight.length) { out.push(emptyState('No weigh-ins yet', 'Weigh in each morning and your weekly average appears here.')); return out; }

  const pts = weeks.map((w, i) => ({ t: w.key, y: w.avg, title: `${L.round1(w.avg)} kg`, detail: `Week of ${fmtDate(w.start.toISOString())} · ${w.n} ${w.n === 1 ? 'weigh-in' : 'weigh-ins'}${i ? ' · ' + fmtSign(w.avg - weeks[i - 1].avg) + ' kg' : ''}` }));
  const baseLine = base && pts.length > 1 ? [{ points: [{ t: pts[0].t, y: base.kg }, { t: pts[pts.length - 1].t, y: base.kg }], cls: 'x-base' }] : [];
  out.push(card('Weekly Average', lineChart({ points: pts, unit: ' kg', label: 'Weekly average weight', target: log.targetKg, targetNote: ' (end of bulk)', extra: baseLine }),
    baseLine.length ? legend([['Weekly average'], ['Baseline', 'x-base'], ['Target', 'x-limit']]) : null,
    dataTable(['Week of', 'Average (kg)'], weeks.map((w) => [fmtDate(w.start.toISOString()), String(L.round1(w.avg))]))));

  const rows = [...weeks].reverse();
  const shown = showAllWeeks ? rows : rows.slice(0, 8);
  out.push(card('Weeks', h('div', { class: 'log-rows' }, shown.map((w) => {
    const prev = weeks[weeks.indexOf(w) - 1];
    return logRow(`Week of ${fmtDate(w.start.toISOString())}`, kg(w.avg), null, `${w.n} ${w.n === 1 ? 'weigh-in' : 'weigh-ins'}`, prev ? `${fmtSign(w.avg - prev.avg)} kg` : '');
  })), rows.length > 8 ? h('button', { class: 'log-more', onclick: () => { showAllWeeks = !showAllWeeks; nav.refresh(); }, text: showAllWeeks ? 'Show fewer weeks' : `Show all ${rows.length} weeks` }) : null));

  const daily = [...log.weight].reverse();
  out.push(h('details', { class: 'card' }, h('summary', { text: `Daily Weigh-Ins (${daily.length})`, class: 'card-title log-sum' }),
    h('div', { class: 'log-rows log-gap' }, daily.map((e) => logRow(day(e.date), kg(e.kg), () => entryMenu(`${day(e.date)} · ${kg(e.kg)}`, () => addWeight(e), () => S.deleteWeight(e.id)))))));
  return out;
}

// ---- Waist tab --------------------------------------------------------------------------------------
async function pickUnit(key, name) {
  const cur = key ? U(key).u : null;
  const c = await choiceSheet({
    title: key ? `${name} Units` : 'Units For Every Measurement',
    message: key ? 'Your readings are kept as they are; only how they are shown and entered changes.' : 'This sets the waist and every body part at once. You can still change any one of them afterwards.',
    options: [{ label: 'Centimetres (cm)', value: 'cm', selected: cur === 'cm' }, { label: 'Inches (in)', value: 'in', selected: cur === 'in' }],
  });
  if (!c) return;
  S.setUnit(key, c); nav.refresh();
}

const SITES = [{ key: 'a', label: 'Navel' }, { key: 'b', label: '5 cm below navel' }];

async function addWaist(entry = null) {
  const v = await readingsDialog({ title: entry ? 'Edit waist entry' : 'Add waist entry', groups: SITES.map((s) => ({ key: s.key, label: s.label })), initial: entry || {}, lo: 40, hi: 200, un: U('waist') });
  if (!v) return;
  S.saveWaist(v.date, v.a, v.b, entry?.id || null);
  toast('Waist entry saved'); nav.refresh();
}

async function setWaistBaseline(latest) {
  const log = S.logData();
  if (!latest) { toast('Add a waist entry first'); return; }
  const un = U('waist');
  const a = L.avg(latest.a), b = L.avg(latest.b);
  if (log.baseWaist) {
    const sure = await confirmDialog({
      title: 'Change the baseline?',
      message: `Are you sure you want to change the baseline waist? It is ${un.v(log.baseWaist.a)} at the navel and ${un.v(log.baseWaist.b)} at 5 cm below (locked ${day(log.baseWaist.date)}). Every allowance and status badge is measured from it, so changing it moves them all.`,
      ok: 'Yes, change it', danger: true,
    });
    if (!sure) return;
    const v = await formDialog({
      title: 'New baseline waist', ok: 'Lock baseline',
      message: `Filled in from your latest entry (${day(latest.date)}). Change the numbers if you want different ones.`,
      fields: [{ key: 'a', label: `Navel (${un.u})`, inputmode: 'decimal', value: un.n(a) }, { key: 'b', label: `5 cm below navel (${un.u})`, inputmode: 'decimal', value: un.n(b) }],
      validate: (x) => { const p = parseNum(x.a), q = parseNum(x.b); return p == null || q == null || un.from(p) < 40 || un.from(p) > 200 || un.from(q) < 40 || un.from(q) > 200 ? `Enter both measurements in ${un.inch ? 'inches' : 'cm'}.` : null; },
    });
    if (!v) return;
    S.setBaseWaist(un.from(parseNum(v.a)), un.from(parseNum(v.b)), latest.date); toast('Baseline waist changed and locked'); nav.refresh();
    return;
  }
  const ok = await confirmDialog({
    title: 'Set baseline waist?',
    message: `Your baseline will be ${un.v(a)} at the navel and ${un.v(b)} at 5 cm below, from ${day(latest.date)}. It will be locked; changing it later asks you to confirm.`,
    ok: 'Lock baseline',
  });
  if (!ok) return;
  S.setBaseWaist(a, b, latest.date); toast('Baseline waist locked'); nav.refresh();
}

function waistTab() {
  const log = S.logData();
  const un = U('waist');
  const weeks = L.weeklyWeights(log.weight);
  const cur = L.currentWeek(weeks);
  const latest = log.waist[log.waist.length - 1] || null;
  const bw = log.baseW, bwst = log.baseWaist;
  const out = [];
  out.push(h('div', { class: 'log-bar' }, addBtn('Add waist entry', () => addWaist()),
    h('div', { class: 'log-links' }, opt(bwst ? 'Change baseline' : 'Set baseline', () => setWaistBaseline(latest)), opt(`Units: ${un.u}`, () => pickUnit('waist', 'Waist'), 'Change waist units'))));

  const missing = [];
  if (!bwst) missing.push('a waist baseline (Set baseline above, from your latest entry)');
  if (!bw) missing.push('a weight baseline (on the Weight tab)');
  if (!cur) missing.push('a weigh-in');
  if (missing.length) out.push(h('p', { class: 'card-note', text: `For the status badges, you still need ${missing.join(', ')}.` }));
  if (bw && cur) {
    const d = cur.avg - bw.kg, al = L.allowanceFor(cur.avg, bw.kg, log.rules.kgPerCm);
    const kgs = (x) => `${x > 0 ? '+' : x < 0 ? '\u2212' : ''}${L.round1(Math.abs(x))} kg`;
    out.push(h('section', { class: 'card' },
      h('div', { class: 'tile-label', text: cur.isCurrent ? 'Weight this week' : 'Weight, latest week' }),
      h('div', { class: 'log-big is-sm', text: `${L.round1(cur.avg)} kg (${kgs(d)})` }),
      h('div', { class: 'card-note', text: `Baseline ${L.round1(bw.kg)} kg \u00b7 weekly average ${kgs(d)} from baseline, so each site is allowed up to +${un.n(al)} ${un.u} from its baseline${d <= 0 ? ' (no allowance while at or below baseline weight)' : ''}.` })));
  }
  if (!latest) { out.push(emptyState('No waist entries yet', 'Measure weekly, 3 readings at each site, and the status badges appear here.')); return out; }

  for (const site of SITES) {
    const value = L.avg(latest[site.key]);
    const st = L.siteStatus({ value, base: bwst?.[site.key], weekAvg: cur?.avg, baseKg: bw?.kg, endWeight: log.targetKg, rules: log.rules });
    const rows = [];
    rows.push(h('div', { class: 'log-part-head' },
      h('div', {}, h('div', { class: 'tile-label', text: site.label }), h('div', { class: 'log-big', text: un.v(value) })),
      h('span', { class: 'log-badge is-' + st.level, text: L.LEVEL_TEXT[st.level] })));
    if (st.growth != null) {
      const allow = st.allowance == null ? null : `Allowance +${un.n(st.allowance)} ${un.u}`;
      const over = st.over == null ? '' : st.over > L.OVER_LIMIT ? ` · ${un.n(st.over)} ${un.u} over` : ` · ${un.n(Math.max(0, -st.over))} ${un.u} spare`;
      rows.push(h('div', { class: 'card-note', text: `${un.d(st.growth)} ${un.u} vs baseline (${un.v(bwst[site.key])})${allow ? ' · ' + allow + over : ''}` }));
    }
    if (st.why) rows.push(h('div', { class: 'card-note', text: st.reason === 'growth' ? `${un.d(st.growth)} ${un.u} above baseline` : st.why }));
    // Chart: waist per entry against baseline + allowance for that entry's week.
    const pts = log.waist.map((e) => pt(e, un.to(L.avg(e[site.key])), '', un.fmtY));
    const lim = bwst && bw ? log.waist.map((e) => { const al = L.allowanceFor(L.weekAvgAt(weeks, e.date), bw.kg, log.rules.kgPerCm); return al == null ? null : { t: L.parseDay(e.date).getTime(), y: un.to(bwst[site.key] + al) }; }).filter(Boolean) : [];
    if (pts.length > 1) {
      const ex = [], keys = [['Waist']];
      if (bwst) { ex.push({ points: [{ t: pts[0].t, y: un.to(bwst[site.key]) }, { t: pts[pts.length - 1].t, y: un.to(bwst[site.key]) }], cls: 'x-base' }); keys.push(['Baseline', 'x-base']); }
      if (lim.length > 1) { ex.push({ points: lim, cls: 'x-limit' }); keys.push(['Allowance limit', 'x-limit']); }
      rows.push(lineChart({ points: pts, unit: ` ${un.u}`, label: `${site.label} waist`, extra: ex }));
      if (ex.length) rows.push(legend(keys));
    }
    out.push(h('section', { class: 'card' }, ...rows));
  }

  const list = [...log.waist].reverse();
  out.push(h('details', { class: 'card' }, h('summary', { text: `Entries (${list.length})`, class: 'card-title log-sum' }),
    h('div', { class: 'log-rows log-gap' }, list.map((e) => logRow(day(e.date), `${un.n(L.avg(e.a))} / ${un.n(L.avg(e.b))} ${un.u}`, () => entryMenu(`${day(e.date)} · ${un.v(L.avg(e.a))} / ${un.v(L.avg(e.b))}`, () => addWaist(e), () => S.deleteWaist(e.id)))))));
  return out;
}

// ---- Body tab ---------------------------------------------------------------------------------------
async function addBody(part, entry = null) {
  const groups = part.sides ? [{ key: 'a', label: 'Left' }, { key: 'b', label: 'Right' }] : [{ key: 'a', label: part.name }];
  const v = await readingsDialog({ title: `${entry ? 'Edit' : 'Add'} ${part.name}`, groups, initial: entry || {}, lo: 5, hi: 200, un: U(part.key) });
  if (!v) return;
  S.saveBody(part.key, v.date, v.a, part.sides ? v.b : null, entry?.id || null);
  toast(`${part.name} saved`); nav.refresh();
}

const openParts = new Set();
async function setPartTarget(part) {
  const un = U(part.key), cur = S.logData().targets[part.key];
  const v = await formDialog({
    title: `${part.name} Target`, ok: 'Save',
    message: `The line on the ${part.name.toLowerCase()} chart${part.sides ? ' (used for both sides)' : ''}. Leave it empty to remove the target.`,
    fields: [{ key: 'n', label: `Target (${un.u})`, inputmode: 'decimal', value: cur == null ? '' : un.to(cur) }],
    validate: (x) => { if (!String(x.n).trim()) return null; const n = parseNum(x.n); return n == null || un.from(n) < 5 || un.from(n) > 250 ? `Enter a measurement in ${un.u}.` : null; },
  });
  if (!v) return;
  const raw = String(v.n).trim();
  S.setPartTarget(part.key, raw ? un.from(parseNum(raw)) : null);
  toast(raw ? 'Target saved' : 'Target removed'); nav.refresh();
}

function partCard(part, entries, hidden) {
  const un = U(part.key);
  const last = entries[entries.length - 1], prev = entries[entries.length - 2];
  const val = (e, k) => (e && e[k] ? L.avg(e[k]) : null);
  const chg = (k) => { const v = val(last, k), p = val(prev, k); return v == null || p == null ? null : un.d(v - p); };
  const sideBig = last ? `L ${un.n(val(last, 'a'))} · R ${un.n(val(last, 'b'))} ${un.u}` : '–';
  const oneNote = last ? `Last measured ${day(last.date)}${prev ? ` · ${chg('a')}` : ''}` : 'Not measured yet';
  const sideNote = last ? `Last measured ${day(last.date)}${prev ? ` · L ${chg('a')} · R ${chg('b')}` : ''}` : 'Not measured yet';
  const target = S.logData().targets[part.key];
  const open = !hidden && openParts.has(part.key);
  const toggle = () => { if (open) openParts.delete(part.key); else openParts.add(part.key); nav.refresh(); };
  const info = [h('span', { class: 'card-title', text: part.name }),
    last ? h('div', { text: part.sides ? sideBig : un.v(val(last, 'a')), class: 'log-big is-sm' }) : null];
  const noteText = part.sides ? sideNote : oneNote;
  // The note sits under the title row so it gets the card's full width (L and R changes stay on one line).
  const note = hidden ? h('div', { class: 'card-note', text: noteText }) : h('button', { class: 'log-part-note', type: 'button', onclick: toggle, tabindex: '-1', 'aria-hidden': 'true', text: noteText });
  const head = h('div', { class: 'log-part-head' },
    hidden ? h('div', {}, ...info)
      : h('button', { class: 'log-part-toggle', type: 'button', 'aria-expanded': String(open), 'aria-label': `${part.name}, ${open ? 'collapse' : 'expand'}`, onclick: toggle },
        h('div', {}, ...info), h('span', { class: 'log-chev' + (open ? ' is-open' : '') }, icon('down', 18))),
    hidden ? link('Show', () => { S.setPartHidden(part.key, false); nav.refresh(); }, `Show ${part.name}`) : addBtn('Add', () => addBody(part)));
  const kids = [head, note];
  if (open) {
    kids.push(h('details', { class: 'log-how' }, h('summary', { text: 'How to measure' }), h('p', { text: part.how }), h('p', { text: L.BODY_EVERY })));
    if (entries.length > 1) {
      const pts = entries.map((e) => pt(e, un.to(L.avg(e.a)), part.sides ? `L ${un.n(L.avg(e.a))} · R ${un.n(L.avg(e.b || []))}` : '', un.fmtY));
      const second = part.sides ? [{ points: entries.filter((e) => e.b?.length).map((e) => ({ t: L.parseDay(e.date).getTime(), y: un.to(L.avg(e.b)) })), cls: 'x-second', dots: true }] : [];
      kids.push(lineChart({ points: pts, unit: ` ${un.u}`, label: `${part.name} over time`, height: 150, extra: second, ...(target != null ? { target: un.to(target), targetNote: '' } : {}) }));
      const lg = part.sides ? [['Left'], ['Right', 'x-second']] : [];
      if (target != null) lg.push(['Target', 'x-limit']);
      if (lg.length) kids.push(legend(lg));
    }
    if (entries.length) kids.push(h('details', { class: 'log-how' }, h('summary', { text: `History (${entries.length})` }),
      h('div', { class: 'log-rows is-small log-gap' }, [...entries].reverse().map((e) => logRow(day(e.date), part.sides ? `L ${un.n(L.avg(e.a))} · R ${un.n(L.avg(e.b || []))} ${un.u}` : un.v(L.avg(e.a)), () => entryMenu(`${part.name} · ${day(e.date)}`, () => addBody(part, e), () => S.deleteBody(e.id)))))));
    kids.push(h('div', { class: 'log-bar' }, opt(target != null ? `Target ${un.v(target)}` : 'Set target', () => setPartTarget(part), `${target != null ? 'Change' : 'Set'} ${part.name} target`), link('Hide', () => { S.setPartHidden(part.key, true); nav.refresh(); }, `Hide ${part.name}`)));
  }
  return h('section', { class: 'card' }, ...kids);
}

function bodyTab() {
  const log = S.logData();
  const of = (k) => log.body.filter((e) => e.part === k);
  const parts = L.orderedParts(log.order), vis = parts.filter((p) => !log.hidden[p.key]), hid = parts.filter((p) => log.hidden[p.key]);
  const all = ['waist', ...L.BODY_PARTS.map((p) => p.key)].map((k) => U(k).u);
  const mixed = new Set(all).size > 1;
  const out = [h('div', { class: 'log-bar' }, h('span', { class: 'card-note', text: 'Tap a part to open it' }), h('span', { class: 'log-links' },
    opt('Reorder', () => openReorder({ title: 'Reorder Body Parts', rows: () => L.orderedParts(S.logData().order).map((p) => ({ id: p.key, name: p.name })), apply: (ids) => S.setPartOrder(ids) }), 'Reorder body parts'),
    opt(`All units: ${mixed ? 'mixed' : all[0]}`, () => pickUnit(null), 'Change units for everything')))];
  out.push(...vis.map((p) => partCard(p, of(p.key), false)));
  if (!vis.length) out.push(emptyState('Everything is hidden', 'Show a body part below to track it again.'));
  if (hid.length) out.push(h('details', { class: 'card' }, h('summary', { text: `Hidden (${hid.length})`, class: 'card-title log-sum' }),
    h('div', { class: 'log-stack' }, hid.map((p) => partCard(p, of(p.key), true)))));
  return out;
}

// ---- The Logged view -------------------------------------------------------------------------------
export function logContent() {
  const body = tab === 'weight' ? weightTab() : tab === 'waist' ? waistTab() : bodyTab();
  return [
    segmented([['weight', 'Weight'], ['waist', 'Waist'], ['body', 'Body']], tab, (v) => { tab = v; try { localStorage.setItem(KEY, v); } catch { /* ignore */ } nav.refresh(); }),
    noteCard(tab),
    ...body,
  ];
}
export function logSubtitle() {
  const n = S.logData();
  return `${n.weight.length} weigh-ins · ${n.waist.length} waist entries`;
}
