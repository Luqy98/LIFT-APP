// DOM helpers, dialogs, toasts and Android back-button handling.
// User text is only ever inserted with textContent / text nodes (never innerHTML), so stored data can't inject markup.

const SVGNS = 'http://www.w3.org/2000/svg';

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false || k === 'value') continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'checked') el.checked = !!v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  if (props && props.value != null) el.value = props.value; // after children so <select> options exist
  return el;
}

export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
  append(el, kids);
  return el;
}

// ---- Icons -----------------------------------------------------------------
const ICONS = {
  back: 'M15 5l-7 7 7 7',
  plus: 'M12 5v14M5 12h14',
  import: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  trophy: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5v1a3 3 0 003 3M16 6h3v1a3 3 0 01-3 3M12 13v4M9 20h6M10 17h4',
  target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.500a4.500 4.500 0 100 9 4.500 4.500 0 000-9zM12 11.500v1',
  note: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7',
  pin: 'M9 3h6l-1.200 6L17 12v2H7v-2l3.200-3zM12 14v7',
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  timer: 'M9 2h6M12 8v5l3 2M12 5a8 8 0 100 16 8 8 0 000-16z',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  right: 'M9 5l7 7-7 7',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  finger: 'M12 11v3c0 3-1 5-2.5 7M8 14c0-2.2 1.8-4 4-4s4 1.8 4 4c0 2.5-.5 4.500-1.500 6.500M5 12a7 7 0 0114 0c0 2 0 3.500-.5 5M8.500 5.500A7 7 0 0112 5',
  home: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-5h4v5',
  flame: 'M12 3c1 4 5 5.500 5 10a5 5 0 01-10 0c0-2 1-3.500 2-4.500.2 1.500 1 2.500 2 2.500 0-3-.5-5 1-8z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  pencil: 'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3',
  lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z',
  history: 'M4 12a8 8 0 108-8M4 4v5h5M12 8v4l3 2',
  dash: 'M5 20V10M12 20V4M19 20v-7',
  lift: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
};
export function icon(name, size = 22) {
  return s('svg', { class: 'ic', viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    s('path', { d: ICONS[name] }));
}
/** The app-logo dumbbell (solid plates and bar), drawn in the current text colour. */
export function dumbbellMark(size = 34) {
  const r = (x, y, w, h, rx) => s('rect', { x, y, width: w, height: h, rx });
  return s('svg', { class: 'ic', viewBox: '0 0 646 347', width: size, height: Math.round(size * 347 / 646), fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' },
    r(0, 105, 47, 147, 10), r(60, 47, 60, 265, 12), r(135, 0, 74, 347, 14), r(221, 152, 205, 53, 3),
    r(438, 0, 74, 347, 14), r(526, 47, 60, 265, 12), r(599, 105, 47, 147, 10));
}
export const iconBtn = (name, label, onclick, cls = '') =>
  h('button', { class: 'icon-btn ' + cls, 'aria-label': label, title: label, onclick }, icon(name));

// ---- Back button support (Android gesture / button) --------------------------
export const backHandlers = [];
export function ensureGuard() {
  if (!history.state || !history.state.guard) history.pushState({ guard: 1 }, '');
}
window.addEventListener('popstate', () => {
  for (const fn of backHandlers) if (fn()) { ensureGuard(); return; }
  history.back(); // nothing left to close: let the app exit
});

// ---- Overlays ---------------------------------------------------------------
const overlays = [];
const layerRoot = () => document.getElementById('layer');
export const hasOverlay = () => overlays.length > 0;
export function closeTopOverlay() {
  const top = overlays[overlays.length - 1];
  if (!top) return false;
  top.close();
  return true;
}
export function closeAllOverlays() { while (closeTopOverlay()); }
backHandlers.push(closeTopOverlay);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTopOverlay(); });

const SMALL = new Set(['a', 'an', 'and', 'or', 'of', 'the', 'to', 'in', 'on', 'for', 'at', 'by', 'vs', 'per', 'with', 'but', 'nor', 'as', 'from']);
/** Capitalise the first letter of each word, except small words (and, or, of…). Other letters are left alone. */
export function titleCase(s) {
  s = String(s ?? '');
  if (/[?.!]$/.test(s) || s.split(' ').length > 7) return s; // full sentences stay as written
  return s.split(' ').map((w, i) => (!w || (i > 0 && SMALL.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/** Pull a sheet down from anywhere near its top to close it: it follows the finger, a quick flick or a long pull closes it, otherwise it springs back. */
function enableDragToClose(panel, backdrop, close) {
  let startY = 0, dy = 0, samples = [], active = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const set = (y) => {
    panel.style.transform = y ? `translateY(${y}px)` : '';
    backdrop.style.opacity = String(1 - Math.min(1, y / Math.max(1, panel.offsetHeight)) * 0.85);
  };
  const begin = (y) => {
    active = true; startY = y; dy = 0; samples = [[performance.now(), y]];
    panel.style.transition = 'none'; backdrop.style.transition = 'none';
    if (panel.contains(document.activeElement)) document.activeElement.blur?.();
  };
  const track = (y) => {
    dy = Math.max(0, y - startY);
    const now = performance.now();
    samples.push([now, y]);
    while (samples.length > 2 && now - samples[0][0] > 120) samples.shift();
    set(dy);
  };
  const finish = (y, cancelled) => {
    active = false;
    const now = performance.now();
    samples.push([now, y]);
    while (samples.length > 2 && now - samples[0][0] > 120) samples.shift();
    const [t0, y0] = samples[0], [t1, y1] = samples[samples.length - 1];
    const speed = t1 > t0 ? (y1 - y0) / (t1 - t0) : 0; // px per ms, downwards positive
    const h = panel.offsetHeight, ms = reduced ? 0 : 200;
    panel.style.transition = `transform ${ms}ms ease-out`; backdrop.style.transition = `opacity ${ms}ms ease-out`;
    if (!cancelled && (dy > h * 0.4 || (speed > 0.5 && dy > 24))) {
      panel.style.transform = `translateY(${h}px)`; backdrop.style.opacity = '0';
      setTimeout(close, ms);
    } else {
      set(0);
      setTimeout(() => { panel.style.transition = ''; backdrop.style.transition = ''; }, ms);
    }
  };
  const zone = () => Math.max(200, panel.offsetHeight * 0.5); // the top part of the sheet
  const inZone = (y) => y - panel.getBoundingClientRect().top <= zone();

  // Fingers: any touch that starts in the top part of the sheet and moves downwards (while the sheet is not scrolled) pulls it down.
  let t = null;
  panel.addEventListener('touchstart', (e) => {
    t = null;
    if (active || e.touches.length !== 1 || e.target.closest('input[type=range], textarea, .notes, .no-sheet-drag')) return;
    const p = e.touches[0];
    if (inZone(p.clientY)) t = { x: p.clientX, y: p.clientY, on: false };
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    if (!t) return;
    const p = e.touches[0], mx = p.clientX - t.x, my = p.clientY - t.y;
    if (!t.on) {
      if (my < -8 || Math.abs(mx) > Math.abs(my) + 4 && Math.abs(mx) > 10) { t = null; return; } // scrolling up or sideways
      if (my > 8 && (panel.querySelector('.sheet-body')?.scrollTop || 0) <= 0) { t.on = true; begin(p.clientY - (my - 8)); } else return;
    }
    if (e.cancelable) e.preventDefault();
    track(p.clientY);
  }, { passive: false });
  const tEnd = (e, cancelled) => { if (t?.on) finish((e.changedTouches?.[0] || {}).clientY ?? startY + dy, cancelled); t = null; };
  panel.addEventListener('touchend', (e) => tEnd(e, false));
  panel.addEventListener('touchcancel', (e) => tEnd(e, true));

  // Mouse / pen: the grip bar and title.
  let id = null;
  panel.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || id !== null || e.button !== 0 || !e.target.closest('.sheet-grip, .sheet-title')) return;
    id = e.pointerId; begin(e.clientY);
    try { panel.setPointerCapture(id); } catch { /* ignore */ }
  });
  panel.addEventListener('pointermove', (e) => { if (e.pointerId === id && active) track(e.clientY); });
  const pEnd = (e) => { if (e.pointerId !== id) return; id = null; finish(e.clientY, e.type === 'pointercancel'); };
  panel.addEventListener('pointerup', pEnd);
  panel.addEventListener('pointercancel', pEnd);
}

/**
 * A list whose rows can be dragged into a new order by their handle. rows: [{ id, el }] where each el contains a
 * `.drag-handle`. onChange(ids) is called after a drop that changed the order.
 */
export function sortableList(rows, onChange) {
  const list = h('div', { class: 'list sortable' }, rows.map((r) => { r.el.dataset.id = r.id; r.el.classList.add('sort-row'); return r.el; }));
  const order = () => [...list.children].map((c) => c.dataset.id);
  let drag = null;
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const row = handle.closest('.sort-row');
    drag = { row, id: e.pointerId, startY: e.clientY, before: order().join() };
    try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    row.classList.add('is-dragging');
    row.style.transition = 'none';
    e.preventDefault();
  });
  list.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { row } = drag;
    const place = () => { row.style.transform = `translateY(${e.clientY - drag.startY}px)`; };
    place();
    for (let guard = 0; guard < 20; guard++) {
      const r = row.getBoundingClientRect(), centre = r.top + r.height / 2;
      const next = row.nextElementSibling, prev = row.previousElementSibling;
      let sib = null, after = false;
      if (next) { const n = next.getBoundingClientRect(); if (centre > n.top + n.height / 2) { sib = next; after = true; } }
      if (!sib && prev) { const n = prev.getBoundingClientRect(); if (centre < n.top + n.height / 2) sib = prev; }
      if (!sib) break;
      const sibTop = sib.getBoundingClientRect().top;
      if (after) list.insertBefore(sib, row); else list.insertBefore(row, sib);
      drag.startY += row.getBoundingClientRect().top - r.top; // the row's resting place moved; keep it under the finger
      place();
      const shift = sibTop - sib.getBoundingClientRect().top; // glide the row that stepped aside
      if (shift) {
        sib.style.transition = 'none'; sib.style.transform = `translateY(${shift}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => { sib.style.transition = 'transform 160ms ease-out'; sib.style.transform = ''; }));
      }
    }
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { row, before } = drag; drag = null;
    row.style.transition = 'transform 160ms ease-out'; row.style.transform = '';
    setTimeout(() => { row.classList.remove('is-dragging'); row.style.transition = ''; }, 170);
    if (order().join() !== before) onChange?.(order());
  };
  list.addEventListener('pointerup', drop);
  list.addEventListener('pointercancel', drop);
  return list;
}

export function sheet(content, { title: rawTitle, onClose, wide = false, footer = null, top = null } = {}) {
  const title = rawTitle ? titleCase(rawTitle) : rawTitle;
  // Tapping the dim background only closes the sheet: it closes on the click itself (which the backdrop swallows), so the tap never reaches what's behind.
  let downOnBackdrop = false;
  const backdrop = h('div', { class: 'backdrop',
    onpointerdown: (e) => { downOnBackdrop = e.target === backdrop; },
    onclick: (e) => { if (e.target === backdrop && downOnBackdrop) { e.preventDefault(); e.stopPropagation(); close(); } downOnBackdrop = false; } });
  const panel = h('div', { class: 'sheet' + (wide ? ' sheet-wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog' },
    // The grip and title are locked at the top, the options scroll in the middle, and any footer (Cancel, etc.) is locked at the bottom.
    h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-grip' }),
      title ? h('h2', { class: 'sheet-title', text: title }) : null,
      top),
    h('div', { class: 'sheet-body' }, content),
    footer ? h('div', { class: 'sheet-foot' }, footer) : null);
  backdrop.append(panel);
  layerRoot().append(backdrop);
  enableDragToClose(panel, backdrop, () => close());
  const entry = { close };
  overlays.push(entry);
  ensureGuard();
  function close() {
    const i = overlays.indexOf(entry);
    if (i < 0) return;
    overlays.splice(i, 1);
    backdrop.remove();
    onClose?.();
  }
  return { close, panel };
}

export function confirmDialog({ title, message, body = null, ok = 'Confirm', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (v) => { if (!finished) { finished = true; resolve(v); } };
    const { close } = sheet(h('div', {},
      message ? h('p', { class: 'sheet-msg', text: message }) : null,
      body,
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn', text: cancel, onclick: () => { finish(false); close(); } }),
        h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), text: ok, onclick: () => { finish(true); close(); } }))),
    { title, onClose: () => finish(false) });
  });
}

/** fields: [{key,label,type,value,placeholder,inputmode,hint,autocomplete,min,max}], checks: [{key,label,checked}] -> values | null */
/** pinFields: keep the message and the first N fields locked above the scrolling part, with the buttons locked below (for long forms). */
export function formDialog({ title, message, fields = [], checks = [], ok = 'Save', danger = false, validate, pinFields = 0 }) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (v) => { if (!finished) { finished = true; resolve(v); } };
    const inputs = {};
    const err = h('div', { class: 'form-err', role: 'alert' });
    const submit = h('button', { type: 'submit', class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), text: ok });
    const collect = () => {
      const out = {};
      for (const f of fields) out[f.key] = inputs[f.key].value;
      for (const c of checks) out[c.key] = inputs[c.key].checked;
      return out;
    };
    const msgNode = message ? h('p', { class: 'sheet-msg', text: message }) : null;
    const fieldNodes = fields.map((f) => {
      const inp = f.multiline
        ? h('textarea', { rows: f.rows || 4, value: f.value ?? '', placeholder: f.placeholder || '', autocapitalize: f.capitalize || 'sentences', autocomplete: 'off' })
        : h('input', {
          type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder || '', inputmode: f.inputmode,
          autocomplete: f.autocomplete || 'off', autocapitalize: f.capitalize || 'sentences', enterkeyhint: 'done',
          min: f.min, max: f.max, step: f.step,
        });
      inputs[f.key] = inp;
      return h('label', { class: 'field' }, h('span', { class: 'field-label', text: f.label }), inp, f.hint ? h('span', { class: 'field-hint', text: f.hint }) : null);
    });
    const checkNodes = checks.map((c) => {
      const cb = h('input', { type: 'checkbox', checked: c.checked });
      inputs[c.key] = cb;
      return h('label', { class: 'check-row' }, cb, h('span', { text: c.label }));
    });
    const cancelBtn = h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { finish(null); close(); } });
    if (pinFields) { submit.type = 'button'; submit.addEventListener('click', () => form.requestSubmit()); }
    const actions = h('div', { class: 'sheet-actions' }, cancelBtn, submit);
    const form = h('form', {
      class: 'form', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const vals = collect();
        if (validate) {
          submit.disabled = true; submit.textContent = 'Working…';
          let msg;
          try { msg = await validate(vals); } catch (ex) { msg = ex?.message || 'Something went wrong.'; }
          submit.disabled = false; submit.textContent = ok;
          if (msg) { err.textContent = msg; return; }
        }
        finish(vals);
        close();
      },
    },
    ...(pinFields ? [] : [msgNode]),
    ...(pinFields ? fieldNodes.slice(pinFields) : fieldNodes),
    ...checkNodes,
    ...(pinFields ? [h('button', { type: 'submit', hidden: true, tabindex: '-1', 'aria-hidden': 'true' })] : [err, actions]));
    const top = pinFields ? h('div', { class: 'sheet-pinned' }, msgNode, ...fieldNodes.slice(0, pinFields)) : null;
    const { close } = sheet(form, { title, onClose: () => finish(null), top, footer: pinFields ? [err, actions] : null });
    const first = form.querySelector('input:not([type=checkbox]), textarea');
    if (first) requestAnimationFrame(() => { first.focus(); if (first.select && first.value) first.select(); });
  });
}

/** options: [{label, sub, value, danger, selected}] -> chosen value | null */
export function choiceSheet({ title, message, options, cancel = true, compact = false, searchable = false }) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (v) => { if (!finished) { finished = true; resolve(v); } };
    const mk = (o) => h('button', {
      class: 'choice' + (o.danger ? ' is-danger' : '') + (o.selected ? ' is-selected' : '') + (o.accent ? ' is-accent' : ''), disabled: o.disabled,
      onclick: () => { finish(o.value); close(); },
    },
    h('span', { class: 'choice-main' }, h('span', { class: 'choice-label', text: o.label }), o.sub ? h('span', { class: 'choice-sub', text: o.sub }) : null),
    o.selected ? icon('check', 20) : o.icon ? icon(o.icon, 20) : null);
    // Options marked accent (e.g. a rest timer) stay locked at the bottom beside Cancel instead of scrolling with the list.
    const pinned = searchable ? [] : options.filter((o) => o.accent);
    const scrolling = options.filter((o) => !pinned.includes(o));
    const list = h('div', { class: 'choice-list' + (compact ? ' is-compact' : '') }, scrolling.map(mk));
    let search = null, none = null;
    if (searchable) {
      none = h('p', { class: 'choice-none', text: 'No exercises match that search.', hidden: true });
      search = h('input', { class: 'search', type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
        oninput: () => {
          const q = search.value.trim().toLowerCase(); let shown = 0;
          [...list.children].forEach((b, i) => { const ok = !q || scrolling[i].label.toLowerCase().includes(q); b.hidden = !ok; if (ok) shown++; });
          none.hidden = shown > 0; list.scrollTop = 0;
        } });
    }
    const cancelBtn = cancel ? h('button', { class: 'btn btn-block', text: 'Cancel', onclick: () => { finish(null); close(); } }) : null;
    const body = h('div', { class: searchable ? 'choice-search-wrap' : '' }, message ? h('p', { class: 'sheet-msg', text: message }) : null, search, searchable ? h('div', { class: 'choice-scroll' }, list, none) : list,
      searchable ? cancelBtn : null);
    const footer = searchable ? null : [...pinned.map(mk), cancelBtn].filter(Boolean);
    const { close, panel } = sheet(body, { title, onClose: () => finish(null), footer: footer && footer.length ? footer : null });
    if (searchable) panel.classList.add('sheet-picker');
  });
}

// ---- Toasts ------------------------------------------------------------------
export function toast(msg, { action, ms = 3500 } = {}) {
  const root = document.getElementById('toasts');
  const t = h('div', { class: 'toast', role: 'status' },
    h('span', { text: msg }),
    action ? h('button', { class: 'toast-btn', text: action.label, onclick: () => { action.onclick(); t.remove(); } }) : null);
  root.append(t);
  setTimeout(() => t.remove(), action ? Math.max(ms, 8000) : ms);
}

// ---- One shared 1-second ticker for live timers -------------------------------
let tickFn = null;
export const setTick = (fn) => { tickFn = fn; };
export const clearTick = () => { tickFn = null; };
setInterval(() => { try { tickFn?.(); } catch { /* ignore */ } }, 1000);

export const installState = { prompt: null };

// ---- Small shared widgets -------------------------------------------------------
export const segmented = (options, value, onchange) =>
  h('div', { class: 'seg', role: 'group' }, options.map(([v, l]) =>
    h('button', { type: 'button', class: 'seg-btn' + (v === value ? ' is-on' : ''), 'aria-pressed': String(v === value), onclick: () => onchange(v), text: l })));

export const selectField = (label, options, value, onchange) =>
  h('label', { class: 'setting' },
    h('span', { class: 'setting-label', text: label }),
    h('select', { class: 'select', value: String(value), onchange: (e) => onchange(e.target.value) },
      options.map(([v, l]) => h('option', { value: String(v), text: l }))));

export const card = (title, ...kids) =>
  h('section', { class: 'card' }, title ? h('h2', { class: 'card-title', text: titleCase(title) }) : null, ...kids);

// "79.2 kg" -> big number + small unit; the unit may drop to a second line but nothing is ever cut off.
const tileValue = (value) => {
  const m = /^(.+?)\s+(kg|t|min)$/.exec(String(value));
  return m
    ? h('div', { class: 'tile-value' }, h('span', { class: 'tile-num', text: m[1] }), ' ', h('span', { class: 'tile-unit', text: m[2] }))
    : h('div', { class: 'tile-value' }, h('span', { class: 'tile-num', text: String(value) }));
};
export const tile = (label, value, sub, tone = '') =>
  h('div', { class: 'tile' },
    h('div', { class: 'tile-label', text: label }),
    tileValue(value),
    sub ? h('div', { class: 'tile-sub' + (tone ? ' tone-' + tone : ''), text: sub }) : null);

export const emptyState = (title, body, action) =>
  h('div', { class: 'empty' }, h('h2', { text: titleCase(title) }), body ? h('p', { text: body }) : null, action || null);

/** Opens the system file picker. Resolves a File or null. */
export const pickFile = () => new Promise((resolve) => {
  const inp = h('input', { type: 'file', accept: '.json,application/json', onchange: () => resolve(inp.files[0] || null) });
  inp.addEventListener('cancel', () => resolve(null));
  inp.click();
});

/** Colour picker sheet. names: label per palette index. Resolves the chosen index or null. */
export function colorSheet(current, names) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (v) => { if (!finished) { finished = true; resolve(v); } };
    const grid = h('div', { class: 'swatches' }, names.map((name, i) =>
      h('button', { class: `swatch wk wk-${i}` + (i === current ? ' is-on' : ''), 'aria-pressed': String(i === current), onclick: () => { finish(i); close(); } },
        h('span', { class: 'wk-dot' }), h('span', { text: name }))));
    const { close } = sheet(h('div', {}, h('p', { class: 'sheet-msg', text: 'Used for this workout in every week, in history and on the dashboard.' }), grid,
      h('button', { class: 'btn btn-block', text: 'Cancel', onclick: () => { finish(null); close(); } })),
    { title: 'Workout colour', onClose: () => finish(null) });
  });
}

/** A compact picker button: shows the current choice and opens a small-text list. options: [[value, label]] */
export function pickerField(label, options, value, onchange) {
  const cur = options.find(([v]) => String(v) === String(value));
  return h('button', {
    type: 'button', class: 'picker-btn', 'aria-label': label, 'aria-haspopup': 'dialog',
    onclick: async () => {
      const v = await choiceSheet({ title: label, compact: true, options: options.map(([val, text]) => ({ label: text, value: String(val), selected: String(val) === String(value) })) });
      if (v != null) onchange(v);
    },
  }, h('span', { class: 'picker-text', text: cur ? cur[1] : '' }), icon('down', 16));
}

/** Strip at the top of a workout screen that says which mode you are in. kind: 'plan' | 'log' | 'review' */
export function modeBanner(kind, title, sub) {
  const lead = kind === 'plan' ? icon('pencil', 18) : kind === 'log' ? h('span', { class: 'banner-dot' }) : icon('check', 18);
  return h('div', { class: 'mode mode-' + kind }, lead,
    h('div', { class: 'mode-main' }, h('span', { class: 'mode-title', text: title }), h('span', { class: 'mode-sub', text: sub })));
}

// ---- Keep the field being typed in visible above the on-screen keyboard -------------------------------
// The keyboard can cover the bottom half of the screen without the page being told, so while a text field has
// focus, sheets move to the top of the screen, the page gets room to scroll, and the field is scrolled into view.
const typesText = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'date', 'color'].includes(el.type)));
let kbTimer = 0;
const syncVV = () => document.documentElement.style.setProperty('--vvh', Math.round(window.visualViewport?.height || window.innerHeight) + 'px');
const scrollParent = (el) => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
};
/** Scroll only the page or sheet that holds the field (never the whole window) so the field sits in the middle of what is left above the keyboard. */
function reveal(el, smooth) {
  try {
    const sc = scrollParent(el);
    if (!sc) return;
    const vh = window.visualViewport?.height || window.innerHeight;
    const r = el.getBoundingClientRect(), c = sc.getBoundingClientRect();
    const visible = Math.max(80, Math.min(c.bottom, vh) - c.top);
    sc.scrollBy({ top: r.top + r.height / 2 - (c.top + visible / 2), behavior: smooth ? 'smooth' : 'auto' });
  } catch { /* ignore */ }
}
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });
let fullH = 0; // tallest screen height seen while no keyboard was showing
const kbClosed = () => { document.documentElement.classList.remove('kb-open'); if (typesText(document.activeElement)) document.activeElement.blur(); };
window.visualViewport?.addEventListener('resize', () => {
  syncVV();
  const vh = window.visualViewport.height, root = document.documentElement;
  if (!root.classList.contains('kb-open')) { fullH = Math.max(fullH, vh); return; }
  // The phone's Back button hides the keyboard without leaving the field, so watch the screen height instead.
  if (fullH && vh >= fullH - 80) { kbClosed(); return; }
  const el = document.activeElement;
  if (typesText(el)) reveal(el, false);
});
fullH = Math.max(window.visualViewport?.height || 0, window.innerHeight || 0);
document.addEventListener('focusin', (e) => {
  if (!typesText(e.target)) return;
  clearTimeout(kbTimer);
  syncVV();
  document.documentElement.classList.add('kb-open');
  setTimeout(() => reveal(e.target, true), 300);
  setTimeout(() => { if (document.activeElement === e.target) reveal(e.target, false); }, 700);
});
document.addEventListener('focusout', () => {
  clearTimeout(kbTimer);
  kbTimer = setTimeout(() => { if (!typesText(document.activeElement)) document.documentElement.classList.remove('kb-open'); }, 200);
});
