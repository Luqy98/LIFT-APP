// Optional rest-timer overrides for an exercise or a single set. Nothing shows until one is set.
import { formDialog } from './ui.js';
import * as S from './store.js';
import { fmtDuration } from './calc.js';

export const restText = (sec) => (sec === 0 ? 'No timer' : fmtDuration(sec * 1000));

/** "90", "1:30", "2m", "1.5m" -> seconds, or null if it isn't a time. */
export function parseRest(text) {
  const t = String(text).trim().toLowerCase().replace(/\s+/g, '');
  let m;
  if ((m = /^(\d{1,3}):(\d{1,2})$/.exec(t))) return +m[1] * 60 + +m[2];
  if ((m = /^(\d+(?:\.\d+)?)m(?:in(?:s|ute|utes)?)?$/.exec(t))) return Math.round(+m[1] * 60);
  if ((m = /^(\d+)s(?:ec(?:s|onds?)?)?$/.exec(t)) || (m = /^(\d+)$/.exec(t))) return +m[1];
  return null;
}
const asText = (sec) => (sec == null ? '' : sec === 0 ? '0' : fmtDuration(sec * 1000));

/** Type your own rest time. Resolves to { sec } (sec undefined = use the default) or null if cancelled. */
export async function pickRest({ title = 'Rest timer', current, inherit }) {
  const def = S.data.settings.restSec > 0 ? S.data.settings.restSec : 0;
  const fallback = inherit != null ? restText(inherit) : def ? restText(def) : 'off';
  const v = await formDialog({
    title,
    message: `Type the rest in minutes and seconds (1:30) or just seconds (90). Enter 0 for no timer. Leave it blank to use ${inherit != null ? 'the exercise’s' : 'your default'} (${fallback}).`,
    fields: [{ key: 'time', label: 'Rest time', value: asText(current), placeholder: 'e.g. 1:30 or 90', inputmode: 'text' }],
    ok: 'Save',
    validate: (f) => {
      if (!f.time.trim()) return null;
      const n = parseRest(f.time);
      return n == null || n > 3600 ? 'Enter a time like 1:30 or 90 (up to 60 minutes).' : null;
    },
  });
  if (!v) return null;
  return { sec: v.time.trim() ? parseRest(v.time) : undefined };
}

/** Chip text for an exercise-level timer, or '' when none is set. */
export const restChipText = (exRest) => (exRest != null ? 'Rest ' + restText(exRest) : '');
