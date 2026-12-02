/** Escapes text from files, file names or search input before it goes into HTML. */
import { ALL_EXTS, BY_CONTENT } from '../formats/registry';
import { onToolPage, forToolPage } from './tool-page-words';
export const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

/** The last few problems PDFBrick showed, for Report a problem (only if the person ticks to include them). */
export const recentProblems: string[] = [];

export function toast(message: string, kind: 'ok' | 'bad' = 'ok', action?: { label: string; run: () => void }) {
  if (onToolPage()) { message = forToolPage(message); if (!message) return; }
  if (kind === 'bad') { recentProblems.push(`${new Date().toISOString().slice(11, 19)} ${message}`); if (recentProblems.length > 8) recentProblems.shift(); }
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const el = document.createElement('div');
  el.className = `toast ${kind === 'bad' ? 'bad' : ''}`;
  el.textContent = message;
  // a toast with a next step stays a little longer, and holds still while the pointer is on it
  let hold = false;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-act press'; b.textContent = action.label;
    b.onclick = () => { clearTimeout(timer); leave(); action.run(); };
    el.append(b);
  }
  box.append(el);
  // one timer, paused while the window is hidden or the pointer holds the toast, so a message is never missed
  let left = (kind === 'bad' ? 6000 : 3500) + (action ? 3000 : 0), timer = 0, start = 0;
  const leave = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 260); document.removeEventListener('visibilitychange', vis); };
  const run = () => { if (timer || document.hidden || hold) return; start = Date.now(); timer = window.setTimeout(leave, Math.max(0, left)); };
  const pause = () => { if (!timer) return; clearTimeout(timer); timer = 0; left -= Date.now() - start; };
  const vis = () => document.hidden ? pause() : run();
  document.addEventListener('visibilitychange', vis);
  if (action) { el.onpointerenter = () => { hold = true; pause(); }; el.onpointerleave = () => { hold = false; run(); }; }
  run();
}

/** Small in-app dialog for one number. Resolves null on cancel. */
export function askNumber(question: string, initial: number, min: number, max: number): Promise<number | null> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<form class="dialog" role="dialog" aria-modal="true" aria-label="${esc(question)}">
      <label class="lbl" for="dlg-n">${esc(question)}</label>
      <input id="dlg-n" type="number" min="${min}" max="${max}" value="${initial}" required>
      <p class="hint">Between ${min} and ${max}.</p>
      <div class="row"><button type="button" class="secondary press" data-x>Cancel</button><button class="primary press">OK</button></div>
    </form>`;
    document.body.append(wrap);
    const input = $<HTMLInputElement>('input', wrap)!;
    input.select();
    const done = (v: number | null) => { wrap.remove(); resolve(v); };
    $('form', wrap)!.addEventListener('submit', e => {
      e.preventDefault();
      const v = Number(input.value);
      if (!Number.isInteger(v) || v < min || v > max) { input.setCustomValidity(`Enter a whole number from ${min} to ${max}.`); input.reportValidity(); return; }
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
    const finish = (files: File[]) => { if (settled) return; settled = true; input.remove(); resolve(files); };
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    input.addEventListener('cancel', () => finish([]));
    if (tapStillLive()) { input.click(); return; }
    // the tap was used up: a fresh one on this button opens the picker at once
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="Choose a file"><h2>Choose ${multiple ? 'files' : 'a file'}</h2><div class="row"><button type="button" class="secondary press" data-x>Cancel</button><button type="button" class="primary press" data-go>Choose ${multiple ? 'files' : 'a file'}</button></div></div>`;
    document.body.append(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('[data-go]')!.addEventListener('click', () => { close(); input.click(); });
    wrap.querySelector('[data-x]')!.addEventListener('click', () => { close(); finish([]); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); finish([]); } });
    (wrap.querySelector('[data-go]') as HTMLElement).focus();
  });
}

export async function readFiles(files: File[]) {
  const out: { name: string; bytes: Uint8Array }[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE) { toast(`${f.name} is larger than 512 MB, so it was not opened.`, 'bad'); continue; }
    out.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  return out;
}

/** How many files have been handed to the browser to save: a tool page knows a tool made its files. */
export let downloads = 0;

export function download(name: string, bytes: Uint8Array, type = 'application/pdf') {
  downloads++;
  // the Blob takes its own copy of just these bytes, so no extra copy is made first
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  // the browser holds the file once the download starts; the link is let go soon after, and at once if the page is hidden
  const free = () => { URL.revokeObjectURL(url); removeEventListener('pagehide', free); };
  addEventListener('pagehide', free);
  setTimeout(free, 4_000);
}
