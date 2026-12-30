// A small form dialog the tools use for their options (watermark text, page numbers, DPI…).
import { t } from '../i18n/i18n';
import { esc, $ } from './dom';
import { onToolPage, forToolPage, forPhone } from './tool-page-words';
import * as Usual from '../agent/usual';

export type Field =
  | { k: 'text'; id: string; label: string; value?: string; placeholder?: string; required?: boolean; password?: boolean; raw?: boolean }
  /* when: shown only while the choice `id` (a select) is one of `is` (Split: pages per file only when splitting by pages) */
  /* maxOfFile: max comes from the file (its number of pages), so it is not a limit of the tool */
  | { k: 'number'; id: string; label: string; value: number; min?: number; max?: number; maxOfFile?: boolean; step?: number; unit?: string; when?: { id: string; is: string[] } }
  /* raw: the labels (and the options' labels) are the file's own words (a PDF form's field names and choices), shown
     as they are and never translated */
  /* chosen: the person picked this value just now (the form is shown again after a mistake), so the usual one is not put in its place */
  | { k: 'select'; id: string; label: string; value: string; options: [string, string][]; raw?: boolean; chosen?: boolean }
  | { k: 'check'; id: string; label: string; value: boolean; raw?: boolean }
  | { k: 'color'; id: string; label: string; value: string }
  | { k: 'range'; id: string; label: string; value: number; min: number; max: number; step?: number; unit?: string }
  | { k: 'pages'; id: string; label: string; value: string; total: number }
  | { k: 'area'; id: string; label: string; value?: string; placeholder?: string; rows?: number; mono?: boolean; raw?: boolean }
  /* files chosen here: the value is what is in them (base64, one after another with a space); shown: what is said while
     nothing new is chosen */
  | { k: 'files'; id: string; label: string; value: string; accept: string; many?: boolean; shown?: string }
  | { k: 'note'; text: string };

export type FormValues = Record<string, string | number | boolean>;

/** Shows a form; resolves to the values, or null when cancelled. */
/** The tool whose questions are on screen: its form shows "How it works" (set by runTool while a tool runs). */
let formTool = '';
export function setFormTool(id: string) { formTool = id; }

/** `cancelFirst`: a question whose OK loses work starts on Cancel, so Enter never loses it (PB-R1-009). */
/** `also`: a third button (left of Cancel, its words already translated) whose click resolves to { also: true }
 *  (Don't save, PDFCORE-1).
 *  `show`: what the answers so far would make (HTML), shown under the fields and made again as they change. */
export function askForm(title: string, fields: Field[], ok = 'Apply', intro = '', opts: { cancelFirst?: boolean; also?: string; show?: (value: (id: string) => string, stop: AbortSignal) => Promise<string> } = {}): Promise<FormValues | null> {
  if (onToolPage()) intro = forToolPage(intro);
  return new Promise(resolve => {
    /* your usual choice in this tool (a compression level, a page size, a format): started on, shown, one click back */
    const U = formTool ? Usual : null, tool = formTool;
    const usualOf = new Map<string, string>();
    if (U) fields = fields.map(f => {
      if ((f.k !== 'select' && f.k !== 'range') || (f.k === 'select' && f.chosen)) return f;
      const u = U.usual(tool, f.id, String(f.value));
      if (u === null || (f.k === 'select' && !f.options.some(o => o[0] === u))) return f;
      if (f.k === 'range' && (Number(u) < f.min || Number(u) > f.max)) return f;
      usualOf.set(f.id, String(f.value));
      return f.k === 'range' ? { ...f, value: Number(u) } : { ...f, value: u };
    });
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    const row = (f: Field) => {
      if (f.k === 'note') return `<p class="hint">${esc(t(f.text))}</p>`;
      const id = `fld-${f.id}`, raw = 'raw' in f && !!f.raw, tr = (w: string) => raw ? w : t(w);
      if (f.k === 'check') return `<label class="frow chk"><input type="checkbox" id="${id}" name="${f.id}" ${f.value ? 'checked' : ''}> ${esc(tr(f.label))}</label>`;
      /* a short choice on a phone is a list of choices, so each wraps instead of being cut off in a select */
      const input = f.k === 'select' && document.body.classList.contains('mobile') && f.options.length <= 4
        ? `<span class="fradios" role="radiogroup">${f.options.map(([v, l], i) => `<label class="fradio"><input type="radio" ${i ? '' : `id="${id}"`} name="${f.id}" value="${esc(v)}" ${v === f.value || (!i && !f.options.some(o => o[0] === f.value)) ? 'checked' : ''}> <span dir="auto">${esc(tr(l))}</span></label>`).join('')}</span>`
        : f.k === 'select' ? `<select id="${id}" name="${f.id}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select>`
        /* a number without a unit is a count (pages, sheets): whole numbers only unless the field says otherwise */
        : f.k === 'number' ? `<span class="withunit"><input type="number" id="${id}" name="${f.id}" value="${f.value}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step ?? (f.unit ? 'any' : 1)}" required>${f.unit ? `<em>${esc(f.unit)}</em>` : ''}</span>`
        : f.k === 'range' ? `<span class="withunit"><input type="range" id="${id}" name="${f.id}" value="${f.value}" min="${f.min}" max="${f.max}" step="${f.step ?? 1}"><output>${f.value}${f.unit ?? ''}</output></span>`
        : f.k === 'area' ? `<textarea id="${id}" name="${f.id}"${raw ? ' dir="auto"' : ''} rows="${f.rows ?? 8}" placeholder="${esc(t(f.placeholder ?? ''))}" spellcheck="false" class="${f.mono ? 'mono' : ''}">${esc(f.value ?? '')}</textarea>`
        : f.k === 'files' ? `<span class="ffiles"><button type="button" class="secondary press" id="${id}" data-files="${f.id}">${esc(t(f.many ? 'Choose files' : 'Choose a file'))}</button><span dir="auto" aria-live="polite">${esc(f.shown ?? '')}</span><input type="hidden" name="${f.id}" value="${esc(f.value)}"></span>`
        : f.k === 'color' ? `<input type="color" id="${id}" name="${f.id}" value="${f.value}">`
        : f.k === 'pages' ? `<input id="${id}" name="${f.id}" value="${esc(f.value)}" placeholder="${esc(t('All pages, or e.g. 1-3, 5, 8-'))}" data-total="${f.total}">`
        : `<input id="${id}" name="${f.id}"${raw ? ' dir="auto"' : ''} type="${f.password ? 'password' : 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(t(f.placeholder ?? ''))}" ${f.required ? 'required' : ''} autocomplete="off">`;
      /* (the label stays in the page's direction; words from a file in it keep their own) */
      const was = usualOf.get(f.id);
      const mark = was === undefined ? '' : `<small class="fusual" data-usualfor="${f.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>${esc(t('Your usual'))} · <button type="button" class="linkbtn" data-default="${f.id}" data-v="${esc(was)}">${esc(t('Use the default'))}</button></small>`;
      const body = `<label class="lbl" for="${id}">${raw ? `<bdi>${esc(tr(f.label))}</bdi>` : esc(tr(f.label))}</label>${input}${mark}`;
      return f.k === 'number' && f.when ? `<div class="fwhen" data-when="${esc(f.when.id)}" data-is="${esc(f.when.is.join(' '))}">${body}</div>` : body;
    };
    wrap.innerHTML = `<form class="dialog wide" role="dialog" aria-modal="true" aria-label="${esc(t(title))}"><h2>${esc(t(title))}</h2>${intro ? `<p class="hint" style="white-space:pre-line">${esc(t(intro))}</p>` : ''}
      ${fields.map(row).join('')}${opts.show ? `<div class="fshow" role="group" aria-label="${esc(t('Preview'))}" tabindex="0" hidden></div>` : ''}
      <div class="row">${formTool ? `<button type="button" class="linkbtn learnlink" data-learn="${esc(formTool)}">${esc(t('How it works'))}</button><span class="grow"></span>` : ''}${opts.also ? `<button type="button" class="secondary press" data-also>${esc(opts.also)}</button>${formTool ? '' : '<span class="grow"></span>'}` : ''}<button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press">${esc(t(ok))}</button></div></form>`;
    document.body.append(wrap);
    // a phone has no keyboard shortcuts: the words name the Undo button instead
    if (document.body.classList.contains('mobile')) for (const n of wrap.querySelectorAll<HTMLElement>('p, small, span, label')) {
      if (n.childElementCount || !n.textContent?.includes('Ctrl+')) continue;
      n.textContent = forPhone(n.textContent);
    }
    const form = $<HTMLFormElement>('form', wrap)!;
    /* (a usual choice is set on the control too, not only marked selected) */
    for (const id of usualOf.keys()) { const f = fields.find(x => 'id' in x && x.id === id) as { value: string | number } | undefined, c = form.elements.namedItem(id) as HTMLSelectElement | null; if (f && c && 'value' in c) c.value = String(f.value); }
    /* a field for one choice only shows with that choice; hidden, it is not checked either */
    const showWhen = () => form.querySelectorAll<HTMLElement>('.fwhen').forEach(w => {
      const on = w.dataset.is!.split(' ').includes((form.elements.namedItem(w.dataset.when!) as HTMLSelectElement | RadioNodeList | null)?.value ?? '');
      w.hidden = !on; w.querySelectorAll<HTMLInputElement>('input').forEach(i => { i.disabled = !on; });
    });
    showWhen(); form.addEventListener('change', showWhen); form.addEventListener('input', showWhen);
    form.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(r => r.addEventListener('input', () => { const f = fields.find(x => 'id' in x && x.id === r.name) as { unit?: string }; r.nextElementSibling!.textContent = r.value + (f?.unit ?? ''); }));
    // the focus goes into the form (its first field, or the main button of a question), and back to where it was after
    const opener = document.activeElement as HTMLElement | null;
    ((form.querySelector('input, select, textarea') ?? form.querySelector(opts.cancelFirst ? '[data-x]' : '.primary')) as HTMLElement | null)?.focus();
    let making = new AbortController();
    const done = (v: FormValues | null) => { making.abort(); wrap.remove(); if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) opener.focus(); resolve(v); };
    if (opts.show) {
      const box = $<HTMLElement>('.fshow', wrap)!; let wait = 0;
      const make = () => { making.abort(); const own = making = new AbortController(); void opts.show!(id => (form.elements.namedItem(id) as HTMLInputElement | null)?.value ?? '', own.signal).then(html => { if (!own.signal.aborted) { box.innerHTML = html; box.hidden = !html; } }, () => { if (!own.signal.aborted) box.hidden = true; }); };
      form.addEventListener('input', () => { clearTimeout(wait); wait = window.setTimeout(make, 250); }); make();
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      /* a submit that skipped the browser's own check (sent from code) still meets the fields' limits */
      if (!form.reportValidity()) return;
      const out: FormValues = {};
      for (const f of fields) {
        if (f.k === 'note') continue;
        const el = form.elements.namedItem(f.id) as HTMLInputElement;
        if (f.k === 'check') out[f.id] = el.checked;
        else if (f.k === 'number' || f.k === 'range') out[f.id] = Number(el.value);
        else if (f.k === 'pages') {
          try { parsePages(el.value, f.total); } catch (err) { el.setCustomValidity((err as Error).message); el.reportValidity(); return; }
          out[f.id] = el.value;
        } else out[f.id] = el.value;
      }
      if (U) for (const f of fields) if ((f.k === 'select' || f.k === 'range') && !('raw' in f && f.raw)) U.chose(tool, f.id, String(out[f.id]));
      done(out);
    });
    wrap.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-files]'), f = b && fields.find(x => 'id' in x && x.id === b.dataset.files);
      if (!b || f?.k !== 'files') return;
      void import('./dom').then(d => d.pickWith(f.accept, !!f.many)).then(got => {
        if (!got.length) return;
        (form.elements.namedItem(f.id) as HTMLInputElement).value = got.map(x => toText(x.bytes)).join(' ');
        b.nextElementSibling!.textContent = got.map(x => x.name).join(', ');
      });
    });
    /* "Use the default": the tool's own choice back, in one click */
    wrap.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-default]');
      if (!b) return;
      const el = form.elements.namedItem(b.dataset.default!) as HTMLInputElement | RadioNodeList | null;
      if (el) { el.value = b.dataset.v!; (el as HTMLInputElement).dispatchEvent?.(new Event('input', { bubbles: true })); }
      b.closest('.fusual')?.remove();
    });
    form.addEventListener('input', e => (e.target as HTMLInputElement).setCustomValidity?.(''));
    $('[data-x]', wrap)!.addEventListener('click', () => done(null));
    wrap.querySelector('[data-also]')?.addEventListener('click', () => done({ also: true }));
    wrap.querySelector<HTMLElement>('[data-learn]')?.addEventListener('click', e => { const id = (e.currentTarget as HTMLElement).dataset.learn!; void import('../onboard/learn-tool').then(m => m.showLearn(id)); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
  });
}

/** The value of a files field: each file as base64. */
export const toText = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const fromText = (v: string): Uint8Array[] => v.split(/\s+/).filter(Boolean).map(x => Uint8Array.from(atob(x), c => c.charCodeAt(0)));

/** "1-3, 5, 8-" → [0,1,2,4,7,…]; empty = all pages. 1-based in, 0-based out. */
export function parsePages(s: string, total: number, inOrder = false): number[] {
  /* (Word turns 1-3 into 1–3, and numbers may be typed in Arabic, Persian, Hindi or Bengali digits) */
  const text = s.trim().replace(/[\u2010-\u2015\u2212\uff0d]/g, '-').replace(/[\u060c\u3001\uff0c]/g, ',').replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\uff10-\uff19]/g, c => String((c.charCodeAt(0) - (c < '\u06f0' ? 0x660 : c < '\u0966' ? 0x6f0 : c < '\u09e6' ? 0x966 : c < '\uff10' ? 0x9e6 : 0xff10))));
  if (!text) return Array.from({ length: total }, (_, i) => i);
  const out = new Set<number>();
  // "1 - 3" is a range like "1-3" (spaces round the dash are closed up first)
  for (const part of text.replace(/\s*-\s*/g, '-').split(/[,;\s]+/).filter(Boolean)) {
    if (part === '-') throw new Error(t('"-" needs a page on at least one side, like 3-5 or 3-.'));
    const m = /^(\d*)\s*-\s*(\d*)$/.exec(part) ?? /^(\d+)$/.exec(part);
    if (!m) throw new Error(t('"{part}" is not a page or range.', { part }));
    let a = Number(m[1] || 1), b = m[2] === undefined ? a : Number(m[2] || total);
    // a range typed backwards ("3-1") means the same pages as "1-3"
    const down = !!m[1] && !!m[2] && a > b;
    if (down) [a, b] = [b, a];
    if (a < 1 || b > total || a > b) throw new Error(t('Pages go from 1 to {total}.', { total }));
    /* (in the order typed, 3-1 is 3, 2, 1) */
    if (down && inOrder) for (let i = b; i >= a; i--) out.add(i - 1);
    else for (let i = a; i <= b; i++) out.add(i - 1);
  }
  /* in the order typed when asked (Extract pages: "3, 1" makes page 3 first; round 2, WEBTOOLS-4) */
  return inOrder ? [...out] : [...out].sort((x, y) => x - y);
}

// window.confirm, prompt and alert are not used: in the desktop app Tauri's dialog plugin replaces them with versions
// that answer later, so code reading the answer at once always saw "yes" (an unsaved file closed without asking).
// tests/no-window-dialogs.test.ts keeps them out.
// the title is the first sentence whatever its length (a long file name in it must not turn the whole question into the
// heading); the rest goes under it with its line breaks. A sentence ends at . ? ! and a space, at the Arabic question mark
// and full stop or the Bengali danda and a space, or at a Chinese full-width mark (written with no space after it).
const firstSentence = (s: string) => { const m = /^([\s\S]{8,}?(?:[.?!؟۔।](?=\s)|[。？！]))\s*([\s\S]+)$/.exec(s.trim()); return m ? [m[1], m[2]] : [s.trim(), '']; };
/** A tool run without its window (terminal/unattended.ts): questions are answered here instead of shown. */
let unattended: { yes: boolean; say(q: string): void; no(): void } | null = null;
export function unattendedAnswers(u: typeof unattended) { unattended = u; }
/** Who answers questions now (null: the person, in a window). */
export function currentAnswers() { return unattended; }
/** Yes or no in the app's own dialog. The first sentence is the title, the rest the text under it. */
export async function ask(question: string, ok = 'OK', opts: { cancelFirst?: boolean } = {}): Promise<boolean> {
  if (unattended) { unattended.say(question); if (!unattended.yes) unattended.no(); return unattended.yes; }
  /* English shown in Arabic comes back wrapped in one left-to-right isolate (i18n.ts): that wrapper goes before it is
     cut in two, and askForm isolates the title and the text each on their own. The isolates around values (a Latin
     file name inside an Arabic sentence) stay, so the name keeps its own order. */
  const [title, rest] = split(question);
  return !!(await askForm(title, [], ok, rest, opts));
}
function split(question: string) {
  const q = t(question), bare = q.startsWith('\u2066') && q.endsWith('\u2069') ? q.slice(1, -1) : q;
  return firstSentence(bare);
}
/** Unsaved work about to go: Save, Don't save or Cancel. Cancel has the focus, so Enter and Escape keep the work
 *  (PDFCORE-1). Resolves to 'save', 'discard' or null (cancelled). */
export async function askUnsaved(question: string): Promise<'save' | 'discard' | null> {
  if (unattended) { unattended.say(question); if (!unattended.yes) unattended.no(); return unattended.yes ? 'discard' : null; }
  const [title, rest] = split(question);
  const v = await askForm(title, [], 'Save', rest, { cancelFirst: true, also: t("Don't save") });
  return !v ? null : v.also ? 'discard' : 'save';
}
/** One line of text in the app's own dialog; null when cancelled. */
export async function askText(label: string, value = ''): Promise<string | null> {
  if (unattended) { unattended.say(`${label} (cannot be typed here)`); unattended.no(); return null; }
  const v = await askForm(label, [{ k: 'text', id: 'v', label, value }], 'OK');
  return v ? String(v.v ?? '') : null;
}
