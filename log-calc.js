// Body log maths: weekly average weight, the waist allowance and the status badge. No storage or screens in here.
import { weekStart } from './calc.js';

export const CM_PER_KG = 0.5;   // 1 cm of waist for every 2 kg gained
export const OVER_LIMIT = 0.005; // strict: any amount over the allowance (beyond rounding) = mini cut
export const END_ABOVE = 4;     // this far above baseline = end the bulk
export const END_WEIGHT = 70;   // kg: the default end-of-bulk weight (you can change it in the Weight tab)

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const avg = (list) => { const v = (list || []).filter((x) => Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const round1 = (n) => Math.round(n * 10) / 10;

/** Weeks (Monday to Sunday) that have weigh-ins, oldest first: [{ start: Date, key, avg, n }] */
export function weeklyWeights(entries) {
  const m = new Map();
  for (const e of entries) {
    const st = weekStart(parseDay(e.date));
    const k = st.getTime();
    if (!m.has(k)) m.set(k, { start: st, key: k, sum: 0, n: 0 });
    const w = m.get(k); w.sum += e.kg; w.n++;
  }
  return [...m.values()].sort((a, b) => a.key - b.key).map((w) => ({ start: w.start, key: w.key, avg: w.sum / w.n, n: w.n }));
}

/** The average weight that counts right now: this week's if you have weighed in, otherwise the latest week that has entries. */
export function currentWeek(weeks, today = new Date()) {
  if (!weeks.length) return null;
  const k = weekStart(today).getTime();
  const last = weeks[weeks.length - 1];
  const prev = weeks.length > 1 ? weeks[weeks.length - 2] : null;
  return { ...last, isCurrent: last.key === k, change: prev ? last.avg - prev.avg : null };
}

/** Baseline weight: the average of the 7 days up to your latest weigh-in. */
export function baselineWeightFrom(entries) {
  if (!entries.length) return null;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const end = parseDay(sorted[sorted.length - 1].date);
  const from = new Date(end); from.setDate(from.getDate() - 6);
  const win = sorted.filter((e) => parseDay(e.date) >= from);
  return { kg: avg(win.map((e) => e.kg)), date: sorted[sorted.length - 1].date, n: win.length };
}

/** The weekly average that applies on `date` (that week's, or the nearest earlier week with weigh-ins). */
export function weekAvgAt(weeks, date) {
  const k = weekStart(parseDay(date)).getTime();
  let hit = null;
  for (const w of weeks) { if (w.key <= k) hit = w; else break; }
  return hit ? hit.avg : null;
}

const L1 = (n) => Math.round(n * 10) / 10;
export const DEFAULT_RULES = { kgPerCm: 2, maxCm: 4 };   // 1 cm of waist per 2 kg gained; end the bulk at +4 cm
export const allowanceFor = (weekAvg, baseKg, kgPerCm = DEFAULT_RULES.kgPerCm) => (weekAvg == null || baseKg == null ? null : Math.max(0, (weekAvg - baseKg) / kgPerCm));

/**
 * One waist site's badge. level: 'green' | 'orange' | 'red' | 'none' (no baseline yet).
 * growth = cm above baseline; allowance = cm allowed; over = growth minus allowance.
 */
export function siteStatus({ value, base, weekAvg, baseKg, endWeight = END_WEIGHT, rules = DEFAULT_RULES }) {
  if (value == null || base == null) return { level: 'none' };
  const growth = value - base;
  const allowance = allowanceFor(weekAvg, baseKg, rules.kgPerCm);
  const over = allowance == null ? null : growth - allowance;
  if (growth >= rules.maxCm) return { level: 'red', reason: 'growth', why: `+${round1(growth)} cm above baseline`, growth, allowance, over };
  if (weekAvg != null && weekAvg >= endWeight) return { level: 'red', reason: 'weight', why: `Weight at ${L1(endWeight)} kg`, growth, allowance, over };
  if (over == null) return { level: 'none', growth, allowance, over };
  return { level: over > OVER_LIMIT ? 'orange' : 'green', growth, allowance, over };
}
export const LEVEL_TEXT = { green: 'Within allowance', orange: 'Mini cut', red: 'End the bulk', none: 'Set baselines' };

/** Body parts. sides: measured left and right. */
export const BODY_PARTS = [
  { key: 'neck', name: 'Neck', how: 'Just below the Adam’s apple, tape level, head neutral, no flaring.' },
  { key: 'shoulders', name: 'Shoulders', how: 'Around the widest point of the shoulders and upper chest, arms relaxed at your sides, feet together.' },
  { key: 'chest', name: 'Chest', how: 'Across the nipple line and under the armpits, arms relaxed, tape snug after a normal breath out.' },
  { key: 'arm', name: 'Upper Arm (Flexed)', sides: true, how: 'Raise the arm in front with the elbow bent, fist clenched and biceps flexed hard. Tape around the peak of the biceps, level to the arm.' },
  { key: 'forearm', name: 'Forearm', sides: true, how: 'Arm hanging relaxed, tape around the widest point just below the elbow.' },
  { key: 'thigh', name: 'Thigh', sides: true, how: 'Standing with weight even, halfway between the hip crease and the top of the kneecap.' },
  { key: 'calf', name: 'Calf', sides: true, how: 'Standing with weight even, tape around the widest point.' },
];
export const BODY_EVERY = 'Every 4 weeks, in the morning before eating. Take 3 readings per side and the app uses the average.';

export const NOTE_DEFAULTS = {
  weight: `Weight
Weigh in every morning in the same conditions: fasted, after the toilet, before drinking, same scale.
• One weigh-in a day
• The weekly average (Monday to Sunday) is what counts, not any single day

Baseline
• Set it at the end of post-cut week 2, from the Set baseline button
• Permanent. Never reset it.

End the bulk if
• You hit your target weight, or the waist rule says so`,
  waist: `Waist Tracking
Measure weekly, the same morning as your weigh-in: fasted and after the toilet.
• Site 1: around the navel
• Site 2: 5 cm below the navel (on the bump)
• Relaxed stomach, breathe out normally, tape snug and level
• Take 3 readings per site and use the average

Baseline
• Take it at the end of post-cut week 2
• Permanent. Never reset it.

Allowance
• 1 cm of waist per 2 kg of weight gained, compared with baseline
• e.g. +2 kg = up to +1 cm, +4 kg = up to +2 cm

Mini cut if
• Either site is over its allowance by any amount, OR
• Waist is rising while lifts stall (your call)
• Cut until back within the allowance

End the bulk if
• Either site reaches +4 cm above baseline, OR
• You hit your target weight`,
  body: `Body Measurements
${BODY_EVERY}
• Measure relaxed unless a part says otherwise, tape snug but not tight
• Same side first each time, and the same time of day
• Hide any part you don't want to track, its history is kept`,
};

/** Body parts in the user's chosen order (keys not listed keep their default order at the end). */
export function orderedParts(order) {
  const o = Array.isArray(order) ? order : [];
  const rank = (k) => { const i = o.indexOf(k); return i < 0 ? 1e6 + BODY_PARTS.findIndex((p) => p.key === k) : i; };
  return [...BODY_PARTS].sort((a, b) => rank(a.key) - rank(b.key));
}
