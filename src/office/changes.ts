// Reading, changing and checking a Word, Excel or PowerPoint file with no window: pdfbrick office (the command line) and
// AI apps (mcp.rs). A list of changes is made as a whole or not at all: one that cannot be made is named with why, and no
// file is written. Every number in a change (a block, a slide, an item) is the one reading the file gave: earlier changes
// in the list do not move them. The file is written as the windows write it (write-file.ts), so what was not changed stays
// as Office wrote it, and it is read again afterwards to see that it says what it should.
import { same as pairs } from './pairs';
import type { DFrame, DPage } from '../draw/model';
import { uid } from '../draw/model';
import { esc } from '../app/dom';
import { STYLES } from '../text/word';
import { REV_DEL, REV_INS } from './docx-io';
import { kindOf, slideSig, type OfficeKind } from './origin';
import { notesText, setNotesText } from './speaker-notes';
import { addr, Calc, Err, parseRef, same15, type Val } from './formula';
import { bookCalc, filled, shownText } from './book-calc';
import { key, newSheet, readXlsx, sheetNameProblem, type Sheet, type Style } from './sheet-io';
import { partOf } from '../app/hidden-part';
import { deckFile, wordFile, workbookFile } from './write-file';
import { linesOf } from './text-size';

type File = { name: string; bytes: Uint8Array };
export type Change = Record<string, unknown> & { do: string };
export interface Done { change: number; do: string; where: string; before?: string; after?: string }
export interface Problem { where: string; problem: string }

/** Why one change of the list cannot be made. */
class No extends Error {}
const no = (s: string): never => { throw new No(s); };

// ---------------------------------------------------------------- a change's own values
/** What each change takes: a name with ? may be left out. A name it does not take is refused, never passed over. */
export const TAKES: Record<OfficeKind, Record<string, string[]>> = {
  docx: {
    replace_text: ['find', 'with'], set_text: ['block', 'item?', 'row?', 'column?', 'text'],
    insert: ['after', 'kind', 'text?', 'items?', 'rows?'], delete: ['block'],
  },
  xlsx: {
    set: ['sheet?', 'cell', 'value'], set_range: ['sheet?', 'cell', 'rows'], clear: ['sheet?', 'range'],
    format: ['sheet?', 'range', 'bold?', 'italic?', 'color?', 'fill?', 'align?', 'number?', 'wrap?'],
    add_sheet: ['name'],
  },
  pptx: {
    replace_text: ['find', 'with'], set_text: ['slide', 'item', 'row?', 'column?', 'text'], place: ['slide', 'item', 'x?', 'y?', 'w?', 'h?'],
    delete_item: ['slide', 'item'], set_notes: ['slide', 'text'], add_slide: ['after', 'title', 'lines?', 'notes?'], delete_slide: ['slide'],
  },
};
const str = (c: Change, k: string): string => (typeof c[k] === 'string' ? c[k] as string : no(`${k} must be text`));
const whole = (c: Change, k: string, min = 1): number => { const n = c[k]; return typeof n === 'number' && Number.isInteger(n) && n >= min ? n : no(`${k} must be a whole number${min ? '' : ' (0: at the start)'}`); };
const number = (c: Change, k: string): number => (typeof c[k] === 'number' && Number.isFinite(c[k]) ? c[k] as number : no(`${k} must be a number`));
const lines = (c: Change, k: string): string[] => { const l = c[k]; return Array.isArray(l) && l.length && l.every(x => typeof x === 'string') ? l as string[] : no(`${k} must be a list of texts`); };
/** The changes as given, looked at before any is made. */
export function readChanges(raw: unknown, kind: OfficeKind): Change[] {
  const list = typeof raw === 'string' ? (() => { try { return JSON.parse(raw) as unknown; } catch { throw new Error('the changes are not JSON: a list such as [{"do":"replace_text","find":"2025","with":"2026"}]'); } })() : raw;
  if (!Array.isArray(list) || !list.length) throw new Error('give a list with at least one change');
  if (list.length > 5000) throw new Error('at most 5,000 changes at a time');
  list.forEach((c, i) => {
    const why = (s: string) => { throw new Error(`change ${i + 1}: ${s}`); }, all = TAKES[kind];
    if (!c || typeof c !== 'object' || Array.isArray(c) || typeof (c as Change).do !== 'string') why('it needs "do"');
    const x = c as Change, takes = Object.hasOwn(all, x.do) ? all[x.do] : undefined;
    if (!takes) return why(`a .${kind} file has no change called ${x.do}; it has ${Object.keys(all).join(', ')}`);
    for (const k of Object.keys(x)) if (k !== 'do' && !takes.some(q => q.replace('?', '') === k)) why(`${x.do} does not take ${k}; it takes ${takes.map(q => q.replace('?', '')).join(', ')}`);
    for (const q of takes) if (!q.endsWith('?') && x[q] === undefined) why(`${x.do} needs ${q}`);
  });
  return list as Change[];
}

// ---------------------------------------------------------------- words inside formatted text
/** Marks a text is not changed across: a field, a note, a formula or a form control is more than its letters. */
const FIXED = '[data-field],[data-fn],[data-ref],[data-xref],[data-cite],[data-eq],[data-cc],[data-toc],[data-chart],[data-txbx],svg,math';
type Piece = { n: Text; at: number; fixed: boolean };
/** A paragraph's own words (not those of a list inside it, nor words already marked deleted). */
function pieces(el: Element): { text: string; list: Piece[] } {
  const list: Piece[] = []; let text = '';
  const walk = (n: Node) => {
    if (n.nodeType === 3) { const x = n as Text; list.push({ n: x, at: text.length, fixed: !!x.parentElement?.closest(FIXED) && x.parentElement.closest(FIXED) !== el }); text += x.data; return; }
    if (n.nodeType !== 1) return;
    const e = n as Element; if (n !== el && (e.matches('del[data-rev]') || /^(UL|OL|TABLE)$/.test(e.tagName))) return;
    if (e.tagName === 'BR') text += '\n';
    n.childNodes.forEach(walk);
  };
  walk(el);
  return { text, list };
}
const wordsIn = (el: Element) => pieces(el).text.replace(/\u00a0/g, ' ');
const AI = 'AI (PDFBrick)';
/* who the marks being made are by, and the places an AI app may not change (hidden-part.ts) */
let by = AI, shut: ReturnType<typeof partOf> = () => false;
function mark(tag: 'ins' | 'del'): HTMLElement {
  const e = document.createElement(tag);
  e.dataset.rev = '1'; e.dataset.author = by; e.dataset.date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  e.setAttribute('style', tag === 'ins' ? REV_INS : REV_DEL);
  return e;
}
/** Puts `to` in the place of the letters from `a` to `b`, in the look of the first of them. `track`: as a deletion and an
 *  insertion the person can accept or reject. */
function swap(el: Element, a: number, b: number, to: string, track: boolean): void {
  const { list } = pieces(el), hit = list.filter(p => p.at < b && p.at + p.n.data.length > a);
  if (hit.some(p => p.fixed) || (a === b && list.some(p => p.fixed && p.at < a && p.at + p.n.data.length > a))) no('the words are part of a field, a note, a formula or a form control, which PDFBrick does not change from here');
  if (!hit.length) {
    const near = [...list].reverse().find(p => !p.fixed && p.at + p.n.data.length === a) ?? list.find(p => !p.fixed && p.at === a) ?? list.find(p => !p.fixed), put = document.createTextNode(to);
    const add: Node = track ? mark('ins') : put; if (track) (add as Element).append(put);
    if (!to) return;
    if (!near) { const inner = el.querySelector('span:not([data-rev])') ?? el; inner.querySelector(':scope > br:only-child')?.remove(); inner.append(add); return; }
    const cut = Math.max(0, Math.min(near.n.data.length, a - near.at)), rest = near.n.splitText(cut); rest.before(add); return;
  }
  let first: Node | null = null, last: Node | null = null;
  for (const p of hit) {
    const from = Math.max(0, a - p.at), end = Math.min(p.n.data.length, b - p.at); let mid = p.n;
    if (end < mid.data.length) mid.splitText(end);
    if (from) mid = mid.splitText(from);
    /* (words this AI's own earlier change put in are changed, not marked deleted) */
    if (track && !mid.parentElement?.closest('ins[data-rev]')) { const d = mark('del'); mid.replaceWith(d); d.append(mid); first ??= d; last = d; }
    else { first ??= mid; last = mid; if (mid !== first) mid.remove(); else mid.data = ''; }
  }
  if (!to) return;
  const put = document.createTextNode(to), inside = (first as Element).nodeType === 3;
  if (inside) { (first as Text).data = to; return; }
  const add = mark('ins'); add.append(put); (last as Element).after(add);
}
/* (words whole, a number with its commas too, so a reviewer reads 2025 → 2026 and not 5 → 6) */
const TOKEN = /[\p{L}\p{N}\p{M}]+(?:[.,:'’-][\p{L}\p{N}\p{M}]+)*|\s+|[^\p{L}\p{N}\p{M}\s]/gu;
/** A paragraph's words changed to `to`: only the words that differ are touched, so the look of the rest stays. */
function setWords(el: Element, to: string, track: boolean): void {
  const was = pieces(el).text; if (was === to) return;
  const A = was.match(TOKEN) ?? [], B = to.match(TOKEN) ?? [], hunks: { a: number; b: number; to: string }[] = []; let i = 0, j = 0, at = 0;
  for (const [p, q] of [...pairs(A, B), [A.length, B.length] as [number, number]]) {
    const gone = A.slice(i, p).join(''), put = B.slice(j, q).join(''), last = hunks[hunks.length - 1];
    if (gone || put) { /* (only a space or a sign between two that differ: one change, easier to read) */ const between = last ? was.slice(last.b, at) : ''; if (last && !/[\p{L}\p{N}]/u.test(between) && between.length < 3) { last.b = at + gone.length; last.to += between + put; } else hunks.push({ a: at, b: at + gone.length, to: put }); }
    at += gone.length + (A[p]?.length ?? 0); i = p + 1; j = q + 1;
  }
  /* (hardly a word in common: the sentence as a whole reads better) */
  const kept = was.length - hunks.reduce((n, h) => n + h.b - h.a, 0), all = hunks.length > 2 && kept < was.length * 0.35 ? [{ a: hunks[0].a, b: hunks[hunks.length - 1].b, to: to.slice(hunks[0].a, to.length - (was.length - hunks[hunks.length - 1].b)) }] : hunks;
  for (const h of all.reverse()) swap(el, h.a, h.b, h.to, track);
}
/** Every place that holds the words, changed; how many. */
function replaceIn(el: Element, find: string, to: string, track: boolean): number {
  let from = 0, n = 0;
  for (;;) {
    const text = wordsIn(el), at = text.indexOf(find, from); if (at < 0) return n;
    if (shut(text, at, find.length)) { from = at + 1; continue; }
    swap(el, at, at + find.length, to, track); from = at + to.length; n++;
  }
}
/** The same in a plain text. */
function replacedIn(text: string, find: string, to: string): { text: string; n: number } {
  let out = '', done = 0, n = 0;
  for (let at = text.indexOf(find); at >= 0;) { if (shut(text, at, find.length)) { at = text.indexOf(find, at + 1); continue; } out += text.slice(done, at) + to; done = at + find.length; n++; at = text.indexOf(find, done); }
  return { text: out + text.slice(done), n };
}
const parse = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
const clip = (s: string, most = 300) => (s.length > most ? `${s.slice(0, most)}…` : s);

// ---------------------------------------------------------------- Word
export interface Block { block: number; kind: string; text?: string; items?: string[]; rows?: string[][] }
const own = (el: Element, sel: string) => [...el.querySelectorAll(sel)];
const itemsOf = (el: Element) => own(el, 'li');
const rowsOf = (el: Element) => own(el, 'tr').filter(r => r.closest('table') === el).map(r => [...r.children].filter(c => /^T[DH]$/.test(c.tagName)));
const cellText = (c: Element) => { const ps = own(c, 'p,h1,h2,h3,h4,h5,h6,li'); return (ps.length ? ps : [c]).map(wordsIn).join('\n'); };
/** The document's blocks: its paragraphs, lists and tables, one after another. */
const blocksIn = (body: Element) => [...body.children].filter(e => !/^(BR|HR)$/.test(e.tagName) || !(e as HTMLElement).dataset.sect);
function blockOf(e: Element, n: number): Block {
  const d = (e as HTMLElement).dataset;
  if (d.sect !== undefined || d.break !== undefined) return { block: n, kind: d.sect !== undefined ? 'section break' : 'page break' };
  if (d.toc !== undefined) return { block: n, kind: 'table of contents' };
  if (e.tagName === 'TABLE') return { block: n, kind: 'table', rows: rowsOf(e).map(r => r.map(cellText)) };
  if (/^(UL|OL)$/.test(e.tagName)) return { block: n, kind: e.tagName === 'UL' ? 'bullets' : 'numbers', items: itemsOf(e).map(wordsIn) };
  const h = d.style === 'title' ? 'title' : d.style === 'subtitle' ? 'subtitle' : /^H([1-6])$/.exec(e.tagName) ? `heading ${e.tagName[1]}` : 'paragraph';
  return { block: n, kind: h, text: wordsIn(e) };
}
const INSERTS: Record<string, string> = { paragraph: 'normal', title: 'title', subtitle: 'subtitle', 'heading 1': 'h1', 'heading 2': 'h2', 'heading 3': 'h3', quote: 'quote' };
/** New text in the look the document gives its own (the same style's paragraph already there, else the style's usual one). */
function madeBlock(body: Element, c: Change, track: boolean): Element[] {
  const kind = str(c, 'kind'), put = (el: Element, s: string) => { if (track) { const m = mark('ins'); m.textContent = s; el.append(m); } else el.append(s); };
  const like = (style: string) => own(body, `:scope > [data-style="${style}"]`).find(e => wordsIn(e).trim()) as HTMLElement | undefined;
  const para = (style: string, s: string): HTMLElement => {
    const def = STYLES.find(x => x.id === style) ?? STYLES[0], same = like(style), e = document.createElement(def.tag), font = (same ?? like('normal'))?.querySelector<HTMLElement>('span[style*="font-family"]')?.style.fontFamily;
    e.dataset.style = style; e.setAttribute('style', same?.getAttribute('style') ?? def.css); if (same?.dataset.pstyle) e.dataset.pstyle = same.dataset.pstyle;
    if (font) { const f = document.createElement('span'); f.style.fontFamily = font; put(f, s); e.append(f); } else put(e, s);
    return e;
  };
  if (INSERTS[kind]) { const s = str(c, 'text'); if (/[\r\n]/.test(s)) no('text is one paragraph: use a change for each'); return [para(INSERTS[kind], s)]; }
  if (kind === 'bullets' || kind === 'numbers') {
    const l = document.createElement(kind === 'bullets' ? 'ul' : 'ol'), font = like('normal')?.querySelector<HTMLElement>('span[style*="font-family"]')?.style.fontFamily;
    for (const s of lines(c, 'items')) { const li = document.createElement('li'), f = document.createElement('span'); if (font) f.style.fontFamily = font; put(f, s); li.append(f); l.append(li); }
    return [l];
  }
  if (kind === 'table') {
    const rows = c.rows; if (!Array.isArray(rows) || !rows.length || !rows.every(r => Array.isArray(r) && r.length === (rows[0] as unknown[]).length && r.length && r.every(x => typeof x === 'string'))) return no('rows must be a list of rows of texts, all of one length');
    const same = own(body, ':scope > table')[0] as HTMLElement | undefined, tb = document.createElement('table');
    if (same) for (const a of ['data-style', 'data-grid', 'data-tstyle', 'data-fit']) { const v = same.getAttribute(a); if (v) tb.setAttribute(a, v); }
    tb.setAttribute('style', 'border-collapse:collapse;width:100%');
    const box = document.createElement('tbody'); tb.append(box);
    (rows as string[][]).forEach((r, i) => { const tr = document.createElement('tr'); box.append(tr); for (const s of r) { const td = document.createElement('td'); td.setAttribute('style', `padding:2px 5px;border:0.75px solid #8E95A1;vertical-align:top${i ? '' : `;width:${Math.round(100 / r.length)}%`}`); const p = para('normal', s); p.style.marginBottom = '0px'; if (!i) p.style.fontWeight = '700'; td.append(p); tr.append(td); } });
    return [tb];
  }
  return no(`kind must be one of ${[...Object.keys(INSERTS), 'bullets', 'numbers', 'table'].join(', ')}`);
}
/** The one paragraph a change names: a block, an item of a list, or a cell of a table. */
function paraAt(e: Element, c: Change): { el: Element; where: string } {
  const b = blockOf(e, c.block as number), at = `block ${b.block}`;
  if (b.kind === 'table') {
    if (c.row === undefined || c.column === undefined) return no(`${at} is a table: give row and column`);
    const cell = rowsOf(e)[whole(c, 'row') - 1]?.[whole(c, 'column') - 1]; if (!cell) return no(`${at} has no row ${c.row}, column ${c.column}`);
    const ps = own(cell, 'p,h1,h2,h3,h4,h5,h6,li'); if (ps.length > 1) return no('that cell holds more than one paragraph: use replace_text');
    return { el: ps[0] ?? cell, where: `${at}, row ${c.row}, column ${c.column}` };
  }
  if (b.items) { if (c.item === undefined) return no(`${at} is a list: give item`); const li = itemsOf(e)[whole(c, 'item') - 1]; return li ? { el: li.querySelector(':scope > p') ?? li, where: `${at}, item ${c.item}` } : no(`${at} has no item ${c.item}`); }
  if (b.text === undefined) return no(`${at} is a ${b.kind}: it has no text to change`);
  if (c.item !== undefined || c.row !== undefined || c.column !== undefined) return no(`${at} is a ${b.kind}: it has no items or rows`);
  return { el: e, where: at };
}
type Doc = { body: Element; flow: NonNullable<DFrame['flow']> };
async function openWord(f: File): Promise<Doc> {
  const [{ docxToHtml }, { rememberBases }, { wordPages }] = await Promise.all([import('./docx-io'), import('./origin'), import('./newfile')]);
  await (await import('./shown-pictures')).readyPictures(f.bytes); const d = docxToHtml(f.bytes); rememberBases(f.bytes, d.bases);
  const { page } = await wordPages(d.html, d.page);
  return { body: parse(page.frames[0].html), flow: page.frames[0].flow! };
}
/** A Word document's blocks, numbered as change_office takes them. */
export const wordBlocks = async (f: File): Promise<Block[]> => { if (await looked(f) !== 'docx') throw new Error(`${f.name}: a Word file is needed`); return blocksIn((await openWord(f)).body).map((e, i) => blockOf(e, i + 1)); };
function changeWord(d: Doc, list: Change[], track: boolean): Done[] {
  const blocks = blocksIn(d.body), gone = new Set<Element>(), end = new Map<Element | null, ChildNode>();
  const block = (c: Change) => { const e = blocks[whole(c, 'block') - 1]; if (!e) return no(`the document has ${blocks.length} blocks`); return gone.has(e) ? no(`block ${c.block} is deleted by an earlier change`) : e; };
  return each(list, c => {
    if (c.do === 'replace_text') {
      const find = str(c, 'find'), to = str(c, 'with'); if (!find) no('find is empty'); if (/[\r\n]/.test(find + to)) no('the words must be on one line');
      let n = 0; for (const e of own(d.body, 'p,h1,h2,h3,h4,h5,h6,li,td,th')) if (!gone.has(e) && !(/^(LI|TD|TH)$/.test(e.tagName) && e.querySelector('p,h1,h2,h3,h4,h5,h6,li'))) n += replaceIn(e, find, to, track);
      return n ? { where: `${n} ${n === 1 ? 'place' : 'places'}`, before: find, after: to } : no(`"${clip(find, 80)}" is not in the document's text (headers, footers and notes are not looked at)`);
    }
    if (c.do === 'set_text') { const { el, where } = paraAt(block(c), c), to = str(c, 'text'), before = wordsIn(el); if (/[\r\n]/.test(to)) no('text is one paragraph: use insert for more'); setWords(el, to, track); return { where, before, after: to }; }
    if (c.do === 'insert') {
      const n = whole(c, 'after', 0), at = n ? blocks[n - 1] ?? no(`the document has ${blocks.length} blocks`) : null, made = madeBlock(d.body, c, track);
      const last = end.get(at) ?? at; if (last) last.after(...made); else d.body.prepend(...made);
      end.set(at, made[made.length - 1]);
      const b = blockOf(made[0], 0); return { where: n ? `after block ${n}` : 'at the start', after: b.text ?? b.items?.join('\n') ?? b.rows!.map(r => r.join(' | ')).join('\n') };
    }
    const e = block(c), b = blockOf(e, c.block as number), before = b.text ?? b.items?.join('\n') ?? b.rows?.map(r => r.join(' | ')).join('\n');
    if (b.kind === 'section break') no(`block ${b.block} is a section break: PDFBrick does not delete it from here`);
    if (track && before !== undefined) { for (const x of [e, ...own(e, 'p,h1,h2,h3,h4,h5,h6,li,td,th')]) { const { text } = pieces(x); if (text && !x.querySelector('p,h1,h2,h3,h4,h5,h6,li')) swap(x, 0, text.length, '', true); } }
    else if (d.body.children.length < 2) no('a document keeps at least one block');
    else { /* (its place is held, for a change that puts something after it) */ const place = document.createComment('gone'); e.replaceWith(place); if (!end.has(e)) end.set(e, place); }
    gone.add(e);
    return { where: `block ${b.block}`, before };
  });
}

// ---------------------------------------------------------------- Excel
const toRange = (s: string) => { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?$/.exec(s.trim()), a = m && parseRef(`${m[1]}${m[2]}`), b = m?.[3] ? parseRef(`${m[3]}${m[4]}`) : a; return a && b ? { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } : null; };
const box = (c: Change, k: string) => toRange(str(c, k)) ?? no(`${k}: write it like B2${k === 'range' ? ' or B2:D9' : ''}`);
/** A value as it stands in a cell: a number, yes or no, or a text taken as typed (=SUM(A1:A9) is a formula, '007 a text). */
const typed = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'boolean' ? String(v).toUpperCase() : v === null ? '' : no('a value is a text, a number, true, false or null'));
const HEX = /^#[0-9a-f]{6}$/i, FORMATS = ['general', 'number', 'currency', 'percent', 'date', 'time', 'text'];
async function changeBook(book: Sheet[], calc: Calc, list: Change[]): Promise<{ done: Done[]; touched: [string, number, number][] }> {
  const P = await import('./sheet-protect'), touched: [string, number, number][] = [], arrays = new Map<Sheet, [number, number, number, number][]>();
  const sheet = (c: Change) => (c.sheet === undefined ? book[0] : book.find(s => s.name === str(c, 'sheet')) ?? no(`there is no sheet called ${clip(String(c.sheet), 40)}; there is ${book.map(s => s.name).join(', ')}`));
  const pivots = (s: Sheet) => arrays.get(s) ?? arrays.set(s, (s.pivots ?? []).flatMap(p => { const b = toRange((p as { ref?: string }).ref ?? ''); return b ? [[b.r1, b.c1, b.r2, b.c2] as [number, number, number, number]] : []; })).get(s)!;
  const put = (s: Sheet, r: number, c: number, v: string) => {
    if (r > 1_048_575 || c > 16_383) no('that is past the last cell Excel has');
    if (P.locked(s, r, c)) no(`${addr(r, c)} is locked: ${s.name} is protected`);
    if (pivots(s).some(([a, b, x, y]) => r >= a && r <= x && c >= b && c <= y)) no(`${addr(r, c)} is part of a pivot table`);
    if (s.merges?.some(m => { const b = toRange(m)!; return b && r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2 && (r !== b.r1 || c !== b.c1); })) no(`${addr(r, c)} is inside merged cells: only their first cell holds a value`);
    if (v.length > 32_767) no('a cell holds at most 32,767 characters');
    if (v) s.cells.set(key(r, c), v); else s.cells.delete(key(r, c));
    touched.push([s.name, r, c]);
  };
  const done = each(list, c => {
    if (c.do === 'add_sheet') { const name = str(c, 'name'), why = sheetNameProblem(name, book.map(s => s.name)); if (why) no(why); book.push(newSheet(name)); calc.reset(); return { where: name }; }
    const s = sheet(c);
    if (c.do === 'set') { const b = box(c, 'cell'); if (b.r1 !== b.r2 || b.c1 !== b.c2) no('cell is one cell: use set_range'); const before = s.cells.get(key(b.r1, b.c1)) ?? '', v = typed(c.value); put(s, b.r1, b.c1, v); return { where: `${s.name}!${addr(b.r1, b.c1)}`, before, after: v }; }
    if (c.do === 'set_range') {
      const b = box(c, 'cell'), rows = c.rows; if (!Array.isArray(rows) || !rows.length || !rows.every(r => Array.isArray(r) && r.length)) return no('rows must be a list of rows of values');
      const wide = Math.max(...(rows as unknown[][]).map(r => r.length)); if (rows.length * wide > 500_000) no('at most 500,000 cells in one change');
      (rows as unknown[][]).forEach((r, i) => r.forEach((v, j) => put(s, b.r1 + i, b.c1 + j, typed(v))));
      return { where: `${s.name}!${addr(b.r1, b.c1)}:${addr(b.r1 + rows.length - 1, b.c1 + wide - 1)}`, after: `${rows.length} rows` };
    }
    const b = box(c, 'range'), where = `${s.name}!${addr(b.r1, b.c1)}${b.r1 === b.r2 && b.c1 === b.c2 ? '' : `:${addr(b.r2, b.c2)}`}`;
    if (c.do === 'clear') { let n = 0; for (const k of [...s.cells.keys()]) { const [r, q] = k.split(',').map(Number); if (r >= b.r1 && r <= b.r2 && q >= b.c1 && q <= b.c2) { put(s, r, q, ''); n++; } } return { where, before: `${n} cells with something in them` }; }
    if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 200_000) no('at most 200,000 cells in one format');
    if (P.forbids(s, 'formatCells')) no(`${s.name} is protected against formatting`);
    const set: Partial<Style> = {}, flag = (k: string) => (typeof c[k] === 'boolean' ? c[k] as boolean : no(`${k} is true or false`)), colour = (k: string) => (HEX.test(str(c, k)) ? str(c, k).toUpperCase() : no(`${k}: write it like #1F3763`));
    if (c.bold !== undefined) set.b = flag('bold'); if (c.italic !== undefined) set.i = flag('italic'); if (c.wrap !== undefined) set.wrap = flag('wrap') || undefined;
    if (c.color !== undefined) set.color = colour('color'); if (c.fill !== undefined) set.fill = colour('fill');
    if (c.align !== undefined) set.align = ['left', 'center', 'right'].includes(str(c, 'align')) ? c.align as Style['align'] : no('align is left, center or right');
    if (c.number !== undefined) set.fmt = FORMATS.includes(str(c, 'number')) ? c.number as Style['fmt'] : no(`number is one of ${FORMATS.join(', ')}`);
    if (!Object.keys(set).length) no('say what to set: bold, italic, color, fill, align, number or wrap');
    for (let r = b.r1; r <= b.r2; r++) for (let q = b.c1; q <= b.c2; q++) { const k = key(r, q), st = { ...s.styles.get(k), ...set }; if (set.fmt) delete st.xl; s.styles.set(k, st as Style); }
    return { where, after: Object.entries(c).filter(([k]) => !['do', 'sheet', 'range'].includes(k)).map(([k, v]) => `${k} ${String(v)}`).join(', ') };
  });
  calc.reset();
  return { done, touched };
}

// ---------------------------------------------------------------- PowerPoint
export interface Item { item: number; kind: string; x: number; y: number; w: number; h: number; text?: string; rows?: string[][]; fixed?: true }
export interface Slide { slide: number; title: string; hidden?: true; items: Item[]; notes?: string }
const round = (n: number) => Math.round(n * 10) / 10;
type Thing = { id: string; frame?: DFrame; any: { x: number; y: number; w?: number; h?: number }; of: keyof Pick<DPage, 'frames' | 'pics' | 'tables' | 'boxes' | 'texts'> };
/** What stands on a slide, by the number PowerPoint has for each (the slide master's own things are left out). */
function thingsOn(p: DPage): Map<number, Thing> {
  const out = new Map<number, Thing>(), ids = (p.spids ?? {}) as Record<string, number>; let next = Math.max(0, ...Object.values(ids)) + 1;
  for (const of of ['frames', 'tables', 'boxes', 'texts', 'pics'] as const) for (const x of p[of]) {
    if (x.id.startsWith('LY') || (x as { layer?: string }).layer === 'notes') continue;
    let n = ids[x.id] ?? next++; while (out.has(n)) n = next++;
    out.set(n, { id: x.id, any: x as Thing['any'], of, ...(of === 'frames' ? { frame: x as DFrame } : {}) });
  }
  return out;
}
const parasOf = (html: string) => { const b = parse(html), l = own(b, 'p,li,h1,h2,h3,h4,h5,h6').filter(e => !(e.tagName === 'LI' && e.querySelector(':scope > p'))); return { b, l: l.length ? l : [b] }; };
const frameText = (f: DFrame) => parasOf(f.html).l.map(wordsIn).join('\n');
const kept = (t: Thing) => t.id.startsWith('KP') || !!t.frame?.src;
function slideOf(p: DPage, n: number): Slide {
  const items = [...thingsOn(p)].map(([item, t]): Item => {
    const x = t.any, f = t.frame, tb = t.of === 'tables' ? p.tables.find(q => q.id === t.id) : undefined, w = tb ? tb.cols.reduce((a, b) => a + b, 0) : x.w ?? 0, c = t.of === 'boxes';
    return { item, kind: f ? (f.src?.startsWith('ppt/charts/') ? 'chart' : f.src ? 'SmartArt' : /^(ctrT|t)itle/.test(f.ph ?? '') ? 'title' : f.ph ? 'placeholder' : 'text') : ({ pics: 'picture', tables: 'table', boxes: 'shape', texts: 'text', frames: 'text' } as const)[t.of],
      x: round(c ? x.x - w / 2 : x.x), y: round(c ? x.y - (x.h ?? 0) / 2 : x.y), w: round(w), h: round(x.h ?? 0),
      ...(f ? { text: frameText(f) } : tb ? { rows: tb.rows } : 'text' in x ? { text: String(x.text) } : {}), ...(kept(t) ? { fixed: true as const } : {}) };
  });
  return { slide: n, title: items.find(i => i.kind === 'title')?.text ?? '', ...(p.hidden ? { hidden: true as const } : {}), items, ...(notesText(p) ? { notes: notesText(p) } : {}) };
}
/** A text box's lines changed: a line keeps its look, one more takes the look of the last. */
function setLines(f: DFrame, text: string): void {
  const { b, l } = parasOf(f.html), to = text.split(/\r?\n/);
  to.forEach((s, i) => { if (l[i]) return setWords(l[i], s, false); const e = l[l.length - 1].cloneNode(true) as Element; if (e.tagName === 'BODY') no('that text box takes one line'); e.querySelectorAll('ul,ol').forEach(x => x.remove()); setWords(e, s, false); l[l.length - 1].after(e); l.push(e); });
  for (const e of l.slice(to.length)) e.remove();
  own(b, 'ul,ol').forEach(x => { if (!x.querySelector('li')) x.remove(); });
  f.html = b.innerHTML;
}
type Deck = { pages: DPage[]; size: { w: number; h: number }; sigs: Map<string, string> };
async function openDeck(f: File): Promise<Deck & { missing: number }> {
  const { pptxToSlides, picturesToPng } = await import('./pptx-io'), d = pptxToSlides(f.bytes);
  if (!d.slides.length) throw new Error('none of its slides could be read (the file is damaged, or has none)');
  /* (the pictures only need making when a slide is written; which slides changed is told from how they were read) */
  if (typeof OffscreenCanvas !== 'undefined') await picturesToPng(d.slides, d.turns, d.crops);
  return { pages: d.slides, size: d.size, sigs: new Map(d.slides.filter(p => p.slide).map(p => [p.slide!, slideSig(p)])), missing: d.missing };
}
function changeDeck(d: Deck, list: Change[]): Done[] {
  const was = [...d.pages], after = new Map<DPage | null, DPage>(), things = new Map(was.map(p => [p, thingsOn(p)]));
  const page = (c: Change) => { const p = was[whole(c, 'slide') - 1]; if (!p) return no(`the deck has ${was.length} slides`); return d.pages.includes(p) ? p : no(`slide ${c.slide} is deleted by an earlier change`); };
  const thing = (p: DPage, c: Change) => { const x = things.get(p)!.get(whole(c, 'item', 0)); return x && p[x.of].some(q => q.id === x.id) ? x : no(`slide ${c.slide} has no item ${c.item}; it has ${[...things.get(p)!.keys()].join(', ') || 'none'}`); };
  return each(list, c => {
    if (c.do === 'replace_text') {
      const find = str(c, 'find'), to = str(c, 'with'); if (!find) no('find is empty'); if (/[\r\n]/.test(find + to)) no('the words must be on one line');
      let n = 0;
      for (const p of d.pages) {
        for (const f of p.frames) { if (f.id.startsWith('LY') || f.id.startsWith('KP') || f.src) continue; const { b, l } = parasOf(f.html); const k = l.reduce((m, e) => m + replaceIn(e, find, to, false), 0); if (k) { f.html = b.innerHTML; n += k; } }
        for (const x of p.tables) x.rows = x.rows.map(r => r.map(s => { const k = replacedIn(s, find, to); n += k.n; return k.text; }));
        for (const x of [...p.boxes, ...p.texts]) if (!x.id.startsWith('KP') && !x.id.startsWith('LY')) { const k = replacedIn(x.text, find, to); if (k.n) { x.text = k.text; n += k.n; } }
      }
      return n ? { where: `${n} ${n === 1 ? 'place' : 'places'}`, before: find, after: to } : no(`"${clip(find, 80)}" is not on the slides (charts, SmartArt and notes are not looked at)`);
    }
    if (c.do === 'add_slide') {
      const n = whole(c, 'after', 0), at = n ? was[n - 1] ?? no(`the deck has ${was.length} slides`) : null, { w, h } = d.size, title = str(c, 'title'), rows = c.lines === undefined ? [] : lines(c, 'lines');
      if (/[\r\n]/.test(title)) no('title is one line');
      const like = (ph: RegExp) => was.flatMap(p => p.frames).find(f => ph.test(f.ph ?? '') && !f.src), t = like(/^title/), b = like(/^(obj|body):1$/);
      const frame = (from: DFrame | undefined, ph: string, y: number, fh: number, html: string): DFrame => ({ id: uid('TF:'), ph, x: from?.x ?? w * 0.06, y: from?.y ?? h * y, w: from?.w ?? w * 0.88, h: from?.h ?? h * fh, html });
      const size = (f: DFrame | undefined, or: number) => Number(/font-size:\s*([\d.]+)px/.exec(f?.html ?? '')?.[1] ?? or);
      const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [frame(t, 'title', 0.06, 0.15, `<p style="font-size:${size(t, 32)}px;line-height:1.1;margin:0">${esc(title)}</p>`)] };
      if (rows.length) p.frames.push(frame(b, 'obj:1', 0.25, 0.62, `<ul style="margin:0;padding-left:22px">${rows.map(s => `<li style="font-size:${size(b, 20)}px;line-height:1.1">${esc(s)}</li>`).join('')}</ul>`));
      if (c.notes !== undefined) setNotesText(p, str(c, 'notes'));
      const last = after.get(at) ?? at, i = last ? d.pages.indexOf(last) : -1; if (last && i < 0) no(`slide ${n} is deleted by an earlier change`);
      d.pages.splice(i + 1, 0, p); after.set(at, p);
      return { where: n ? `after slide ${n}` : 'at the start', after: [title, ...rows].join('\n') };
    }
    const p = page(c), at = `slide ${c.slide}`;
    if (c.do === 'delete_slide') { if (d.pages.length < 2) no('a deck keeps at least one slide'); d.pages.splice(d.pages.indexOf(p), 1); return { where: at, before: slideOf(p, 0).title }; }
    if (c.do === 'set_notes') { const before = notesText(p); setNotesText(p, str(c, 'text')); return { where: `${at}, notes`, before, after: str(c, 'text') }; }
    const x = thing(p, c), where = `${at}, item ${c.item}`;
    if (c.do === 'delete_item') { if (x.id.startsWith('KP')) no(`item ${c.item} is one PDFBrick keeps as PowerPoint made it: it cannot delete it from here`); const l = p[x.of] as { id: string }[]; const before = x.frame ? frameText(x.frame) : undefined; l.splice(l.findIndex(q => q.id === x.id), 1); return { where, before }; }
    if (x.id.startsWith('KP') || (c.do === 'set_text' && x.frame?.src)) no(`item ${c.item} is one PDFBrick keeps as PowerPoint made it: it cannot change it from here`);
    if (c.do === 'place') {
      const q = x.any, mid = x.of === 'boxes'; if (['x', 'y', 'w', 'h'].every(k => c[k] === undefined)) no('give x, y, w or h, in points');
      const old = slideOf(p, 0).items.find(i => i.item === c.item)!, w = c.w === undefined ? old.w : number(c, 'w'), h = c.h === undefined ? old.h : number(c, 'h');
      if ((c.w !== undefined || c.h !== undefined) && (x.of === 'tables' || x.of === 'texts')) no('a table is moved, not made another size, from here');
      if (w < 1 || h < 0) no('w and h must be more than 0');
      const l = c.x === undefined ? old.x : number(c, 'x'), t = c.y === undefined ? old.y : number(c, 'y');
      /* (a number PowerPoint has no room for makes a file it cannot open) */
      if ([l, t, w, h].some(v => Math.abs(v) > 10_000)) no('x, y, w and h are points: at most 10,000');
      if (c.w !== undefined) q.w = w; if (c.h !== undefined) q.h = h;
      if (c.x !== undefined || (mid && c.w !== undefined)) q.x = mid ? l + w / 2 : l; if (c.y !== undefined || (mid && c.h !== undefined)) q.y = mid ? t + h / 2 : t;
      return { where, before: `${old.x}, ${old.y}, ${old.w} by ${old.h}`, after: `${round(l)}, ${round(t)}, ${round(w)} by ${round(h)}` };
    }
    const to = str(c, 'text');
    if (x.of === 'tables') { const tb = p.tables.find(q => q.id === x.id)!, r = whole(c, 'row') - 1, k = whole(c, 'column') - 1; if (tb.rows[r]?.[k] === undefined) no(`that table has no row ${c.row}, column ${c.column}`); const before = tb.rows[r][k]; tb.rows[r][k] = to; return { where: `${where}, row ${c.row}, column ${c.column}`, before, after: to }; }
    if (x.of === 'pics') return no(`item ${c.item} is a picture: it has no text`);
    if (!x.frame) { const q = x.any as unknown as { text: string }, before = q.text; q.text = to; return { where, before, after: to }; }
    const before = frameText(x.frame); setLines(x.frame, to); return { where, before, after: to };
  });
}

/** Makes each change in turn; the first that cannot be made stops them all. */
function each(list: Change[], make: (c: Change) => Omit<Done, 'change' | 'do'>): Done[] {
  return list.map((c, i) => {
    try { const d = make(c); return { change: i + 1, do: c.do, where: d.where, ...(d.before === undefined ? {} : { before: clip(d.before) }), ...(d.after === undefined ? {} : { after: clip(d.after) }) }; }
    catch (e) { if (e instanceof No) throw new Error(`change ${i + 1} (${c.do}): ${e.message}. Nothing was changed.`); throw e; }
  });
}

// ---------------------------------------------------------------- the file as a whole
const kindIn = (f: File): OfficeKind => { const k = kindOf(f.name); if (!k) throw new Error(`${f.name}: a .docx, .xlsx or .pptx file is needed`); return k; };
async function looked(f: File): Promise<OfficeKind> { const k = kindIn(f); (await import('../formats/open')).checkContents(f); return k; }

export interface ReadWant { /** Excel: the sheet; PowerPoint: the slide, from 1 */ sheet?: string; range?: string; from?: number; most?: number }
/** What a file says, in pieces a change can name. Long files stop and say where to go on (`next`). */
export async function readOffice(f: File, want: ReadWant = {}): Promise<Record<string, unknown>> {
  const kind = await looked(f), most = want.most ?? 40_000, from = Math.max(1, want.from ?? 1); let size = 0;
  /* whole pieces until the answer is full; one longer than an answer is given alone */
  const fill = <T>(all: T[]): { list: T[]; next?: number } => { const list: T[] = []; for (let i = from - 1; i < all.length; i++) { const n = JSON.stringify(all[i]).length; if (list.length && size + n > most) return { list, next: i + 1 }; list.push(all[i]); size += n; } return { list }; };
  if (kind === 'docx') {
    const d = await openWord(f), all = blocksIn(d.body).map((e, i) => blockOf(e, i + 1)), { list, next } = fill(all), changes = own(d.body, 'ins[data-rev],del[data-rev]').length;
    return { file: f.name, kind, blocks: all.length, ...(changes ? { tracked_changes: changes } : {}), ...(d.flow.comments?.length ? { comments: d.flow.comments.length } : {}), content: list, ...(next ? { next } : {}) };
  }
  if (kind === 'pptx') {
    const d = await openDeck(f), { list, next } = fill(d.pages.map((p, i) => slideOf(p, i + 1)));
    return { file: f.name, kind, slides: d.pages.length, size: { w: round(d.size.w), h: round(d.size.h) }, content: list, ...(next ? { next } : {}) };
  }
  const book = readXlsx(f.bytes), calc = bookCalc(() => book), s = want.sheet ? book.find(x => x.name === want.sheet) : book[0];
  if (!s) throw new Error(`there is no sheet called ${want.sheet}; there is ${book.map(x => x.name).join(', ')}`);
  const sheets = book.map(x => { const u = filled(calc, x); return { name: x.name, rows: u.rows, columns: u.cols, ...(x.hidden ? { hidden: true } : {}), ...(x.protect ? { protected: true } : {}), ...(x.tables?.length ? { tables: x.tables.map(q => q.ref) } : {}) }; });
  const u = filled(calc, s), b = want.range ? toRange(want.range) : { r1: 0, c1: 0, r2: u.rows - 1, c2: u.cols - 1 }; if (!b) throw new Error('range: write it like A1:D20');
  const cells: Record<string, string>[] = []; let next: string | undefined;
  for (let r = b.r1 + from - 1; r <= Math.min(b.r2, u.rows - 1) && !next; r++) for (let c = b.c1; c <= Math.min(b.c2, u.cols - 1); c++) {
    const raw = s.cells.get(key(r, c)) ?? '', shown = shownText(calc, s, r, c); if (!raw && !shown) continue;
    const one = { cell: addr(r, c), ...(raw.startsWith('=') ? { formula: raw, value: shown } : { value: shown || raw }) }; size += JSON.stringify(one).length;
    if (size > most && cells.length && c === b.c1) { next = `${addr(r, b.c1)}:${addr(b.r2, b.c2)}`; break; }
    cells.push(one);
  }
  return { file: f.name, kind, sheets, sheet: s.name, content: cells, ...(next ? { next_range: next } : {}) };
}

/** Columns nobody gave a width made wide enough: for a number or a date put in (Excel does so as it is typed, or it shows
 *  ###), and on a sheet made here for its words too. */
function widen(book: Sheet[], calc: Calc, touched: [string, number, number][]): void {
  const need = new Map<Sheet, Map<number, number>>();
  for (const [n, r, c] of touched) {
    const s = book.find(x => x.name === n); if (!s || s.colW.has(c) || (s.from !== undefined && typeof calc.value(n, r, c) !== 'number')) continue;
    const w = Math.min(320, Math.max(...shownText(calc, s, r, c).split('\n').map(l => l.length)) * 7 + 14), m = need.get(s) ?? need.set(s, new Map()).get(s)!; if (w > Math.max(64, m.get(c) ?? 0)) m.set(c, w);
  }
  for (const [s, m] of need) for (const [c, w] of m) s.colW.set(c, w);
}

/** Makes the changes and gives the new file; `trial`: only says what would change. `track`: Word's changes are marked, to
 *  accept or reject one by one. */
export async function changeOffice(f: File, raw: unknown, opts: { track?: boolean; trial?: boolean; /** whose changes they are (an AI's when not said) */ author?: string; /** words the AI app does not see: a part of one is not found */ hidden?: string[] } = {}): Promise<{ bytes?: Uint8Array; done: Done[]; warnings: string[]; problems: Problem[] }> {
  const kind = await looked(f), list = readChanges(raw, kind), warnings: string[] = [], base = f.name.replace(/\.[^.]+$/, '');
  if (opts.track && kind !== 'docx') throw new Error('track works on Word files: Excel and PowerPoint do not mark changes');
  const L = await import('./losses'), found = L.officeLosses(f.name, f.bytes), macros = found.some(x => /macro/i.test(x)), { lost } = L.keptOnSave(f.name, found, f.bytes);
  if (macros) throw new Error('it holds macros: PDFBrick changes it only in the app');
  if (lost.length) warnings.push(`the new file does not have the original's ${lost.join(', ')}`);
  let bytes: Uint8Array, done: Done[], differs: () => Promise<string | null>;
  if (kind === 'docx') {
    const d = await openWord(f); by = opts.author ?? AI; shut = partOf(opts.hidden ?? []); try { done = changeWord(d, list, !!opts.track); } finally { by = AI; shut = () => false; }
    const want = blocksIn(d.body).map((e, i) => blockOf(e, i + 1)); if (opts.trial) return { done, warnings, problems: [] };
    for (const n of [...d.body.childNodes]) if (n.nodeType === 8) n.remove();
    bytes = await wordFile(base, d.flow, d.body.innerHTML, f.bytes);
    differs = async () => same(want.map(words), blocksIn((await openWord({ name: f.name, bytes })).body).map((e, i) => words(blockOf(e, i + 1))), 'block');
  } else if (kind === 'xlsx') {
    const book = readXlsx(f.bytes); book.forEach((s, i) => { s.from = i; }); const calc = bookCalc(() => book), r = await changeBook(book, calc, list); done = r.done;
    const problems = bookProblems(book, calc); if (opts.trial) return { done, warnings, problems };
    widen(book, calc, r.touched); bytes = workbookFile(book, calc, base, f.bytes);
    /* (by what each cell gives: a date is written as Excel's number for it) */
    differs = async () => { const b = readXlsx(bytes), after = bookCalc(() => b); for (const [n, x, y] of r.touched) if (!alike(calc.value(n, x, y), after.value(n, x, y))) return `${n}!${addr(x, y)}`; return null; };
  } else {
    const d = await openDeck(f); if (d.missing) throw new Error('some of its slides are missing from the file: it is damaged');
    shut = partOf(opts.hidden ?? []); try { done = changeDeck(d, list); } finally { shut = () => false; } if (opts.trial) return { done, warnings, problems: await deckProblems(d) };
    const slides = structuredClone(d.pages);
    const made = await deckFile(base, d.size, slides, d.pages, d.pages.map(() => null), f.bytes, d.sigs); bytes = made.bytes;
    if (made.lost) warnings.push(`${made.lost} animation ${made.lost === 1 ? 'step' : 'steps'} of things no longer on their slide went too`);
    const text = (p: DPage) => [...thingsOn(p).values()].filter(x => x.frame && !kept(x)).map(x => frameText(x.frame!)).sort().join('\n') + `\n${notesText(p)}`;
    const want = d.pages.map(text); differs = async () => same(want, (await openDeck({ name: f.name, bytes })).pages.map(text), 'slide');
  }
  /* looked at before it is handed over: every part can be read, nothing PDFBrick only carries was lost, and it says what
     the changes said */
  const { brokenPart, fewer } = await import('./check-package'), bad = brokenPart(bytes, kind, f.bytes), less = fewer(f.bytes, bytes);
  if (bad) throw new Error(`the new file was not sound (${bad}), so nothing was written`);
  const cut = kind === 'pptx' && list.some(c => c.do === 'delete_slide' || c.do === 'delete_item'); if (less.length && !cut) throw new Error(`the new file would have lost ${less.join(', ')}, so nothing was written`);
  const off = await differs(); if (off) throw new Error(`read again, the new file did not say what it should (${off}), so nothing was written`);
  return { bytes, done, warnings, problems: await checkOffice({ name: f.name, bytes }) };
}
const alike = (a: Val, b: Val) => (typeof a === 'number' && typeof b === 'number' ? same15(a, b) : String(a ?? '') === String(b ?? ''));
const words = (b: Block) => (b.text ?? b.items?.join('\n') ?? b.rows?.map(r => r.join('|')).join('\n') ?? b.kind).replace(/\s+/g, ' ').trim();
const same = (a: string[], b: string[], what: string) => { const x = a.filter(Boolean), y = b.filter(Boolean), i = x.findIndex((s, k) => s.trim() !== (y[k] ?? '').trim()); return i >= 0 || x.length !== y.length ? `${what} ${(i < 0 ? x.length : i) + 1}` : null; };

// ---------------------------------------------------------------- what a person would trip over
export function bookProblems(book: Sheet[], calc: Calc): Problem[] {
  const out: Problem[] = [];
  for (const s of book) for (const [k, raw] of s.cells) if (raw.startsWith('=') && s.styles.get(k)?.fmt !== 'text') { const [r, c] = k.split(',').map(Number), v = calc.value(s.name, r, c); if (v instanceof Err) out.push({ where: `${s.name}!${addr(r, c)}`, problem: `${raw} gives ${v.code}` }); }
  return out;
}
async function deckProblems(d: Deck): Promise<Problem[]> {
  const { checkSlides } = await import('../workspaces/slide-check'), out: Problem[] = [];
  const on = d.pages.map(p => new Map([...thingsOn(p)].map(([n, t]) => [t.id, n]))), SAY = { off: 'runs off the slide', small: 'its text is too small to read from the back of a room', contrast: 'its text hardly shows on what is behind it', align: '' };
  for (const i of checkSlides(d.pages, () => d.size)) if (i.kind !== 'align') out.push({ where: `slide ${i.page + 1}, item ${on[i.page].get(i.id) ?? '?'}`, problem: SAY[i.kind] + (i.kind === 'small' ? ` (${i.detail} pt)` : i.kind === 'contrast' ? ` (${i.detail} to 1)` : '') });
  d.pages.forEach((p, i) => {
    const l = [...thingsOn(p)].flatMap(([n, t]) => (t.frame && !kept(t) && frameText(t.frame).trim() ? [{ n, f: t.frame, need: height(t.frame) }] : []));
    /* (a table grows with its words: it is wrong only when it then runs off the slide) */
    for (const { n, f, need } of l) if (/<table\b/i.test(f.html)) { if (f.y + Math.max(f.h, need * 0.92) > d.size.h + 2 && f.y + f.h <= d.size.h + 2) out.push({ where: `slide ${i + 1}, item ${n}`, problem: 'its rows run off the slide' }); }
      else if (need > f.h * 1.08 + 4) out.push({ where: `slide ${i + 1}, item ${n}`, problem: `its text needs about ${Math.round(need)} points of height and its box has ${Math.round(f.h)}` });
    for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const A = { ...l[a].f, h: Math.min(l[a].f.h, l[a].need) }, B = { ...l[b].f, h: Math.min(l[b].f.h, l[b].need) }, w = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), h = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (w > 4 && h > 6) out.push({ where: `slide ${i + 1}, items ${l[a].n} and ${l[b].n}`, problem: 'their texts lie over each other' });
    }
  });
  return out;
}
/** About how high a box's words are when they wrap in its width, at the size of the words themselves (a paragraph's own can be its master's) (from how wide letters are in common fonts: a guess, so it is said as one). */
function height(f: DFrame): number {
  const of = (l: Element[], w: number) => l.reduce((n, e) => { const all = e.outerHTML, s = Math.max(0, ...pieces(e).list.filter(q => q.n.data.trim()).map(q => parseFloat(q.n.parentElement?.closest<HTMLElement>('[style*="font-size"]')?.style.fontSize ?? ''))) || 18, lh = Number(/line-height:\s*([\d.]+)/.exec(all)?.[1] ?? 1.1); return n + linesOf(wordsIn(e).trimEnd(), s, w) * s * lh * 1.1; }, 0);
  const { b, l } = parasOf(f.html), rows = own(b, 'tr'); if (!rows.length) return of(l, f.w);
  /* (a table is as high as its rows, each as its highest cell; its columns' widths stand in the first row) */
  const cells = (tr: Element) => [...tr.querySelectorAll<HTMLElement>(':scope > td, :scope > th')], given = cells(rows[0]).map(c => parseFloat(c.style.width)), all = given.reduce((x, y) => x + y, 0);
  const row = (tr: Element) => { const l = cells(tr); return Math.max(0, ...l.map((c, i) => { const ps = own(c, 'p,li,h1,h2,h3,h4,h5,h6'); return of(ps.length ? ps : [c], all > 0 && l.length === given.length ? (f.w * given[i]) / all : (f.w * (Number(c.getAttribute('colspan')) || 1)) / l.length); })); };
  return of(l.filter(e => !e.closest('table')), f.w) + rows.reduce((n, tr) => n + row(tr), 0);
}
/** What is wrong in the file as it stands: formulas that give an error; slides with text off the edge, over other text, too
 *  long for its box, too small or too pale. */
export async function checkOffice(f: File): Promise<Problem[]> {
  const kind = await looked(f);
  if (kind === 'xlsx') { const book = readXlsx(f.bytes); return bookProblems(book, bookCalc(() => book)); }
  if (kind === 'pptx') return deckProblems(await openDeck(f));
  const d = await openWord(f), out: Problem[] = []; let level = 0;
  blocksIn(d.body).forEach((e, i) => { const b = blockOf(e, i + 1), h = /^heading (\d)$/.exec(b.kind); if (h) { const n = Number(h[1]); if (!b.text?.trim()) out.push({ where: `block ${b.block}`, problem: 'a heading with no words' }); if (level && n > level + 1) out.push({ where: `block ${b.block}`, problem: `heading ${n} comes straight after heading ${level}` }); level = n; } if (/\{\{[^}]+\}\}|\bTODO\b|\bLorem ipsum\b/i.test(words(b))) out.push({ where: `block ${b.block}`, problem: 'words left to fill in' }); });
  return out;
}
