/** Escapes text from files, file names or search input before it goes into HTML. */
import { onLinux } from '../core/system';
import { ALL_EXTS, BY_CONTENT } from '../formats/registry';
import { onToolPage, forToolPage } from './tool-page-words';
import { t } from '../i18n/i18n';
import { heldBack } from './toast-hold';
export const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

/* how each open pop-up menu is put away, so a menu opened in its place takes the old one's listeners with it */
const menuClosers = new WeakMap<Element, () => void>();
/** A pop-up menu `m` is opening: the menus open now under `selector` are put away by their own `quiet` close (their
 *  outside-click and key listeners removed, focus left where it is) rather than only taken off the page, where their
 *  listeners would stay until the next click and then move focus back to their old button. `quiet` is kept for the
 *  menu that replaces this one. */
export function replaceMenu(selector: string, m: Element, quiet: () => void) {
  for (const old of document.querySelectorAll(selector)) {
    if (old === m) continue;
    const close = menuClosers.get(old);
    if (close) close(); else old.remove();
  }
  menuClosers.set(m, quiet);
}

/** Draws a strip of tabs again without losing its scroll, and brings its selected tab into view (the strip has no scroll bar). */
export function redrawStrip(strip: HTMLElement, html: string) {
  const x = strip.scrollLeft;
  strip.innerHTML = html;
  strip.scrollLeft = x;
  strip.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

/** The last few problems PDFBrick showed, for Report a problem (only if the person ticks to include them). */
export const recentProblems: string[] = [];

/** The most toasts on screen at once: an older one makes way for a new one. */
const MAX_TOASTS = 4;

export function toast(message: string, kind: 'ok' | 'bad' = 'ok', action?: { label: string; run: () => void }) {
  if (onToolPage()) { message = forToolPage(message); if (!message) return; }
  /* an import's own "opened" line waits to be joined to the import's closing line (toast-hold.ts) */
  if (kind === 'ok' && !action && heldBack(message)) return;
  if (kind === 'bad') { recentProblems.push(`${new Date().toISOString().slice(11, 19)} ${message}`); if (recentProblems.length > 8) recentProblems.shift(); }
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  // the same message again (a batch of the same failure) refreshes the one shown instead of stacking a copy
  const same = [...box.querySelectorAll<HTMLElement>('.toast:not(.leaving)')].find(x => x.dataset.msg === `${kind}\n${message}` && !action);
  if (same) { (same as HTMLElement & { again?: () => void }).again?.(); return; }
  const el = document.createElement('div') as HTMLDivElement & { again?: () => void; leave?: () => void };
  el.className = `toast ${kind === 'bad' ? 'bad' : ''}`;
  el.dataset.msg = `${kind}\n${message}`;
  const text = document.createElement('span');
  text.className = 'toast-text'; text.textContent = message;
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'toast-x'; x.setAttribute('aria-label', t('Close')); x.title = t('Close ({key})', { key: 'Esc' });
  x.innerHTML = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  x.onclick = () => { clearTimeout(timer); leave(); };
  el.append(text, x);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-act press'; b.textContent = action.label;
    b.onclick = () => { clearTimeout(timer); leave(); action.run(); };
    el.append(b);
  }
  box.append(el);
  const shown = box.querySelectorAll<HTMLElement & { leave?: () => void }>('.toast:not(.leaving)');
  /* (never the one the keyboard is in: its Undo would go from under the person's hands) */
  [...shown].filter(x => x !== el && !x.contains(document.activeElement)).slice(0, Math.max(0, shown.length - MAX_TOASTS)).forEach(x => x.leave?.());
  // one timer, paused while the window is hidden, or the pointer or the keyboard is on the toast, so a message is never missed; a long
  // message stays longer (about a second for every 15 words past the first dozen)
  const words = message.split(/\s+/).length;
  const full = (kind === 'bad' ? 6000 : 3500) + (action ? 3000 : 0) + Math.max(0, Math.round((words - 12) / 15 * 1000));
  let left = full, timer = 0, start = 0, hold = false;
  const leave = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 260); document.removeEventListener('visibilitychange', vis); };
  const run = () => { if (timer || document.hidden || hold || el.contains(document.activeElement)) return; start = Date.now(); timer = window.setTimeout(leave, Math.max(0, left)); };
  const pause = () => { if (!timer) return; clearTimeout(timer); timer = 0; left -= Date.now() - start; };
  const vis = () => document.hidden ? pause() : run();
  el.leave = () => { clearTimeout(timer); leave(); };
  el.again = () => { pause(); left = full; box!.append(el); run(); };
  document.addEventListener('visibilitychange', vis);
  el.onpointerenter = () => { hold = true; pause(); };
  el.onpointerleave = () => { hold = false; run(); };
  el.addEventListener('focusin', pause);
  /* (once the focus has arrived at its next place) */
  el.addEventListener('focusout', () => setTimeout(() => { if (!el.classList.contains('leaving')) run(); }));
  run();
}

/** Escape closes the newest toast, when nothing else took the key (a dialog, a phone sheet, a menu, a field). Not in a test without a page. */
globalThis.addEventListener?.('keydown', (e: Event) => {
  if ((e as KeyboardEvent).key !== 'Escape' || e.defaultPrevented || (e.target as Element | null)?.closest?.('input, textarea, select, .dialog-wrap, .mb-sheetwrap')) return;
  const all = document.querySelectorAll<HTMLElement & { leave?: () => void }>('.toasts .toast:not(.leaving)');
  all[all.length - 1]?.leave?.();
});
/** Small in-app dialog for one number. Resolves null on cancel. */
export function askNumber(question: string, initial: number, min: number, max: number): Promise<number | null> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<form class="dialog" role="dialog" aria-modal="true" aria-label="${esc(question)}">
      <label class="lbl" for="dlg-n">${esc(question)}</label>
      <input id="dlg-n" type="number" min="${min}" max="${max}" value="${initial}" required>
      <p class="hint">${esc(t('Between {min} and {max}.', { min, max }))}</p>
      <div class="row"><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press">${esc(t('OK'))}</button></div>
    </form>`;
    document.body.append(wrap);
    const input = $<HTMLInputElement>('input', wrap)!;
    // the focus goes into the field, and back to where it was when the dialog closes
    const opener = document.activeElement as HTMLElement | null;
    input.focus(); input.select();
    const done = (v: number | null) => { wrap.remove(); if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) opener.focus(); resolve(v); };
    $('form', wrap)!.addEventListener('submit', e => {
      e.preventDefault();
      const v = Number(input.value);
      if (!Number.isInteger(v) || v < min || v > max) { input.setCustomValidity(t('Enter a whole number from {min} to {max}.', { min, max })); input.reportValidity(); return; }
      done(v);
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    $('[data-x]', wrap)!.addEventListener('click', () => done(null));
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
  });
}

// the same limit everywhere a file comes in (the opener and the PDF engine use 512 MB too)
const MAX_FILE = 512 * 1024 * 1024;

/** Whether the tap or click that started this is still usable to open the file picker. Browsers open it only straight
 *  from a tap; Safari on iPhone counts the tap as used up after the app loads code or waits for anything first. */
function tapStillLive(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  if (ua) return ua.isActive;
  /* an older Safari cannot say: on a touch screen, ask for a fresh tap rather than risk a picker that never opens */
  return !matchMedia('(pointer: coarse)').matches;
}

export function pickPdfs(multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]> {
  return pickWith(['application/pdf', ...ALL_EXTS.map(e => `.${e}`), ...BY_CONTENT.map(e => `.${e}`)].join(','), multiple);
}

/** The browser's file picker for these types (an accept list), opened safely on phones too, with the files read. */
export async function pickWith(accept: string, multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]> {
  return readFiles(await chooseFiles(accept, multiple));
}

let pendingChooser: (() => void) | null = null;

/** The chosen files themselves. `capture`: a phone opens its camera ('environment', the back one). */
export function chooseFiles(accept: string, multiple: boolean, capture?: string): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', capture);
    // in the page while it waits: Safari on iPhone may never report the chosen file for an input that is not
    input.hidden = true; input.style.display = 'none';
    document.body.append(input);
    let settled = false;
    const finish = (files: File[]) => { if (settled) return; settled = true; input.remove(); if (pendingChooser === none) pendingChooser = null; resolve(files); };
    const none = () => finish([]);
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    input.addEventListener('cancel', () => finish([]));
    // one at a time: an earlier ask still waiting (its picker or its "Choose a file" on screen) is answered "none" and replaced
    pendingChooser?.();
    /* a picker the browser refuses to open (input.click() throws) is the same as none chosen, never a promise left waiting */
    const pick = () => { pendingChooser = none; try { openPicker(input); } catch { finish([]); } };
    if (tapStillLive()) { pick(); return; }
    // the tap was used up: a fresh one on this button opens the picker at once
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(t('Choose a file'))}"><h2>${esc(multiple ? t('Choose files') : t('Choose a file'))}</h2><div class="row"><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button type="button" class="primary press" data-go>${esc(multiple ? t('Choose files') : t('Choose a file'))}</button></div></div>`;
    document.body.append(wrap);
    const close = () => { wrap.remove(); if (pendingChooser === drop) pendingChooser = null; };
    const drop = () => { close(); finish([]); };
    pendingChooser = drop;
    wrap.querySelector('[data-go]')!.addEventListener('click', () => { close(); pick(); });
    wrap.querySelector('[data-x]')!.addEventListener('click', () => { close(); finish([]); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); finish([]); } });
    (wrap.querySelector('[data-go]') as HTMLElement).focus();
  });
}

export async function readFiles(files: File[]) {
  const out: { name: string; bytes: Uint8Array }[] = [];
  const unread: string[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE) { toast(t('{name} is larger than 512 MB, so it was not opened.', { name: f.name }), 'bad'); continue; }
    // one file that cannot be read (moved or deleted after it was chosen, or kept online only) does not stop the others
    try { out.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); } catch { unread.push(f.name); }
  }
  if (unread.length) toast(unread.length === 1 ? t('{name} could not be read.', { name: unread[0] }) : t('These files could not be read: {names}.', { names: unread.join(', ') }), 'bad');
  return out;
}

/** How many files have been handed to the browser to save: a tool page knows a tool made its files. */
export let downloads = 0;

/** How the Linux app saves a file made here: native.ts puts its Save as window in. (Not loaded from here: this file is in
 *  the workers too, and native.ts would bring the whole app into them.) */
export const saving: { ask?: (name: string, bytes: Uint8Array, type: string) => Promise<boolean> } = {};
/** Gives a made file to the person: the browser saves it (true at once). In the Linux app the web view would put it in a
 *  folder without a word, so there the person picks the place, and is told it; false when they cancelled or it failed. */
export async function download(name: string, bytes: Uint8Array, type = 'application/pdf'): Promise<boolean> {
  if (onLinux() && saving.ask) { const kept = await saving.ask(name, bytes, type); if (kept) downloads++; return kept; }
  downloads++;
  // the Blob takes its own copy of just these bytes, so no extra copy is made first
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  // the browser holds the file once the download starts; the link is let go soon after, and at once if the page is hidden
  const free = () => { URL.revokeObjectURL(url); removeEventListener('pagehide', free); };
  addEventListener('pagehide', free);
  setTimeout(free, 4_000);
  return true;
}
/** Opens the file picker of a file input. WebKitGTK forgets the click once the app has waited for anything (code loading)
 *  and then click() opens nothing and says nothing; showPicker() goes by the browser's own few seconds. */
export function openPicker(input: HTMLInputElement) {
  if (onLinux() && 'showPicker' in input) { try { input.showPicker(); return; } catch { /* (too late for it: the plain way below) */ } }
  input.click();
}
