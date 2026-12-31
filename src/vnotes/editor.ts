/* Visual Notes' left side: the page as plain boxes, in order. A title, sections, and in them text, lists, steps, tables,
   diagrams, code and notes such as a tip. Bullets, numbers and arrows are drawn beside the boxes, never typed; bold and
   highlight are shown as they are. The boxes are the model in blocks.ts; each field has a path to its place in it:
   "page:t" (title), "page:s" (the line under it), "page.section:h" (heading), "page.section.part:x" (its words),
   ":i2" (an item), ":c1,0" (a table's cell), ":b0" and ":l0" (a diagram's box and the label after it), ":e0a" (an arrow). */
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import type { Callout, Run } from './parse';
import { alone, cutRuns, joined, plainText, readText, writeText, type Part, type Sect, type Sheet } from './blocks';

const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
type Kind = 'section' | 'text' | 'list' | 'steps' | 'table' | 'flow' | 'code' | 'page' | Callout;
const KINDS: Record<Kind, [() => string, string]> = {
  section: [() => t('Section'), '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M5 3h8"/>'],
  text: [() => t('Text'), '<path d="M4 6h16M4 11h16M4 16h10"/>'],
  list: [() => t('List'), '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/>'],
  steps: [() => t('Steps'), '<path d="M10 6h10M10 12h10M10 18h10M4 6h2M4 12h2M4 18h2"/>'],
  table: [() => t('Table'), '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>'],
  flow: [() => t('Diagram'), '<rect x="2" y="9" width="6" height="6" rx="1"/><rect x="16" y="9" width="6" height="6" rx="1"/><path d="M8 12h8m-3-3 3 3-3 3"/>'],
  tip: [() => t('Tip'), '<path d="M12 3l2.6 6 6.4.6-4.8 4.3 1.4 6.3L12 17l-5.6 3.2 1.4-6.3L3 9.6 9.4 9z"/>'],
  remember: [() => t('Remember'), '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>'],
  warning: [() => t('Watch out'), '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17v.5"/>'],
  definition: [() => t('Definition'), '<path d="M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z"/>'],
  takeaway: [() => t('Key takeaway'), '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 3 3 5-6"/>'],
  code: [() => t('Code'), '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>'],
  page: [() => t('New page'), '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'],
};
const MAIN: Kind[] = ['section', 'text', 'list', 'steps', 'table', 'flow', 'tip'], REST: Kind[] = ['remember', 'warning', 'definition', 'takeaway', 'code', 'page'];
/** What an empty box of each kind says. */
const HINT: Record<Callout, () => string> = { tip: () => t('A tip that saves time.'), remember: () => t('The one thing to keep in mind.'), warning: () => t('The mistake people make most.'), definition: () => t('A one-sentence definition.'), takeaway: () => t('The short answer, in one line.') };
const kindOf = (p: Part): Kind => (p.k === 'list' ? (p.ordered ? 'steps' : 'list') : p.k === 'callout' ? p.kind : p.k);
const newPart = (k: Kind): Part => k === 'list' || k === 'steps' ? { k: 'list', ordered: k === 'steps', items: [{ text: '', depth: 0 }, { text: '', depth: 0 }] }
  : k === 'table' ? { k: 'table', rows: [['', ''], ['', ''], ['', '']] } : k === 'flow' ? { k: 'flow', flow: { boxes: ['', '', ''], labels: ['', ''] } }
  : k === 'code' ? { k: 'code', lang: '', text: '' } : k in HINT ? { k: 'callout', kind: k as Callout, text: '' } : { k: 'text', text: '' };
const newSect = (parts: Part[] = [{ k: 'text', text: '' }]): Sect => ({ title: '', wide: false, parts });

/* ---------------------------------------------------------------- a field that shows bold and highlight */
/* (where the browser has fields of plain text only, nothing pasted or dropped can bring a look of its own) */
const PLAIN_ONLY = (() => { try { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; } catch { return false; } })();
const html = (s: string) => readText(s).map(r => { const w = esc(r.t); return r.b ? `<b>${w}</b>` : r.hl ? `<mark>${w}</mark>` : r.code ? `<code>${w}</code>` : w; }).join('') + (s.endsWith('\n') ? '<br>' : '');
/** The words of a field and their look: nothing else in it counts. */
function readField(el: HTMLElement): Run[] {
  const out: Run[] = [];
  const walk = (n: Node, look: Partial<Run>) => {
    if (n.nodeType === 3) { out.push({ t: (n as Text).data, ...look }); return; }
    if (!(n instanceof HTMLElement)) return;
    /* (a last <br> only holds the empty line open) */
    if (n.tagName === 'BR') { let x: Node | null = n; while (x && x !== el && !x.nextSibling) x = x.parentNode; if (x !== el) out.push({ t: '\n' }); return; }
    if (n !== el && /^(DIV|P)$/.test(n.tagName) && out.length) out.push({ t: '\n' });
    const own = /^(B|STRONG)$/.test(n.tagName) ? { b: true } : n.tagName === 'MARK' ? { hl: true } : n.tagName === 'CODE' ? { code: true } : look;
    n.childNodes.forEach(c => walk(c, own));
  };
  walk(el, {});
  return joined(out);
}
function selected(el: HTMLElement): [number, number] | null {
  const s = getSelection(); if (!s?.rangeCount) return null;
  const r = s.getRangeAt(0); if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const before = document.createRange(); before.selectNodeContents(el); before.setEnd(r.startContainer, r.startOffset);
  const a = before.toString().length; return [a, a + r.toString().length];
}
function select(el: HTMLElement, a: number, b = a) {
  const spot = (n: number): [Node, number] => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let left = n, last: Text | null = null; for (let x = w.nextNode() as Text | null; x; x = w.nextNode() as Text | null) { if (left <= x.length) return [x, left]; left -= x.length; last = x; } return last ? [last, last.length] : [el, 0]; };
  const r = document.createRange(), s = getSelection(); r.setStart(...spot(a)); r.setEnd(...spot(b)); s?.removeAllRanges(); s?.addRange(r);
}
const typedIn = (el: Element): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

export interface NotesEditor { sheets(): Sheet[]; load(s: Sheet[]): void; goTo(place: string): void; undo(): void; redo(): void }
/** The boxes in `list` and the row of buttons in `bar`. `changed` is told after every change. */
export function notesEditor(list: HTMLElement, bar: HTMLElement, first: Sheet[], changed: () => void): NotesEditor {
  const filled = (s: Sheet[]) => (s.some(p => p.sections.length) ? s : s.map((p, i) => (i ? p : { ...p, sections: [newSect()] })));
  let sheets = filled(first);
  /** where the cursor is, or was last: what is added goes after it */
  let here = '';

  /* ---- the way back: the whole page after each change, with the field it was made in */
  let past = [{ s: JSON.stringify(sheets), at: '', caret: 0 }], now = 0, lastKey = '', since = 0, lastAt = 0;
  const commit = (key = '') => {
    const s = JSON.stringify(sheets); if (s === past[now].s) return;
    const el = field(here), caret = el ? (typedIn(el) ? el.selectionEnd ?? 0 : selected(el)?.[1] ?? 0) : 0, state = { s, at: here, caret }, time = Date.now();
    past = past.slice(0, now + 1);
    /* typing on in one field is one step, a few seconds at a time */
    if (key && key === lastKey && time - lastAt < 1000 && time - since < 4000) past[now] = state; else { past.push(state); if (past.length > 200) past.shift(); now = past.length - 1; since = time; }
    lastKey = key; lastAt = time; changed();
  };
  const step = (by: number) => {
    const to = past[now + by]; if (!to) return;
    const was = by < 0 ? past[now] : to; now += by; lastKey = ''; sheets = JSON.parse(to.s) as Sheet[]; draw(); changed();
    const el = field(was.at) ?? field(to.at); if (el) focus(el, was.caret); else list.focus({ preventScroll: true });
  };

  /* ---- the boxes */
  const field = (p: string) => (p ? list.querySelector<HTMLElement>(`[data-p="${p}"]`) : null);
  const rich = (p: string, text: string, label: string, hint: string, cls = '') => `<div class="vnf ${cls}" contenteditable="${PLAIN_ONLY ? 'plaintext-only' : 'true'}" role="textbox" tabindex="0" dir="auto" data-p="${p}" data-rich aria-label="${esc(label)}" data-ph="${esc(hint)}">${html(text)}</div>`;
  const plain = (p: string, text: string, label: string, hint: string, cls = '') => `<input class="vnf ${cls}" dir="auto" autocomplete="off" data-p="${p}" value="${esc(text)}" aria-label="${esc(label)}" placeholder="${esc(hint)}">`;
  const BTN = { up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', rm: '<path d="M6 6l12 12M18 6 6 18"/>' };
  const btn = (act: keyof typeof BTN, at: string, name: string, off = false) => { const w = { up: t('Move up'), down: t('Move down'), rm: t('Remove') }[act]; return `<button type="button" class="iconbtn press" data-${act}="${at}" aria-label="${esc(`${w}: ${name}`)}" title="${esc(w)}"${off ? ' disabled' : ''}>${I(BTN[act])}</button>`; };
  const small = (act: string, at: string, name: string) => `<button type="button" class="vnplus press" data-do="${act}" data-at="${at}">${esc(name)}</button>`;
  const body = (p: Part, at: string): string => {
    const name = KINDS[kindOf(p)][0]();
    switch (p.k) {
      case 'text': return rich(`${at}:x`, p.text, name, t('Write here'), 'many');
      case 'callout': return rich(`${at}:x`, p.text, name, HINT[p.kind](), 'many');
      case 'code': return `<textarea class="vnf vncode" dir="ltr" spellcheck="false" data-p="${at}:x" rows="${Math.max(2, p.text.split('\n').length)}" aria-label="${esc(name)}">${esc(`\n${p.text}`)}</textarea>`;
      case 'list': { let n = p.from ?? 0; return `<div class="vnitems" role="list">${p.items.map((x, i) => `<div class="vnitem" role="listitem" style="--in:${x.depth}"><span class="vnmk" aria-hidden="true">${x.depth ? '–' : p.ordered ? `${++n}.` : '•'}</span>${rich(`${at}:i${i}`, x.text, `${name} ${i + 1}`, i ? '' : p.ordered ? t('First step') : t('A point'))}</div>`).join('')}</div>`; }
      case 'table': { const cols = Math.max(1, ...p.rows.map(r => r.length)); return `<div class="vngrid" role="group" aria-label="${esc(name)}" style="--cols:${cols}">${p.rows.map((r, y) => Array.from({ length: cols }, (_, x) => rich(`${at}:c${y},${x}`, r[x] ?? '', `${t('Row')} ${y + 1}, ${t('Column')} ${x + 1}`, y ? '' : t('Heading'), y ? '' : 'top')).join('')).join('')}</div>
        <div class="vnsmall">${small('row+', at, t('Add row'))}${small('col+', at, t('Add column'))}${p.rows.length > 1 ? small('row-', at, t('Delete row')) : ''}${cols > 1 ? small('col-', at, t('Delete column')) : ''}</div>`; }
      case 'flow': {
        const arrow = `<svg class="vnarrow" viewBox="0 0 40 12" aria-hidden="true"><path d="M2 6h35m-5-4 5 4-5 4"/></svg>`, f = p.flow;
        if ('arrows' in f) return `<div class="vnarrows">${f.arrows.map((e, i) => `${plain(`${at}:e${i}a`, e.a, `${t('From')} ${i + 1}`, t('From'))}<span class="vnto">${plain(`${at}:e${i}l`, e.label, `${t('Label')} ${i + 1}`, t('Label'))}${arrow}</span>${plain(`${at}:e${i}b`, e.b, `${t('To')} ${i + 1}`, t('To'))}`).join('')}</div><div class="vnsmall">${small('arrow+', at, t('Add an arrow'))}</div>`;
        return `<div class="vnflow">${f.boxes.map((b, i) => `<span class="vnstep">${i ? `<span class="vnto">${plain(`${at}:l${i - 1}`, f.labels[i - 1] ?? '', `${t('Label')} ${i}`, t('Label'))}${arrow}</span>` : ''}${plain(`${at}:b${i}`, b, `${t('Box')} ${i + 1}`, t('Box'), 'vnbox')}</span>`).join('')}${small('box+', at, t('Add a box'))}</div>`;
      }
    }
  };
  const ends = (i: number, j: number, k?: number) => ({ first: !i && !j && !k, last: i === sheets.length - 1 && j === sheets[i].sections.length - 1 && (k === undefined || k === sheets[i].sections[j].parts.length - 1) });
  const part = (p: Part, i: number, j: number, k: number, single = false) => {
    const at = `${i}.${j}.${k}`, [name, icon] = KINDS[kindOf(p)], e = ends(i, j, single ? undefined : k), out = p.k === 'callout' && !single;
    return `<div class="vnpart" data-part="${at}" role="group" aria-label="${esc(name())}"><div class="vnrow"><span class="vnkind">${I(icon)}${esc(name())}</span><span class="grow"></span>${btn('up', at, name(), e.first && !out)}${btn('down', at, name(), e.last && !out)}${btn('rm', at, name())}</div>${body(p, at)}</div>`;
  };
  const sect = (s: Sect, i: number, j: number) => {
    if (alone(s)) return part(s.parts[0], i, j, 0, true);
    const at = `${i}.${j}`, name = t('Section'), e = ends(i, j);
    return `<section class="vnsec" aria-label="${esc(s.title || name)}"><div class="vnrow"><span class="vnkind">${esc(name)}</span><span class="grow"></span><label class="vnwide"><input type="checkbox" data-wide="${at}"${s.wide ? ' checked' : ''}>${esc(t('Full width'))}</label>${btn('up', at, s.title || name, e.first)}${btn('down', at, s.title || name, e.last)}${btn('rm', at, s.title || name)}</div>${plain(`${at}:h`, s.title, t('Heading'), t('Heading'), 'vnhead')}${s.parts.map((p, k) => part(p, i, j, k)).join('')}</section>`;
  };
  const draw = () => {
    list.innerHTML = sheets.map((p, i) => `${sheets.length > 1 ? `<div class="vnrow vnpg"><b>${esc(t('Page {n}', { n: i + 1 }))}</b><span class="grow"></span>${btn('rm', `${i}`, t('Page {n}', { n: i + 1 }))}</div>` : ''}${plain(`${i}:t`, p.title, t('Title'), t('Title'), 'vntitle')}${plain(`${i}:s`, p.sub, t('A line under the title'), t('A line under the title'))}${p.sections.map((s, j) => sect(s, i, j)).join('')}`).join('');
  };
  /* one part again (an item more, a row less): the rest of the page stays as it is */
  const redraw = (at: string) => { const [i, j, k] = at.split('.').map(Number), old = list.querySelector(`[data-part="${at}"]`); if (!old) { draw(); return; } old.outerHTML = part(sheets[i].sections[j].parts[k], i, j, k, alone(sheets[i].sections[j])); };

  /* ---- a field's place in the model */
  const placeOf = (p: string) => p.split(':')[0].split('.').map(Number);
  const partAt = (p: string) => { const [i, j, k] = placeOf(p); return sheets[i]?.sections[j]?.parts[k]; };
  const put = (p: string, v: string) => {
    const [i, j] = placeOf(p), f = p.split(':')[1], n = Number(/\d+/.exec(f)?.[0]);
    if (f === 't') sheets[i].title = v; else if (f === 's') sheets[i].sub = v; else if (f === 'h') sheets[i].sections[j].title = v;
    const b = partAt(p); if (!b) return;
    if (b.k === 'list') b.items[n].text = v;
    else if (b.k === 'table') { const [y, x] = f.slice(1).split(',').map(Number), r = b.rows[y]; while (r.length < x) r.push(''); r[x] = v; }
    else if (b.k === 'flow') { delete b.src; if ('arrows' in b.flow) b.flow.arrows[n][f.at(-1) === 'a' ? 'a' : f.at(-1) === 'b' ? 'b' : 'label'] = v; else if (f[0] === 'b') b.flow.boxes[n] = v; else b.flow.labels[n] = v; }
    else b.text = v;
  };
  const take = (el: HTMLElement, key = el.dataset.p!) => { here = el.dataset.p!; put(here, typedIn(el) ? el.value : writeText(readField(el))); commit(key); };
  /** The cursor in a field (at its end, or at a character), in sight. */
  const focus = (el: HTMLElement, at = Infinity) => {
    el.focus({ preventScroll: true }); here = el.dataset.p ?? here;
    if (typedIn(el)) { const n = Math.min(at, el.value.length); el.setSelectionRange(n, n); } else if (el.dataset.rich !== undefined) select(el, Math.min(at, el.textContent!.length));
    el.scrollIntoView({ block: 'nearest' });
  };
  const focusAt = (p: string, at?: number) => { const el = field(p) ?? list.querySelector<HTMLElement>(`[data-p^="${p}:"]`) ?? list.querySelector<HTMLElement>(`[data-p^="${p}."]`); if (el) focus(el, at); };
  const words = (el: HTMLElement) => (typedIn(el) ? el.value : el.textContent ?? '');
  /** Words put in place of a field's selection. */
  const insert = (el: HTMLElement, s: string, sel = selected(el) ?? [Infinity, Infinity]) => {
    const [a, rest] = cutRuns(readField(el), sel[0]), b = cutRuns(rest, sel[1] - sel[0])[1], n = joined(a).reduce((x, r) => x + r.t.length, 0) + s.length;
    el.innerHTML = html(writeText([...a, { t: s }, ...b])); select(el, n); take(el, ''); el.scrollIntoView({ block: 'nearest' });
  };

  /* ---- lists, tables, diagrams */
  const splitItem = (el: HTMLElement, more: string[] = []) => {
    const p = el.dataset.p!, at = p.split(':')[0], b = partAt(p); if (b?.k !== 'list') return;
    const n = Number(p.split(':i')[1]), sel = selected(el) ?? [Infinity, Infinity], [a, rest] = cutRuns(readField(el), sel[0]), z = cutRuns(rest, sel[1] - sel[0])[1], depth = b.items[n].depth;
    const rows = more.length ? more.map((s, i): Run[] => [...(i ? [] : a), { t: s }, ...(i === more.length - 1 ? z : [])]) : [a, z];
    b.items.splice(n, 1, ...rows.map(r => ({ text: writeText(r), depth })));
    here = `${at}:i${n + rows.length - 1}`; redraw(at); focusAt(here, more.length ? words(field(here)!).length - z.reduce((x, r) => x + r.t.length, 0) : 0); commit();
  };
  const back = (el: HTMLElement): boolean => {
    const p = el.dataset.p!, at = p.split(':')[0], b = partAt(p), f = p.split(':')[1], n = Number(f.slice(1));
    if (b?.k === 'list') {
      const s = selected(el); if (!s || s[0] || s[1]) return false;
      if (b.items[n].depth) { b.items[n].depth--; redraw(at); focusAt(p, 0); commit(); return true; }
      if (!n) return !b.items[0].text;
      const end = plainText(b.items[n - 1].text).length; b.items[n - 1].text = writeText([...readText(b.items[n - 1].text), ...readText(b.items[n].text)]); b.items.splice(n, 1);
      redraw(at); focusAt(`${at}:i${n - 1}`, end); commit(); return true;
    }
    if (b?.k === 'flow' && 'boxes' in b.flow && f[0] === 'b' && !words(el) && b.flow.boxes.length > 1) {
      delete b.src; b.flow.boxes.splice(n, 1); b.flow.labels.splice(Math.max(0, n - 1), 1); redraw(at); focusAt(`${at}:b${Math.max(0, n - 1)}`); commit(); return true;
    }
    return false;
  };
  const change = (act: string, at: string) => {
    const b = partAt(at), mine = here.startsWith(`${at}:`) ? here.split(':')[1] : ''; let to = '';
    if (b?.k === 'table') {
      const cols = Math.max(1, ...b.rows.map(r => r.length)), cell = /^c(\d+),(\d+)$/.exec(mine), y = cell ? Number(cell[1]) : b.rows.length - 1, x = cell ? Number(cell[2]) : cols - 1;
      for (const r of b.rows) while (r.length < cols) r.push('');
      if (act === 'row+') { b.rows.splice(y + 1, 0, Array<string>(cols).fill('')); to = `c${y + 1},0`; }
      if (act === 'col+') { b.rows.forEach(r => r.splice(x + 1, 0, '')); to = `c0,${x + 1}`; }
      if (act === 'row-' && b.rows.length > 1) { b.rows.splice(y, 1); to = `c${Math.min(y, b.rows.length - 1)},${x}`; }
      if (act === 'col-' && cols > 1) { b.rows.forEach(r => r.splice(x, 1)); to = `c${y},${Math.min(x, cols - 2)}`; }
    } else if (b?.k === 'flow') {
      delete b.src;
      if ('arrows' in b.flow) { b.flow.arrows.push({ a: '', label: '', b: '' }); to = `e${b.flow.arrows.length - 1}a`; }
      else { const n = act === 'box' ? Number(mine.slice(1)) + 1 : b.flow.boxes.length; b.flow.boxes.splice(n, 0, ''); b.flow.labels.splice(n - 1, 0, ''); to = `b${n}`; }
    }
    if (to) { redraw(at); here = `${at}:${to}`; focusAt(here); commit(); }
  };

  /* ---- adding, moving, removing */
  const add = (k: Kind) => {
    let [i, j, n] = here ? placeOf(here) : [sheets.length - 1]; const p = sheets[i] ?? sheets[i = sheets.length - 1];
    if (j === undefined || !p.sections[j]) j = p.sections.length - 1;
    const s = p.sections[j];
    if (k === 'page') { sheets.splice(i + 1, 0, { title: p.title, sub: '', sections: [newSect()] }); here = `${i + 1}.0:h`; }
    else if (k === 'section') { p.sections.splice(j + 1, 0, newSect()); here = `${i}.${j + 1}:h`; }
    else if (!s || alone(s)) { p.sections.splice(j + 1, 0, newSect([newPart(k)])); here = `${i}.${j + 1}.0`; }
    else {
      if (n === undefined) n = s.parts.length - 1;
      /* an empty text box where the cursor is gives its place */
      const old = s.parts[n], free = old?.k === 'text' && !old.text.trim() && k !== 'text';
      if (free) s.parts[n] = newPart(k); else s.parts.splice(++n, 0, newPart(k));
      here = `${i}.${j}.${n}`;
    }
    draw(); focusAt(here); commit();
  };
  const move = (at: string, by: -1 | 1): string => {
    const [i, j, k] = at.split('.').map(Number), p = sheets[i], s = p.sections[j];
    if (k !== undefined && !alone(s)) {
      const [b] = s.parts.splice(k, 1), to = k + by;
      if (to >= 0 && to <= s.parts.length) { s.parts.splice(to, 0, b); return `${i}.${j}.${to}`; }
      /* past the end of its section: a tip or such stands on its own there, anything else goes into the next section */
      if (b.k === 'callout') { p.sections.splice(by < 0 ? j : j + 1, 0, { title: '', wide: true, parts: [b] }); return `${i}.${by < 0 ? j : j + 1}.0`; }
      let q = i, next = j + by; if (!p.sections[next]) { q += by; next = by < 0 ? (sheets[q]?.sections.length ?? 0) - 1 : 0; }
      const into = sheets[q]?.sections[next];
      if (!sheets[q]) { s.parts.splice(k, 0, b); return at; }
      if (!into || alone(into)) { const spot = by < 0 ? next + 1 : next; sheets[q].sections.splice(spot, 0, newSect([b])); return `${q}.${spot}.0`; }
      into.parts.splice(by < 0 ? into.parts.length : 0, 0, b); return `${q}.${next}.${by < 0 ? into.parts.length - 1 : 0}`;
    }
    const next = p.sections[j + by];
    if (k !== undefined && next && !alone(next)) { p.sections.splice(j, 1); const n = by < 0 ? next.parts.push(s.parts[0]) - 1 : (next.parts.unshift(s.parts[0]), 0); return `${i}.${by < 0 ? j - 1 : j}.${n}`; }
    p.sections.splice(j, 1); let q = i, to = j + by;
    if (to < 0 || to > p.sections.length) { q += by; if (!sheets[q]) { q = i; to = j; } else to = by < 0 ? sheets[q].sections.length : 0; }
    sheets[q].sections.splice(to, 0, s); return k === undefined ? `${q}.${to}` : `${q}.${to}.0`;
  };
  const remove = (at: string) => {
    const [i, j, k] = at.split('.').map(Number);
    if (j === undefined) sheets.splice(i, 1); else if (k === undefined || alone(sheets[i].sections[j])) sheets[i].sections.splice(j, 1); else sheets[i].sections[j].parts.splice(k, 1);
  };

  /* ---- bold and highlight on the words selected (or the word the cursor is in) */
  const mark = (look: 'b' | 'hl') => {
    const el = field(here); if (!el || el.dataset.rich === undefined) return;
    const rs = readField(el), all = rs.map(r => r.t).join(''); let [a, b] = selected(el) ?? [0, 0];
    if (a === b) { a -= /\S*$/.exec(all.slice(0, a))![0].length; b += /^\S*/.exec(all.slice(b))![0].length; }
    if (a === b) { el.focus(); return; }
    const [x, rest] = cutRuns(rs, a), [mid, z] = cutRuns(rest, b - a), on = mid.every(r => r[look] || !r.t.trim());
    el.innerHTML = html(writeText([...x, ...mid.map(r => ({ t: r.t, ...(on ? {} : { [look]: true }) })), ...z])); el.focus(); select(el, a, b); take(el, '');
  };

  bar.innerHTML = `<div class="vnblocks" role="group" aria-label="${esc(t('Add'))}"><b class="vnaddt">${esc(t('Add'))}</b><span class="grow"></span><button type="button" class="iconbtn press vnb" data-mark="b" aria-label="${esc(t('Bold'))}" title="${esc(t('Bold'))}"><b aria-hidden="true">B</b></button><button type="button" class="iconbtn press" data-mark="hl" aria-label="${esc(t('Highlight'))}" title="${esc(t('Highlight'))}">${I('<path d="m9 14 7.500-8.500 4 3.500L13 17.500H9z"/><path d="M9 17.500 7 20H3M12 21h9"/>')}</button></div>
    <div class="vnblocks">${MAIN.map(k => `<button type="button" class="vnadd press" data-add="${k}">${I(KINDS[k][1])}<span>${esc(KINDS[k][0]())}</span></button>`).join('')}<button type="button" class="vnadd press" data-rest aria-expanded="false">${esc(t('More'))}</button></div>
    <div class="vnblocks" data-more hidden>${REST.map(k => `<button type="button" class="vnadd press" data-add="${k}">${I(KINDS[k][1])}<span>${esc(KINDS[k][0]())}</span></button>`).join('')}</div>`;
  const more = (open: boolean) => { bar.querySelector<HTMLElement>('[data-more]')!.hidden = !open; bar.querySelector('[data-rest]')!.setAttribute('aria-expanded', String(open)); };
  /* (the words stay selected while a button is pressed) */
  bar.addEventListener('mousedown', e => { if ((e.target as Element).closest('button')) e.preventDefault(); });
  bar.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.rest !== undefined) more(b.getAttribute('aria-expanded') !== 'true');
    else if (b.dataset.mark) mark(b.dataset.mark as 'b' | 'hl'); else { more(false); add(b.dataset.add as Kind); }
  });

  list.tabIndex = -1;
  const target = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-p]');
  list.addEventListener('focusin', e => { const el = target(e); if (el) here = el.dataset.p!; });
  list.addEventListener('input', e => {
    const el = target(e); if (!el) return;
    if (el instanceof HTMLTextAreaElement) el.rows = Math.max(2, el.value.split('\n').length);
    /* (an emptied field has nothing left in it, so that it shows what belongs there) */
    if (el.dataset.rich !== undefined && !el.textContent && !(e as InputEvent).isComposing) el.textContent = '';
    take(el);
  });
  list.addEventListener('change', e => { const w = (e.target as HTMLElement).dataset.wide; if (w) { const [i, j] = w.split('.').map(Number); sheets[i].sections[j].wide = (e.target as HTMLInputElement).checked; commit(); } });
  list.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return;
    const { up, down, rm } = b.dataset;
    if (b.dataset.do) { change(b.dataset.do, b.dataset.at!); return; }
    if (rm !== undefined) {
      const spot = [...list.querySelectorAll<HTMLElement>('[data-rm]')].indexOf(b); remove(rm); draw();
      const all = list.querySelectorAll<HTMLElement>('[data-rm]'), next = all[Math.min(spot, all.length - 1)]; here = next ? `${next.dataset.rm}:` : '';
      (e.detail ? list : next ?? list).focus({ preventScroll: true }); commit(); return;
    }
    const at = up ?? down; if (at === undefined) return;
    const to = move(at, up === undefined ? 1 : -1), act = up === undefined ? 'down' : 'up'; draw(); here = `${to}:`;
    const same = list.querySelector<HTMLButtonElement>(`[data-${act}="${to}"]`), go = same?.disabled ? list.querySelector<HTMLElement>(`[data-rm="${to}"]`) : same;
    go?.focus({ preventScroll: true }); go?.scrollIntoView({ block: 'nearest' }); commit();
  });
  /** The field above or below: in a table the cell, else the one before or after. */
  const beside = (el: HTMLElement, by: number) => {
    const c = /^(.*:c)(\d+),(\d+)$/.exec(el.dataset.p!), cell = c && field(`${c[1]}${Number(c[2]) + by},${c[3]}`); if (cell) return cell;
    let all = [...list.querySelectorAll<HTMLElement>('[data-p]')]; if (c) all = all.filter(x => x === el || !x.dataset.p!.startsWith(c[1]));
    return all[all.indexOf(el) + by];
  };
  const onEdge = (el: HTMLElement, by: number) => {
    if (typedIn(el)) return el instanceof HTMLInputElement;
    const s = selected(el); if (!s || s[0] !== s[1]) return false;
    const r = getSelection()!.getRangeAt(0).getClientRects()[0], q = el.getBoundingClientRect(); if (!r) return by < 0 ? !s[0] : s[0] === el.textContent!.length;
    return by < 0 ? r.top - q.top < r.height * 1.2 : q.bottom - r.bottom < r.height * 1.2;
  };
  const enter = (el: HTMLElement): boolean => {
    const p = el.dataset.p!, f = p.split(':')[1], b = partAt(p);
    if (el instanceof HTMLTextAreaElement) return false;
    if (b?.k === 'list') {
      /* at the end of an item, an empty one that is there already is the next */
      const n = Number(f.slice(1)), next = b.items[n + 1]?.text === '' && selected(el)?.[0] === words(el).length ? field(`${p.split(':')[0]}:i${n + 1}`) : null;
      if (next) focus(next); else if (words(el)) splitItem(el); return true;
    }
    if (b?.k === 'table') { const below = field(p.replace(/c(\d+),/, (_w, y) => `c${Number(y) + 1},`)); if (below) focus(below); else { change('row+', p.split(':')[0]); focusAt(here.replace(/,0$/, `,${f.split(',')[1]}`)); } return true; }
    if (b?.k === 'flow' && f[0] === 'b') {
      const next = field(`${p.split(':')[0]}:b${Number(f.slice(1)) + 1}`); if (next && !words(next)) { focus(next); return true; }
      if (words(el)) change('box', p.split(':')[0]); return true;
    }
    if (typedIn(el)) { const next = beside(el, 1); if (next) focus(next); return true; }
    insert(el, '\n'); return true;
  };
  list.addEventListener('keydown', e => {
    const el = target(e); if (!el || e.isComposing) return; const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); mark('b'); return; }
    if (mod || e.altKey) return;
    if (e.key === 'Enter') { if (enter(el)) e.preventDefault(); return; }
    if (e.key === 'Backspace') { if (back(el)) e.preventDefault(); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) { const by = e.key === 'ArrowUp' ? -1 : 1, next = onEdge(el, by) ? beside(el, by) : null; if (next) { e.preventDefault(); focus(next); } return; }
    const b = partAt(el.dataset.p!);
    if (e.key === 'Tab' && b?.k === 'list') {
      /* one step in, no further than under the item before; where it can go no further, Tab goes on as anywhere */
      const n = Number(el.dataset.p!.split(':i')[1]), it = b.items[n], to = it.depth + (e.shiftKey ? -1 : 1), caret = selected(el)?.[1] ?? 0;
      if (to < 0 || to > 2 || (!e.shiftKey && (!n || to > b.items[n - 1].depth + 1))) return;
      e.preventDefault(); it.depth = to; redraw(el.dataset.p!.split(':')[0]); focusAt(here, caret); commit();
    }
  });
  list.addEventListener('beforeinput', e => {
    const el = target(e); if (!el) return;
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); step(e.inputType === 'historyUndo' ? -1 : 1); return; }
    if (el.dataset.rich === undefined || e.isComposing) return;
    /* (a phone's keyboard may send only this, without the key) */
    if (/^insert(Paragraph|LineBreak)$/.test(e.inputType)) { e.preventDefault(); enter(el); }
    else if (e.inputType === 'deleteContentBackward' && back(el)) e.preventDefault();
    else if (/^format/.test(e.inputType)) e.preventDefault();
  });
  list.addEventListener('drop', e => { if (target(e)?.dataset.rich !== undefined) e.preventDefault(); });
  list.addEventListener('paste', e => {
    const el = target(e); if (!el || el.dataset.rich === undefined) return;
    e.preventDefault(); const s = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''), b = partAt(el.dataset.p!); if (!s) return;
    const rows = s.split('\n').filter(l => l.trim());
    /* lines pasted into a list are items (their own bullets go), cells pasted into a table are cells */
    if (b?.k === 'list' && rows.length > 1) { splitItem(el, rows.map(l => l.trim().replace(/^([-*•–]|\d+[.)])\s+/, ''))); return; }
    if (b?.k === 'table' && /[\t\n]/.test(s)) {
      const at = el.dataset.p!.split(':')[0], [y, x] = el.dataset.p!.split(':c')[1].split(',').map(Number);
      s.split('\n').forEach((l, dy) => l.split('\t').forEach((c, dx) => { const r = b.rows[y + dy] ??= []; while (r.length < x + dx) r.push(''); r[x + dx] = writeText([{ t: c.trim() }]); }));
      redraw(at); focusAt(here); commit(); return;
    }
    insert(el, b?.k === 'table' || b?.k === 'list' ? s.replace(/\s*\n\s*/g, ' ') : s);
  });

  draw();
  return {
    sheets: () => sheets,
    load: s => { sheets = filled(s); here = ''; draw(); list.focus({ preventScroll: true }); list.scrollIntoView({ block: 'nearest' }); commit(); },
    goTo: p => { const s = sheets[placeOf(p)[0]]?.sections[placeOf(p)[1]]; focusAt(s && alone(s) ? `${p.split('.').slice(0, 2).join('.')}.0` : p); },
    undo: () => step(-1), redo: () => step(1),
  };
}
