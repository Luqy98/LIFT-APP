// Settings: security, training preferences, appearance, backup/restore, install.
import { h, card, selectField, segmented, formDialog, choiceSheet, confirmDialog, toast, installState, pickFile } from './ui.js';
import * as WA from './webauthn.js';
import { runBackup, deliver } from './backup.js';
import { buildClaudeFile, claudeFileName } from './share.js';
import * as S from './store.js';
import * as nav from './nav.js';
import { FORMULAS, fmtDateLong, parseNum } from './calc.js';
import { applyTheme } from './theme.js';
import { validateSecret, strengthHint } from './views-lock.js';
import { VERSION } from './version.js';

const set = (k, v) => { S.data.settings[k] = v; S.touch(); nav.refresh(); };

async function changeWaistRule(which) {
  const rules = S.logData().rules;
  const isRatio = which === 'ratio';
  const now = isRatio ? `1 cm of waist per ${rules.kgPerCm} kg gained` : `+${rules.maxCm} cm above baseline`;
  const sure = await confirmDialog({
    title: 'Change this rule?',
    message: `Are you sure you want to change the ${isRatio ? 'waist allowance' : 'maximum waist gain'}? It is currently ${now}. Every status badge and allowance line in the body log will use the new number.`,
    ok: 'Yes, change it', danger: true,
  });
  if (!sure) return;
  const v = await formDialog(isRatio
    ? { title: 'Waist Allowance', ok: 'Save', message: 'Waist growth allowed for each kg gained over your baseline weight. The default is 1 cm for every 2 kg.', fields: [{ key: 'n', label: 'kg gained per 1 cm of waist', inputmode: 'decimal', value: rules.kgPerCm }],
        validate: (x) => { const n = parseNum(x.n); return n == null || n < 0.1 || n > 50 ? 'Enter a number of kg between 0.1 and 50.' : null; } }
    : { title: 'Maximum Waist Gain', ok: 'Save', message: 'If either site reaches this many cm above its baseline the badge turns red (end the bulk). The default is 4 cm.', fields: [{ key: 'n', label: 'Maximum gain above baseline (cm)', inputmode: 'decimal', value: rules.maxCm }],
        validate: (x) => { const n = parseNum(x.n); return n == null || n < 0.5 || n > 50 ? 'Enter a number of cm between 0.5 and 50.' : null; } });
  if (!v) return;
  const n = Math.round(parseNum(v.n) * 100) / 100;
  S.setLogRules(isRatio ? { kgPerCm: n } : { maxCm: n });
  nav.refresh();
  toast('Rule updated');
}

async function changePasscode() {
  const numeric = S.vaultInfo().numeric;
  if (S.vaultInfo().bio) {
    const how = await choiceSheet({ title: 'Change PIN or passcode', options: [
      { label: 'I know my current PIN', value: 'pin' },
      { label: 'I forgot it: use my fingerprint', value: 'bio' }], cancel: 'Cancel' });
    if (how == null) return;
    if (how === 'bio') return resetWithFingerprint(numeric);
  }
  const v = await formDialog({
    title: 'Change PIN or passcode',
    message: 'Your data is re-protected instantly with the new one.',
    fields: [
      { key: 'cur', label: 'Current', type: 'password', autocomplete: 'current-password', inputmode: numeric ? 'numeric' : 'text' },
      { key: 'next', label: 'New (4+ digits, or 8+ characters)', type: 'password', autocomplete: 'new-password', inputmode: numeric ? 'numeric' : 'text' },
      { key: 'again', label: 'Repeat new', type: 'password', autocomplete: 'new-password', inputmode: numeric ? 'numeric' : 'text' },
    ],
    ok: 'Change',
    validate: async (f) => {
      const bad = validateSecret(f.next);
      if (bad) return bad;
      if (f.next !== f.again) return 'The new entries don’t match.';
      if (f.next === f.cur) return 'Choose something different from the current one.';
      return (await S.changePasscode(f.cur, f.next)) ? null : 'The current passcode is wrong.';
    },
  });
  if (v) toast('Passcode changed');
}

async function resetWithFingerprint(numeric) {
  let bytes;
  try { const p = S.bioParams(); bytes = await WA.derive(p.credId, p.salt); }
  catch (e) { toast(e.message || 'Fingerprint check failed.'); return; }
  const v = await formDialog({
    title: 'Choose a new PIN or passcode',
    message: 'Your fingerprint is verified. Pick a new PIN or passcode and write it down somewhere safe.',
    fields: [
      { key: 'next', label: 'New (4+ digits, or 8+ characters)', type: 'password', autocomplete: 'new-password', inputmode: numeric ? 'numeric' : 'text' },
      { key: 'again', label: 'Repeat new', type: 'password', autocomplete: 'new-password', inputmode: numeric ? 'numeric' : 'text' },
    ],
    ok: 'Set new PIN',
    validate: async (f) => {
      const bad = validateSecret(f.next);
      if (bad) return bad;
      if (f.next !== f.again) return 'The new entries don’t match.';
      return (await S.resetPasscodeWithBio(f.next, bytes)) ? null : 'Could not set the new PIN. Try again.';
    },
  });
  if (v) toast('New PIN set');
}

async function checkUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) { toast('Updates aren’t available in this browser window.'); return; }
    await reg.update();
    toast(reg.installing || reg.waiting ? 'Update found. It will ask you to reload.' : `You're on the latest version (${VERSION}).`, { ms: 4000 });
  } catch { toast('Couldn’t check. Are you online?'); }
}

async function enableFingerprint() {
  if (!(await WA.fingerprintAvailable())) { toast(NATIVE ? 'Set up a fingerprint in your phone’s Settings first, then try again.' : 'This phone has no fingerprint or screen lock set up for Chrome.', { ms: 6000 }); return; }
  const v = await formDialog({
    title: 'Turn on fingerprint',
    message: 'Enter your PIN once to confirm. Then your phone will ask for your fingerprint. Your PIN keeps working as a backup way in.',
    fields: [{ key: 'cur', label: 'Current PIN or passcode', type: 'password', autocomplete: 'current-password', inputmode: S.vaultInfo().numeric ? 'numeric' : 'text' }],
    ok: 'Continue',
    validate: async (f) => ((await S.verifyPasscode(f.cur)) ? null : 'That PIN or passcode is wrong.'),
  });
  if (!v) return;
  try {
    const enrolled = await WA.enroll();
    const ok = await S.enableBio(v.cur, enrolled);
    toast(ok ? 'Fingerprint unlock is on' : 'Could not turn it on.');
  } catch (e) { toast(e.message, { ms: 7000 }); }
  nav.refresh();
}
async function turnLockOff() {
  const v = await formDialog({
    title: 'Turn off app lock?',
    message: 'The app will open without a PIN or fingerprint. Anyone who can unlock your phone can open it. Your data stays on this phone.',
    fields: [{ key: 'cur', label: 'Current PIN or passcode', type: 'password', autocomplete: 'current-password', inputmode: S.vaultInfo().numeric ? 'numeric' : 'text' }],
    ok: 'Turn off lock',
    validate: async (f) => ((await S.verifyPasscode(f.cur)) ? null : 'That PIN or passcode is wrong.'),
  });
  if (!v) return;
  await WA.forget(S.bioParams()?.credId);
  if (await S.turnLockOff(v.cur)) toast('App lock is off'); else toast('Could not turn the lock off.');
  nav.refresh();
}

async function turnLockOn() {
  const v = await formDialog({
    title: 'Turn on app lock',
    message: 'Choose a PIN (4+ digits) or a passcode (8+ characters). If you forget it, the data can’t be recovered, so back up regularly.',
    fields: [
      { key: 'next', label: 'New PIN or passcode', type: 'password', autocomplete: 'new-password' },
      { key: 'again', label: 'Repeat', type: 'password', autocomplete: 'new-password' },
    ],
    ok: 'Turn on lock',
    validate: async (f) => {
      const bad = validateSecret(f.next);
      if (bad) return bad;
      if (f.next !== f.again) return 'The two entries don’t match.';
      return (await S.turnLockOn(f.next)) ? null : 'Could not turn the lock on.';
    },
  });
  if (v) toast('App lock is on');
  nav.refresh();
}

async function disableFingerprint() {
  await WA.forget(S.bioParams()?.credId);
  await S.disableBio();
  toast('Fingerprint unlock is off');
  nav.refresh();
}

async function shareWithClaude() {
  const w = S.data.settings.claudeWeeks ?? 12;
  const text = buildClaudeFile({ detailWeeks: w || null });
  const how = await deliver(claudeFileName(), text, { title: 'LIFT for Claude', type: 'text/markdown' });
  if (how === 'shared') toast('Shared. Ask Claude anything about your training');
  else if (how === 'saved') toast('Saved to your downloads');
}

async function importBackup() {
  const file = await pickFile();
  if (!file) return;
  const text = await file.text();
  const ok = await confirmDialog({ title: 'Replace everything with this backup?', message: 'Your current programmes, logs and settings on this phone will be overwritten.', ok: 'Continue', danger: true });
  if (!ok) return;
  let result = null;
  const v = await formDialog({
    title: 'Backup passphrase', fields: [{ key: 'p', label: 'Passphrase used when exporting', type: 'password', autocomplete: 'off' }], ok: 'Restore',
    validate: async (f) => { try { result = await S.importBackup(f.p, text); return null; } catch (e) { return e.message; } },
  });
  if (!v) return;
  toast(`Restored ${result.routines} programmes and ${result.sessions} workouts`);
  nav.resetAll();
  nav.refresh();
}

async function wipe() {
  const v = await formDialog({
    title: 'Erase all data?', danger: true, ok: 'Erase everything',
    message: 'This permanently deletes every programme, log and your passcode from this phone. Export a backup first if you might want it back.',
    fields: [{ key: 'confirm', label: 'Type DELETE to confirm', autocomplete: 'off', capitalize: 'characters' }],
    validate: (f) => (f.confirm.trim() === 'DELETE' ? null : 'Type DELETE exactly to continue.'),
  });
  if (!v) return;
  await WA.forget(S.bioParams()?.credId);
  await S.wipeAll();
  try { localStorage.removeItem('gymlog-theme'); } catch { /* ignore */ }
  location.reload();
}

const NATIVE = !!window.Capacitor?.isNativePlatform?.();

export function settingsRoot() {
  const st = S.data.settings;
  const persistLine = h('span', { class: 'hint', text: 'Checking…' });
  navigator.storage?.persisted?.().then((p) => { persistLine.textContent = p ? 'Protected from automatic cleanup by the browser.' : 'Not guaranteed. The browser may clear data if the phone is very low on space, so export backups.'; })
    .catch(() => { persistLine.textContent = ''; });

  const content = h('div', { class: 'page settings' },
    card('About',
      h('div', { class: 'row-between' },
        h('div', { class: 'row-main ver' }, h('span', { class: 'row-title', text: `Version ${VERSION}` })),
        NATIVE ? null : h('button', { class: 'btn btn-sm', text: 'Check for update', onclick: checkUpdate }))),
    card('Security',
      S.vaultInfo().open
        ? h('div', { class: 'row-between' },
            h('div', {}, h('div', { class: 'row-title', text: 'App lock' }), h('div', { class: 'hint', text: 'Off' })),
            h('button', { class: 'btn btn-sm btn-primary', text: 'Turn on', onclick: turnLockOn }))
        : [
          selectField('Lock after leaving the app', [[0, 'Immediately'], [1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes']], st.autoLockMin, (v) => set('autoLockMin', +v)),
          h('div', { class: 'row-between' },
            h('div', {}, h('div', { class: 'row-title', text: 'Fingerprint unlock' }), h('div', { class: 'hint', text: S.vaultInfo().bio ? 'On. Your PIN still works too.' : 'Off' })),
            S.vaultInfo().bio
              ? h('button', { class: 'btn btn-sm', text: 'Turn off', onclick: disableFingerprint })
              : h('button', { class: 'btn btn-sm btn-primary', text: 'Turn on', onclick: enableFingerprint })),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn', text: 'Change PIN or passcode', onclick: changePasscode }),
            h('button', { class: 'btn', text: 'Lock now', onclick: () => window.dispatchEvent(new Event('gymlog:lock')) })),
          h('div', { class: 'row-between' },
            h('div', { class: 'row-main ver' }, h('span', { class: 'row-title', text: 'App lock' }), h('span', { class: 'row-sub', text: 'On' })),
            h('button', { class: 'btn btn-sm', text: 'Turn off', onclick: turnLockOff })),
          h('p', { class: 'hint', text: 'Data is encrypted on this phone (AES-256). A 4-digit PIN only has 10,000 combinations, so it protects against people using your phone, not against someone copying its stored data. For that, use a longer passcode.' }),
        ]),

    card('Profile',
      h('div', { class: 'row-between' },
        h('div', { class: 'row-main ver' }, h('span', { class: 'row-title', text: 'Your name' }), h('span', { class: 'row-sub', text: st.name ? `Greeting shows “${st.name}”` : 'Not set' })),
        h('button', { class: 'btn btn-sm', text: 'Change', onclick: async () => {
          const v = await formDialog({ title: 'Your name', message: 'Used for the greeting on the dashboard. It stays on this phone.', fields: [{ key: 'name', label: 'Name', value: st.name || '', autocomplete: 'off' }], ok: 'Save' });
          if (v) set('name', v.name.trim().slice(0, 30));
        } })),
      selectField('Workouts per week (goal)', [1, 2, 3, 4, 5, 6, 7].map((n) => [n, `${n} ${n === 1 ? 'workout' : 'workouts'}`]), st.weeklyGoal || 4, (v) => set('weeklyGoal', +v))),
    card('Training',
      selectField('Estimated 1RM formula', Object.entries(FORMULAS).map(([k, f]) => [k, k === 'blend' ? 'Blend of three' : f.label]), st.formula, (v) => set('formula', v)),
      selectField('Count sets up to', [5, 6, 8, 10, 12, 15].map((n) => [n, `${n} reps`]), st.maxReps, (v) => set('maxReps', +v)),
      selectField('Rest timer', [[0, 'Off'], [60, '1:00'], [90, '1:30'], [120, '2:00'], [150, '2:30'], [180, '3:00'], [240, '4:00'], [300, '5:00']], st.restSec, (v) => set('restSec', +v)),
      h('div', { class: 'row-between' },
        h('div', { class: 'row-main ver' }, h('span', { class: 'row-title', text: 'Round-start bell and vibration' })),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-sm' + (st.restBell !== false ? ' btn-primary' : ''), 'aria-pressed': String(st.restBell !== false), text: st.restBell !== false ? 'On' : 'Off', onclick: () => set('restBell', st.restBell === false) }))),
      h('p', { class: 'hint', text: 'Estimates get less reliable as reps go up, so sets above the limit are left out of the 1RM chart. Warm-up and drop sets are never used. The blend averages three well-known formulas to smooth out any single formula’s bias.' })),

    card('Waist Rules',
      ...[['ratio', 'Waist allowance', `1 cm per ${S.logData().rules.kgPerCm} kg gained`], ['max', 'Maximum waist gain', `+${S.logData().rules.maxCm} cm above baseline`]].map(([k, t, v]) => h('div', { class: 'row-between' },
        h('div', { class: 'row-main ver' }, h('span', { class: 'row-title', text: t }), h('span', { class: 'hint', text: v })),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-sm', text: 'Change', onclick: () => changeWaistRule(k) })))),
      h('p', { class: 'hint', text: 'These drive the status badges on the Waist tab. Changing either asks you to confirm first.' })),

    card('Appearance',
      segmented([['dark', 'Dark'], ['light', 'Light'], ['system', 'Match phone']], st.theme, (v) => { applyTheme(v); set('theme', v); })),

    card('Claude',
      h('p', { class: 'hint', text: 'Make a file for Claude (or another AI assistant) with your programmes, exercise library and training history, plus instructions so it can analyse your progress and build programmes you can import. It stays on your phone until you choose where to send it.' }),
      selectField('Every set from', [[12, 'Last 12 weeks'], [26, 'Last 6 months'], [0, 'All history']], st.claudeWeeks ?? 12, (v) => set('claudeWeeks', +v)),
      h('p', { class: 'hint', text: 'Older workouts are always included as monthly summaries per exercise, with all-time records, so nothing is left out and the file stays small even after years.' }),
      h('button', { class: 'btn btn-primary btn-block', text: 'Share with Claude', onclick: shareWithClaude }),
      h('p', { class: 'hint', text: 'Tip: in Claude, create a project called LIFT and add this file to it. Every chat in that project then knows the app and your training. Share a fresh file whenever you want an up-to-date review.' })),

    card('Backup and restore',
      h('p', { class: 'hint', text: st.lastBackup ? `Last backup: ${fmtDateLong(st.lastBackup)}` : 'No backup yet.' }),
      h('div', { class: 'btn-pair' },
        h('button', { class: 'btn btn-primary', text: 'Back up now', onclick: async () => { await runBackup(); nav.refresh(); } }),
        h('button', { class: 'btn', text: 'Restore', onclick: importBackup })),
      NATIVE ? h('p', { class: 'hint', text: 'Uninstalling the app, or choosing Clear storage for it in Android settings, erases its data. Back up first and keep the file in Google Drive or email.' }) : h('p', { class: 'hint', text: 'Clearing Chrome’s “Cookies and site data” deletes this app’s data (clearing only browsing history or cached files does not). Back up before you clear, and keep the file in Google Drive or email.' }),
      NATIVE ? null : persistLine,
      NATIVE ? null : h('button', { class: 'btn btn-sm', text: 'Ask the browser to protect this data', onclick: async () => {
        const ok = await navigator.storage?.persist?.();
        toast(ok ? 'Storage protected' : 'The browser declined for now');
        nav.refresh();
      } })),

    NATIVE ? null : card('Install',
      installState.prompt
        ? h('button', { class: 'btn btn-primary', text: 'Install app on this phone', onclick: async () => { installState.prompt.prompt(); installState.prompt = null; nav.refresh(); } })
        : h('p', { class: 'hint', text: 'In Chrome, open the ⋮ menu and choose “Install app” (or “Add to Home screen”). Once installed it opens full-screen and works offline.' })),

    card('Danger zone', h('button', { class: 'btn btn-danger', text: 'Erase all data', onclick: wipe })),
    h('p', { class: 'foot', text: `LIFT ${VERSION}` }));

  return { title: 'Settings', content };
}
