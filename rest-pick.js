// Optional rest-timer overrides for an exercise or a single set. Nothing shows until one is set.
import { choiceSheet } from './ui.js';
import * as S from './store.js';
import { fmtDuration } from './calc.js';

const SECS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
export const restText = (sec) => (sec === 0 ? 'No timer' : fmtDuration(sec * 1000));
export const defaultRest = () => (S.data.settings.restSec > 0 ? S.data.settings.restSec : 0);

/** Pick a rest length. current: undefined = app default. Resolves to { sec } (sec undefined = default) or null if cancelled. */
export async function pickRest({ title = 'Rest timer', current, inherit, inheritLabel = 'Use the default' }) {
  const def = defaultRest();
  const v = await choiceSheet({
    title,
    options: [
      { label: inheritLabel, sub: inherit != null ? restText(inherit) : (def ? restText(def) + ' (Settings)' : 'Off (Settings)'), value: 'default', selected: current == null },
      ...SECS.map((s) => ({ label: restText(s), value: String(s), selected: current === s })),
      { label: 'No timer', sub: 'Nothing starts when you tick', value: '0', selected: current === 0 },
    ],
  });
  if (v == null) return null;
  return { sec: v === 'default' ? undefined : Number(v) };
}

/** Short chip text for what's set on an exercise: "Rest 2:00" and/or "+1 set". */
export function restChipText(exRest, sets, key) {
  const n = sets.filter((x) => x[key] != null).length;
  const bits = [];
  if (exRest != null) bits.push(restText(exRest));
  if (n) bits.push(exRest != null ? `${n} set${n === 1 ? '' : 's'} differ` : `${n} set${n === 1 ? '' : 's'}`);
  return bits.length ? 'Rest ' + bits.join(' · ') : '';
}
