// Word-like formatting commands for the focused text box: fonts, paragraphs, styles, tables.
// Uses the browser's editing commands where they match Word, and direct DOM edits where not.
import { cssStack } from './fonts';
import { currentLang, t } from '../i18n/i18n';
import { step } from './undo-steps';

export const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

// ---------------------------------------------------------------- selection
let saved: Range | null = null;
export const activeFrame = (): HTMLElement | null => (document.activeElement as HTMLElement | null)?.closest?.('.ork-frame[contenteditable]') ?? null;
export function saveSel() { const s = getSelection(); if (s?.rangeCount && activeFrame()) saved = s.getRangeAt(0).cloneRange(); }
/** Nothing is kept: what goes in next is not put at an earlier cursor. */
export function forgetSel() { saved = null; }
export function restoreSel(): HTMLElement | null {
  if (!saved) return activeFrame();
  const frame = (saved.startContainer.parentElement ?? (saved.startContainer as HTMLElement)).closest?.('.ork-frame[contenteditable]') as HTMLElement | null;
  if (!frame) return null;
  frame.focus({ preventScroll: true });
  const s = getSelection()!; s.removeAllRanges(); s.addRange(saved);
  return frame;
}
const sel = () => { const s = getSelection(); return s && s.rangeCount ? s.getRangeAt(0) : null; };
/* (a new line is a paragraph, never a <div>) */
const exec = (cmd: string, val?: string) => { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(cmd, false, val); };

// ---------------------------------------------------------------- Font group
export const bold = () => exec('bold');
export const italic = () => exec('italic');
export const underline = () => exec('underline');
export const strike = () => exec('strikeThrough');
export const sub = () => exec('subscript');
export const sup = () => exec('superscript');
export const color = (c: string) => exec('foreColor', c);
export const highlight = (c: string) => exec('hiliteColor', c || 'transparent');
export const clearFormatting = () => { exec('removeFormat'); blocks().forEach(b => applyStyle(b, 'normal')); };

/** Wraps the selection in a span with the given style (font size, spacing, family…). */
function wrapStyle(prop: string, value: string) {
  const r = sel();
  if (!r || !activeFrame()) return;
  if (r.collapsed) {
    // nothing selected: style the word at the caret, like Word
    const s = getSelection() as Selection & { modify?: (a: string, d: string, g: string) => void };
    s.modify?.('move', 'backward', 'word'); s.modify?.('extend', 'forward', 'word');
  }
  // the browser marks the selection with a sentinel size, then we turn it into the real value. Text that already
  // carried that size is marked first, so only what the browser just wrapped is changed
  const f = activeFrame()!, SENT = 'font[size="7"], span[style*="xxx-large"]';
  f.querySelectorAll<HTMLElement>(SENT).forEach(el => { el.dataset.had7 = '1'; });
  exec('fontSize', '7');
  f.querySelectorAll<HTMLElement>(SENT).forEach(el => {
    if (el.dataset.had7) { delete el.dataset.had7; return; }
    const span = el.tagName === 'FONT' ? document.createElement('span') : el;
    if (el.tagName === 'FONT') { span.append(...el.childNodes); el.replaceWith(span); }
    span.style.removeProperty('font-size');
    span.style.setProperty(prop, value);
    // inner spans that set the same property would win; drop them
    span.querySelectorAll<HTMLElement>('span').forEach(i => i.style.removeProperty(prop));
  });
}
export const fontSize = (pt: number) => wrapStyle('font-size', `${pt}px`);
export const fontFamily = (family: string) => wrapStyle('font-family', cssStack(family));
export const charSpacing = (pt: number) => wrapStyle('letter-spacing', pt ? `${pt}px` : 'normal');
export const caps = (on: boolean) => wrapStyle('text-transform', on ? 'uppercase' : 'none');

export function currentFormat() {
  const r = sel(), f = activeFrame();
  if (!r || !f) return null;
  const node = r.startContainer.nodeType === 3 ? r.startContainer.parentElement! : (r.startContainer as HTMLElement);
  const cs = getComputedStyle(node);
  return {
    family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''), size: Math.round(parseFloat(cs.fontSize) * 2) / 2,
    bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), underline: document.queryCommandState('underline'),
    strike: document.queryCommandState('strikeThrough'), sub: document.queryCommandState('subscript'), sup: document.queryCommandState('superscript'),
    // reading the state must not change the text, so loose text is left as it is here
    align: (blocks(false)[0] && getComputedStyle(blocks(false)[0]).textAlign) || 'left', style: blocks(false)[0]?.dataset.style || 'normal',
    ul: !!node.closest('ul'), ol: !!node.closest('ol'), inTable: !!node.closest('td, th'),
  };
}

export function grow(dir: 1 | -1) {
  const cur = currentFormat()?.size ?? 11;
  const next = dir > 0 ? SIZES.find(s => s > cur) ?? cur + 10 : [...SIZES].reverse().find(s => s < cur) ?? Math.max(1, cur - 1);
  fontSize(next);
}

// ---------------------------------------------------------------- Paragraph group
export const align = (a: 'left' | 'center' | 'right' | 'justify') => exec(a === 'left' ? 'justifyLeft' : a === 'center' ? 'justifyCenter' : a === 'right' ? 'justifyRight' : 'justifyFull');
/** A list made in a paragraph: the browser puts it inside the paragraph (<p><ul>, with the lines after it as <div>s);
 *  taken out, its neighbours made paragraphs like the one it was in, the cursor where it was. */
export function liftLists(ed: HTMLElement | null = activeFrame()) { if (ed?.querySelector('p > ul, p > ol')) step(ed, () => lift(ed), true); }
function lift(ed: HTMLElement) {
  const s0 = getSelection(), at = s0?.rangeCount ? { n: s0.anchorNode, o: s0.anchorOffset } : null;
  for (const l of [...ed.querySelectorAll<HTMLElement>('p > ul, p > ol')]) {
    const p = l.parentElement!; let run: Node[] = [];
    const out = () => { if (run.some(n => n.nodeType === 1 || (n as Text).data?.trim())) { const q = p.cloneNode(false) as HTMLElement; run.forEach(n => q.append(n)); p.before(q); } run = []; };
    for (const n of [...p.childNodes]) {
      if (n.nodeType === 1 && /^(UL|OL)$/.test((n as Element).tagName)) { out(); p.before(n); }
      else if (n.nodeType === 1 && /^(DIV|P)$/.test((n as Element).tagName)) { out(); const q = p.cloneNode(false) as HTMLElement; q.append(...n.childNodes); p.before(q); }
      else run.push(n);
    }
    out(); p.remove();
  }
  if (at?.n?.isConnected) { const r = document.createRange(); r.setStart(at.n, Math.min(at.o, at.n.nodeType === 3 ? (at.n as Text).data.length : at.n.childNodes.length)); r.collapse(true); s0!.removeAllRanges(); s0!.addRange(r); }
}
/** A list made from paragraphs of another size or colour (a slide's points) keeps them: the browser drops the
 *  paragraph's own style with the paragraph, and the words fell to the smallest size. */
function toList(cmd: string) {
  const was = closestLi() ? [] : blocks(false).map(b => [b.style.fontSize, b.style.color, b.style.fontFamily]);
  exec(cmd); liftLists();
  if (was.some(w => w[0] && w[0] !== '11px')) blocks(false).forEach((b, i) => { const w = was[i] ?? was[was.length - 1]; if (b.tagName !== 'LI' || !w) return; if (!b.style.fontSize) b.style.fontSize = w[0]; if (!b.style.color) b.style.color = w[1]; if (!b.style.fontFamily) b.style.fontFamily = w[2]; });
}
export const bullets = () => toList('insertUnorderedList');
export const numbering = () => toList('insertOrderedList');
/** The selected paragraphs changed as one undo step. */
const restyle = (how: (b: HTMLElement) => void) => { const bs = blocks(); step(activeFrame(), () => bs.forEach(how)); };
export const indent = () => { if (activeFrame()?.contains(sel()?.startContainer ?? null) && closestLi()) exec('indent'); else restyle(b => { b.style.marginLeft = `${(parseFloat(b.style.marginLeft) || 0) + 36}px`; }); };
export const outdent = () => { if (closestLi()) exec('outdent'); else restyle(b => { b.style.marginLeft = `${Math.max(0, (parseFloat(b.style.marginLeft) || 0) - 36)}px`; }); };
export const lineSpacing = (v: number) => restyle(b => { b.style.lineHeight = String(v); });
export const spaceBefore = (pt: number) => restyle(b => { b.style.marginTop = `${pt}px`; });
export const spaceAfter = (pt: number) => restyle(b => { b.style.marginBottom = `${pt}px`; });
export function numberFormat(type: string) { const l = closestLi()?.parentElement; if (l) step(activeFrame(), () => { l.style.listStyleType = type; }); }
const closestLi = () => { const r = sel(); const n = r?.startContainer; return (n?.nodeType === 3 ? n.parentElement : (n as HTMLElement | null))?.closest('li') ?? null; };

/** Paragraph-level elements touched by the selection. */
export function blocks(wrapLoose = true): HTMLElement[] {
  const r = sel(), f = activeFrame();
  if (!r || !f) return [];
  const isBlock = (e: Element) => /^(P|H1|H2|H3|DIV|LI|BLOCKQUOTE|PRE|TD|TH)$/.test(e.tagName) && e !== f;
  const out = new Set<HTMLElement>();
  const add = (n: Node | null) => { let e = n?.nodeType === 3 ? n.parentElement : (n as HTMLElement | null); while (e && e !== f && !isBlock(e)) e = e.parentElement; if (e && e !== f) out.add(e); };
  add(r.startContainer);
  f.querySelectorAll('p, h1, h2, h3, div, li, blockquote, pre').forEach(e => { if (r.intersectsNode(e) && ![...e.children].some(c => isBlock(c))) out.add(e as HTMLElement); });
  add(r.endContainer);
  /* a selection ending at the very start of a line leaves that line out (as Word does) */
  if (!r.collapsed && out.size > 1) { const last = [...out].pop()!; try { const q = document.createRange(); q.setStart(last, 0); q.setEnd(r.endContainer, r.endOffset); if (!q.toString()) out.delete(last); } catch { /* the end is before it */ } }
  // loose text directly in the frame becomes a paragraph first
  if (!out.size && wrapLoose) { exec('formatBlock', 'p'); add(sel()?.startContainer ?? null); }
  return [...out];
}

// ---------------------------------------------------------------- Styles (Word's Quick Styles)
export interface StyleDef { id: string; label: string; tag: 'p' | 'h1' | 'h2' | 'h3'; css: string; preview: string }
const H = '#2F5496';
export const STYLES: StyleDef[] = [
  { id: 'normal', label: 'Normal', tag: 'p', css: 'font-size:11px;line-height:1.15;margin:0 0 8px;color:#16181D', preview: 'font-size:13px' },
  { id: 'nospacing', label: 'No Spacing', tag: 'p', css: 'font-size:11px;line-height:1;margin:0;color:#16181D', preview: 'font-size:13px' },
  { id: 'title', label: 'Title', tag: 'h1', css: 'font-size:28px;line-height:1;margin:0 0 6px;font-weight:400;letter-spacing:-0.5px;color:#16181D', preview: 'font-size:20px' },
  { id: 'subtitle', label: 'Subtitle', tag: 'p', css: 'font-size:15px;line-height:1.15;margin:0 0 8px;color:#5B6270;letter-spacing:0.5px', preview: 'font-size:14px;color:#5B6270' },
  { id: 'h1', label: 'Heading 1', tag: 'h1', css: `font-size:16px;line-height:1.15;margin:12px 0 4px;font-weight:400;color:${H}`, preview: `font-size:15px;color:${H}` },
  { id: 'h2', label: 'Heading 2', tag: 'h2', css: `font-size:13px;line-height:1.15;margin:8px 0 4px;font-weight:400;color:${H}`, preview: `font-size:14px;color:${H}` },
  { id: 'h3', label: 'Heading 3', tag: 'h3', css: 'font-size:12px;line-height:1.15;margin:8px 0 4px;font-weight:400;color:#1F3763', preview: 'font-size:13px;color:#1F3763' },
  { id: 'quote', label: 'Quote', tag: 'p', css: 'font-size:11px;line-height:1.15;margin:10px 43px;font-style:italic;text-align:center;color:#404040', preview: 'font-size:13px;font-style:italic;color:#404040' },
  { id: 'intense', label: 'Intense Quote', tag: 'p', css: `font-size:11px;line-height:1.15;margin:18px 43px;padding:10px 0;font-style:italic;text-align:center;color:${H};border-top:1px solid ${H};border-bottom:1px solid ${H}`, preview: `font-size:13px;font-style:italic;color:${H}` },
  { id: 'code', label: 'Code', tag: 'p', css: `font-size:10px;line-height:1.3;margin:0 0 8px;padding:4px 6px;background-color:#F3F4F6;white-space:pre-wrap;font-family:${cssStack('Noto Sans Mono')}`, preview: 'font-size:12px;font-family:"Noto Sans Mono",monospace' },
];

/** A style's or table style's name as shown in the chosen language. The label itself stays Word's English name: it is
 *  the style name written into a saved .docx, which Word looks up by that name. */
/** The style for words quoted from someone (t('Quote') is the paper with a price on it). */
export const quoteStyle = () => (currentLang() === 'en' ? 'Quote' : t('Quoted words'));
const SHOWN: Record<string, () => string> = {
  Normal: () => t('Normal'), 'No Spacing': () => t('No Spacing'), Title: () => t('Title'), Subtitle: () => t('Subtitle'),
  'Heading 1': () => t('Heading 1'), 'Heading 2': () => t('Heading 2'), 'Heading 3': () => t('Heading 3'), Quote: () => quoteStyle(),
  'Intense Quote': () => t('Intense Quote'), Code: () => t('Code'), 'Table Grid': () => t('Table Grid'), Plain: () => t('Plain'),
  'Grid Light': () => t('Grid Light'), Blue: () => t('Blue'), Green: () => t('Green'), Orange: () => t('Orange'), Dark: () => t('Dark'),
};
export const styleName = (label: string) => SHOWN[label]?.() ?? label;

function applyStyle(b: HTMLElement, id: string) {
  const def = STYLES.find(s => s.id === id) ?? STYLES[0];
  let el = b;
  if (b.tagName !== 'LI' && b.tagName !== 'TD' && b.tagName !== 'TH' && b.tagName.toLowerCase() !== def.tag) {
    el = document.createElement(def.tag);
    /* what marks the paragraph's place stays with it: a section starting here, a page break, its direction, a heading's
       bookmark */
    for (const a of ['data-sect', 'data-sid', 'data-break', 'dir', 'data-hid']) { const v = b.getAttribute(a); if (v !== null) el.setAttribute(a, v); }
    el.append(...b.childNodes); b.replaceWith(el);
  }
  /* a table cell keeps its borders and width: only its text's look changes */
  if (el.tagName === 'TD' || el.tagName === 'TH') {
    const keep = el.getAttribute('style') ?? '', d = document.createElement('p'); d.setAttribute('style', def.css);
    el.setAttribute('style', keep); for (const k of [...d.style]) el.style.setProperty(k, d.style.getPropertyValue(k));
    el.dataset.style = def.id; delete el.dataset.pstyle; return el;
  }
  const keepAlign = el.style.textAlign;
  el.setAttribute('style', def.css);
  if (keepAlign && !/text-align/.test(def.css)) el.style.textAlign = keepAlign;
  el.dataset.style = def.id;
  /* (one of the built-in styles: no longer the document's own style) */
  delete el.dataset.pstyle;
  return el;
}
export function setStyle(id: string) {
  const bs = blocks();
  step(activeFrame(), () => { styleAll(bs, id); });
}
function styleAll(bs: HTMLElement[], id: string) {
  const out = bs.map(b => applyStyle(b, id));
  // keep the caret inside the restyled paragraph
  if (out[0]) { const r = document.createRange(); r.selectNodeContents(out[out.length - 1]); r.collapse(false); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
}

/** A style of the document's own put on the selected paragraphs: body text, with that style's look and its name kept
 *  (data-pstyle), so Word shows it as that style. */
export function setOwnStyle(id: string, css: string) {
  const bs = blocks();
  step(activeFrame(), () => { ownStyleAll(bs, id, css); });
}
function ownStyleAll(bs: HTMLElement[], id: string, css: string) {
  const out = bs.map(b => {
    const p = applyStyle(b, 'normal');
    if (p.tagName === 'TD' || p.tagName === 'TH') { const d = document.createElement('p'); d.setAttribute('style', css); for (const k of [...d.style]) p.style.setProperty(k, d.style.getPropertyValue(k)); }
    else p.setAttribute('style', css);
    p.dataset.pstyle = id; return p;
  });
  if (out[0]) { const r = document.createRange(); r.selectNodeContents(out[out.length - 1]); r.collapse(false); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
}
/** How the paragraph the cursor is in looks, as a style: its alignment and spacing, and its words' font, size, colour,
 *  bold and italic. */
export function paragraphLook(): string | null {
  const b = blocks(false)[0], f = currentFormat(); if (!b || !f) return null;
  const st = b.style, out: string[] = [];
  for (const k of ['text-align', 'margin-top', 'margin-bottom', 'line-height'] as const) { const v = st.getPropertyValue(k); if (v) out.push(`${k}:${v}`); }
  const node = sel()?.startContainer, el = node?.nodeType === 3 ? node.parentElement : node as HTMLElement | null, cs = el ? getComputedStyle(el) : null;
  out.push(`font-family:${f.family.includes(' ') ? `'${f.family}'` : f.family}`, `font-size:${f.size}px`);
  if (cs?.color) out.push(`color:${cs.color}`);
  if (f.bold) out.push('font-weight:700');
  if (f.italic) out.push('font-style:italic');
  return out.join(';');
}

// ---------------------------------------------------------------- Tables (Word's Table Design and Layout)
export interface TableStyle { id: string; label: string; border: string; header?: { bg: string; fg: string }; band?: string; headerBold?: boolean }
export const TABLE_STYLES: TableStyle[] = [
  { id: 'grid', label: 'Table Grid', border: '#000000' },
  { id: 'plain', label: 'Plain', border: '' },
  { id: 'light', label: 'Grid Light', border: '#BFBFBF', headerBold: true },
  { id: 'blue', label: 'Blue', border: '#8EAADB', header: { bg: '#4472C4', fg: '#FFFFFF' }, band: '#D9E2F3' },
  { id: 'green', label: 'Green', border: '#A8D08D', header: { bg: '#70AD47', fg: '#FFFFFF' }, band: '#E2EFD9' },
  { id: 'orange', label: 'Orange', border: '#F4B183', header: { bg: '#ED7D31', fg: '#FFFFFF' }, band: '#FBE4D5' },
  { id: 'dark', label: 'Dark', border: '#7F7F7F', header: { bg: '#262626', fg: '#FFFFFF' }, band: '#F2F2F2' },
];

export function tableHtml(rows: number, cols: number, styleId = 'grid') {
  const cell = (tag: string) => `<${tag}><br></${tag}>`;
  const html = `<table data-new="1" data-style="${styleId}" data-header="1" data-banded="1" style="border-collapse:collapse;width:100%"><tbody>${Array.from({ length: rows }, () => `<tr>${Array.from({ length: cols }, () => cell('td')).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
  const t = document.createElement('template'); t.innerHTML = html;
  const table = t.content.querySelector('table')!;
  styleTable(table);
  return t.innerHTML;
}

/** (Re)applies a table's style to every cell, as Word does when rows are added or options change. */
export function styleTable(table: HTMLTableElement, styleId = table.dataset.style || 'grid') {
  const st = TABLE_STYLES.find(s => s.id === styleId) ?? TABLE_STYLES[0];
  table.dataset.style = st.id;
  const header = table.dataset.header !== '0', banded = table.dataset.banded !== '0';
  /* (a table read from a Word file keeps the light grid it was shown with, its own borders being the file's) */
  const line = st.id === 'grid' && /^#[0-9A-Fa-f]{6}$/.test(table.dataset.grid ?? '') ? table.dataset.grid : st.border;
  [...table.rows].forEach((tr, ri) => [...tr.cells].forEach(td => {
    const shade = td.dataset.shade; /* cell shading the user set wins over the style */
    td.style.border = line ? `0.75px solid ${line}` : 'none';
    /* sides the user set (Borders): over the style's */
    if (td.dataset.bd) for (const [k, v] of Object.entries(sidesOf(td.dataset.bd))) td.style.setProperty(`border-${k}`, v === 'none' ? 'none' : `0.75px solid ${v}`);
    td.style.padding = '2px 5px'; td.style.verticalAlign = 'top';
    const isHead = header && ri === 0;
    td.style.backgroundColor = shade || (isHead && st.header ? st.header.bg : banded && st.band && ri % 2 === (header ? 0 : 1) && !isHead ? st.band : '');
    td.style.color = isHead && st.header ? st.header.fg : '';
    /* (a heading row in a style with no colours of its own is bold, so Header row shows; a table read from a Word
       file keeps the look its own style gives it there) */
    td.style.fontWeight = isHead && (st.header || st.headerBold || !table.dataset.grid) ? '700' : '';
  }));
}

export function currentCell(): HTMLTableCellElement | null {
  const n = sel()?.startContainer;
  return ((n?.nodeType === 3 ? n.parentElement : (n as HTMLElement | null))?.closest('td, th') as HTMLTableCellElement | null) ?? null;
}
const tableOf = (c: HTMLTableCellElement) => c.closest('table') as HTMLTableElement;
const blankCell = () => { const td = document.createElement('td'); td.innerHTML = '<br>'; return td; };
function caretInto(cell: HTMLElement) { const r = document.createRange(); r.selectNodeContents(cell); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }

export function insertRow(where: 'above' | 'below') {
  const c = currentCell(); if (!c) return;
  /* by the table's grid: a cell that spans down across the new row grows over it, and takes no blank cell there */
  const tr = c.parentElement as HTMLTableRowElement, g = gridOf(tableOf(c)), at = g.get(c)!.r + (where === 'above' ? 0 : 1);
  let n = 0, over = 0;
  for (const [x, q] of g) { n = Math.max(n, q.c + x.colSpan); if (q.r < at && q.r + x.rowSpan > at) { x.rowSpan++; over += x.colSpan; } }
  const row = document.createElement('tr'); for (let i = 0; i < n - over; i++) row.append(blankCell());
  if (where === 'above') tr.before(row); else tr.after(row);
  styleTable(tableOf(c)); caretInto(row.cells[0]);
}
export function insertCol(where: 'left' | 'right') {
  const c = currentCell(); if (!c) return;
  /* by the table's grid, not each row's own cell count: a merged cell the new column falls inside grows instead */
  const t = tableOf(c), g = gridOf(t), col = g.get(c)!.c + (where === 'right' ? c.colSpan : 0), grown = new Set<HTMLTableCellElement>();
  [...t.rows].forEach((tr, r) => {
    const across = [...g].find(([x, q]) => q.r <= r && q.r + x.rowSpan > r && q.c < col && q.c + x.colSpan > col)?.[0];
    if (across) { if (!grown.has(across)) { across.colSpan++; grown.add(across); } return; }
    const ref = [...tr.cells].find(x => g.get(x)!.c >= col), td = blankCell();
    if (ref) ref.before(td); else tr.append(td);
  });
  styleTable(t);
}
export function deleteRow() { const c = currentCell(); if (!c) return; const t = tableOf(c); c.parentElement!.remove(); if (!t.rows.length) t.remove(); else styleTable(t); }
export function deleteCol() {
  const c = currentCell(); if (!c) return;
  /* the grid column the caret is in: a merged cell across it gets narrower, one cell wide goes */
  const t = tableOf(c), g = gridOf(t), col = g.get(c)!.c;
  for (const [x, q] of g) if (q.c <= col && q.c + x.colSpan > col) { if (x.colSpan > 1) x.colSpan--; else x.remove(); }
  if (![...t.rows].some(tr => tr.cells.length)) t.remove(); else styleTable(t);
}
export function deleteTable() { currentCell()?.closest('table')?.remove(); }

/** Merges the selected cells into the first one (content is kept, like Word): the block from the cell where the
 *  selection starts to the one where it ends, made larger where a merged cell reaches out of it. */
export function mergeCells() {
  const picked = selectedCells(); if (!picked.length) return;
  if (picked.length < 2) return false;
  const t = tableOf(picked[0]), g = gridOf(t), span = (x: HTMLTableCellElement) => { const q = g.get(x)!; return { r: q.r, c: q.c, r2: q.r + x.rowSpan - 1, c2: q.c + x.colSpan - 1 }; };
  const join = (a: ReturnType<typeof span>, b: ReturnType<typeof span>) => ({ r: Math.min(a.r, b.r), c: Math.min(a.c, b.c), r2: Math.max(a.r2, b.r2), c2: Math.max(a.c2, b.c2) });
  let box = join(span(picked[0]), span(picked[picked.length - 1])), cells: HTMLTableCellElement[] = [];
  for (let n = -1; n !== cells.length;) {
    n = cells.length;
    cells = [...g.keys()].filter(x => { const s = span(x); return s.r <= box.r2 && s.r2 >= box.r && s.c <= box.c2 && s.c2 >= box.c; });
    box = cells.map(span).reduce(join, box);
  }
  const first = cells[0];
  first.colSpan = box.c2 - box.c + 1;
  first.rowSpan = box.r2 - box.r + 1;
  for (const x of cells.slice(1)) { if (x.textContent?.trim()) { first.append(document.createElement('br'), ...x.childNodes); } x.remove(); }
  styleTable(t); return true;
}
export function shadeCells(c: string) {
  const r = sel(), cur = currentCell(); if (!cur) return;
  const t = tableOf(cur);
  const cells = r && !r.collapsed ? [...t.querySelectorAll<HTMLTableCellElement>('td, th')].filter(x => r.intersectsNode(x)) : [cur];
  cells.forEach(x => { if (c) x.dataset.shade = c; else delete x.dataset.shade; });
  styleTable(t);
}
export function distributeCols() {
  const c = currentCell(); if (!c) return;
  const t = tableOf(c), n = Math.max(...[...t.rows].map(r => [...r.cells].reduce((a, x) => a + x.colSpan, 0)));
  for (const tr of t.rows) for (const td of tr.cells) td.style.width = `${(100 / n) * td.colSpan}%`;
}
export function tableOption(k: 'header' | 'banded', on: boolean) { const c = currentCell(); if (!c) return; const t = tableOf(c); t.dataset[k] = on ? '1' : '0'; styleTable(t); }
export function setTableStyle(id: string) { const c = currentCell(); if (c) { delete tableOf(c).dataset.grid; styleTable(tableOf(c), id); } }

/** Tab moves to the next cell; Tab in the last cell adds a row (Word's behaviour). */
export function tabInTable(back: boolean): boolean {
  const c = currentCell(); if (!c) return false;
  const all = [...tableOf(c).querySelectorAll<HTMLTableCellElement>('td, th')];
  const i = all.indexOf(c) + (back ? -1 : 1);
  if (i < 0) return true;
  if (i >= all.length) { insertRow('below'); return true; }
  const r = document.createRange(); r.selectNodeContents(all[i]); const s = getSelection()!; s.removeAllRanges(); s.addRange(r);
  return true;
}

/** A cell's own borders as kept (top:#000000;left:none…): side name to colour or none. */
function sidesOf(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of v.split(';')) { const [k, c] = part.split(':'); if (/^(top|right|bottom|left)$/.test(k) && /^(none|#[0-9A-Fa-f]{6})$/.test(c ?? '')) out[k] = c; }
  return out;
}
/** The cells the selection covers in the caret's table (the caret's cell alone when nothing is selected). */
function selectedCells(): HTMLTableCellElement[] {
  const r = sel(), c = currentCell(); if (!c) return [];
  /* (only this table's own cells: a table inside a cell has its own) */
  const t = tableOf(c);
  return r && !r.collapsed ? [...t.querySelectorAll<HTMLTableCellElement>('td, th')].filter(x => x.closest('table') === t && r.intersectsNode(x)) : [c];
}
/** Each cell's row and column in the table's grid (merged cells counted where they start). */
function gridOf(t: HTMLTableElement): Map<HTMLTableCellElement, { r: number; c: number }> {
  const at = new Map<HTMLTableCellElement, { r: number; c: number }>(), taken: boolean[][] = [];
  [...t.rows].forEach((tr, r) => {
    let c = 0;
    for (const td of tr.cells) {
      while (taken[r]?.[c]) c++;
      at.set(td, { r, c });
      for (let i = 0; i < td.rowSpan; i++) for (let j = 0; j < td.colSpan; j++) (taken[r + i] ??= [])[c + j] = true;
      c += td.colSpan;
    }
  });
  return at;
}
/** Borders for the selected cells, as Word's Borders menu: all, outside, inside, none, or one side. */
export function cellBorders(kind: 'all' | 'outside' | 'inside' | 'none' | 'top' | 'bottom' | 'left' | 'right', color = '#000000') {
  const cells = selectedCells(); if (!cells.length) return;
  const t = tableOf(cells[0]), g = gridOf(t), pos = cells.map(cell => ({ cell, r: g.get(cell)!.r, c: g.get(cell)!.c, r2: g.get(cell)!.r + cell.rowSpan - 1, c2: g.get(cell)!.c + cell.colSpan - 1 }));
  const R1 = Math.min(...pos.map(p => p.r)), R2 = Math.max(...pos.map(p => p.r2)), C1 = Math.min(...pos.map(p => p.c)), C2 = Math.max(...pos.map(p => p.c2));
  for (const p of pos) {
    const s = sidesOf(p.cell.dataset.bd ?? ''), edge = { top: p.r === R1, bottom: p.r2 === R2, left: p.c === C1, right: p.c2 === C2 };
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      if (kind === 'all') s[side] = color;
      else if (kind === 'none') s[side] = 'none';
      else if (kind === 'outside') { if (edge[side]) s[side] = color; }
      else if (kind === 'inside') { if (!edge[side]) s[side] = color; }
      else if (kind === side && edge[side]) s[side] = color;
    }
    p.cell.dataset.bd = Object.entries(s).map(([k, v]) => `${k}:${v}`).join(';');
  }
  styleTable(t);
}
/** Splits the caret's cell: a merged one back into its cells, another into two side by side. */
export function splitCell() {
  const c = currentCell(); if (!c) return;
  const t = tableOf(c), g = gridOf(t), at = g.get(c)!;
  if (c.colSpan > 1 || c.rowSpan > 1) {
    const rows = c.rowSpan, cols = c.colSpan;
    c.rowSpan = 1; c.colSpan = 1;
    for (let j = 1; j < cols; j++) c.after(blankCell());
    for (let i = 1; i < rows; i++) {
      const tr = t.rows[at.r + i]; if (!tr) continue;
      /* the new cells go where the merged cell's columns are in that row */
      const after = [...tr.cells].filter(x => (g.get(x)?.c ?? 0) < at.c).pop();
      const made = Array.from({ length: cols }, () => blankCell());
      if (after) after.after(...made); else tr.prepend(...made);
    }
  } else {
    // another column through the table: the other rows' cells in this column grow over it
    for (const tr of t.rows) for (const x of [...tr.cells]) { const q = g.get(x)!; if (x === c) x.after(blankCell()); else if (q.c <= at.c && q.c + x.colSpan - 1 >= at.c) x.colSpan += 1; }
  }
  styleTable(t);
}
/** Splits the table above the caret's row into two, with a paragraph between them. */
export function splitTable() {
  const c = currentCell(); if (!c) return;
  const tr = c.parentElement as HTMLTableRowElement, t = tableOf(c), rows = [...t.rows], i = rows.indexOf(tr);
  if (i <= 0) return false;
  /* a cell merged down across the cut ends above it, and the new table's first row gets a cell in its place */
  const g = gridOf(t);
  for (const [cell, q] of g) if (q.r < i && q.r + cell.rowSpan > i) {
    const below = q.r + cell.rowSpan - i; cell.rowSpan = i - q.r;
    const row = rows[i], before = [...row.cells].filter(x => (g.get(x)?.c ?? 0) < q.c).pop();
    const fill = Array.from({ length: cell.colSpan }, () => { const b = blankCell(); if (below > 1) b.rowSpan = below; return b; });
    if (before) before.after(...fill); else row.prepend(...fill);
  }
  const t2 = t.cloneNode(false) as HTMLTableElement, body = document.createElement('tbody'); t2.append(body);
  /* the second table's first row is one of the rows, not a heading */
  delete t2.dataset.repeat; t2.dataset.header = '0'; delete t2.dataset.caption;
  for (const r of rows.slice(i)) body.append(r);
  const p = document.createElement('p'); p.innerHTML = '<br>';
  t.after(p, t2);
  styleTable(t); styleTable(t2); caretInto(p);
  return true;
}
/** The table's heading row repeats at the top of each page it runs onto (Word's Repeat header rows). */
export function repeatHeader(on: boolean) { const c = currentCell(); if (!c) return; const t = tableOf(c); if (on) t.dataset.repeat = '1'; else delete t.dataset.repeat; }
/** The selected rows (or all of them) made the same height: the tallest one's. */
export function distributeRows() {
  const cells = selectedCells(); if (!cells.length) return;
  const t = tableOf(cells[0]), rows = cells.length > 1 ? [...new Set(cells.map(c => c.parentElement as HTMLTableRowElement))] : [...t.rows];
  const h = Math.max(...rows.map(r => r.getBoundingClientRect().height));
  if (h > 0) for (const r of rows) r.style.height = `${Math.round(h)}px`;
}
/** Word's AutoFit: to the page's width, to the cells' contents, or the column widths kept as they are. */
export function autoFit(how: 'window' | 'contents' | 'fixed') {
  const c = currentCell(); if (!c) return;
  const t = tableOf(c);
  if (how === 'fixed') {
    const w = [...(t.rows[0]?.cells ?? [])].map(x => x.getBoundingClientRect().width), total = w.reduce((a, b) => a + b, 0);
    if (total > 0) [...t.rows[0].cells].forEach((x, i) => { x.style.width = `${((w[i] / total) * 100).toFixed(2)}%`; });
    t.style.tableLayout = 'fixed'; t.dataset.fit = 'fixed';
    return;
  }
  for (const tr of t.rows) for (const x of tr.cells) x.style.width = '';
  t.style.tableLayout = '';
  if (how === 'window') { t.style.width = '100%'; delete t.dataset.fit; } else { t.style.width = 'auto'; t.dataset.fit = 'contents'; }
}
/** The table's rows (below its heading row) sorted by the caret's column: numbers as numbers, text whatever its case. */
export function sortTable(desc: boolean) {
  const c = currentCell(); if (!c) return;
  const t = tableOf(c), g = gridOf(t), col = g.get(c)!.c, rows = [...t.rows];
  if (rows.some(r => [...r.cells].some(x => x.rowSpan > 1))) return 'merged';
  const head = t.dataset.header !== '0' ? 1 : 0, body = rows.slice(head);
  /* numbers in any script's digits (১০, ٣) as numbers; text in the language's own order (Éclair before école before zèbre) */
  const digits = (v: string) => v.replace(/\p{Nd}/gu, d => { const cp = d.codePointAt(0)!; for (let z = cp; z > cp - 10; z--) if (!/\p{Nd}/u.test(String.fromCodePoint(z - 1))) return String(cp - z); return d; });
  const coll = new Intl.Collator(t.closest('[lang]')?.getAttribute('lang') || undefined, { numeric: true, sensitivity: 'base' });
  const val = (tr: HTMLTableRowElement) => { const x = [...tr.cells].find(td => { const q = g.get(td)!; return q.c <= col && q.c + td.colSpan - 1 >= col; }); const s = (x?.textContent ?? '').trim(), n = Number(digits(s).replace(/[,$€£%\s]/g, '')); return s !== '' && Number.isFinite(n) ? n : s; };
  const keyed = body.map((r, i) => ({ r, i, v: val(r) }));
  keyed.sort((a, b) => { const x = a.v, y = b.v; const d = typeof x === 'number' && typeof y === 'number' ? x - y : typeof x === 'string' && typeof y === 'string' ? coll.compare(x, y) : typeof x === 'number' ? -1 : 1; return (desc ? -d : d) || a.i - b.i; });
  const parent = body[0]?.parentElement; if (!parent) return;
  for (const k of keyed) parent.append(k.r);
  styleTable(t);
  return '';
}
/** The selected paragraphs made into a table: each paragraph (and each line in one) a row, cut into cells at the
 *  separator, with its bold words, links and pictures kept. false: nothing to make one of; 'table': the selection
 *  takes in a table (the text around it would change places). */
export function textToTable(sepr: string): boolean | 'table' {
  const bs = blocks();
  if (bs.some(b => b.tagName === 'TABLE' || b.tagName === 'TD' || b.tagName === 'TH' || !!b.closest('table'))) return bs.every(b => b.closest('table')) ? false : 'table';
  if (!bs.length) return false;
  /* a table between the paragraphs selected */
  const f = activeFrame(), r0 = sel();
  if (f && r0 && [...f.querySelectorAll('table')].some(x => r0.intersectsNode(x))) return 'table';
  const rows: Node[][][] = [];
  for (const b of bs) {
    let row: Node[][] = [[]];
    const cell = () => row[row.length - 1];
    /* wrap: the bold or link a piece of text sits in, made again round each part when a separator cuts it */
    const put = (n: Node, wrap: (x: Node) => Node = x => x) => {
      if (n.nodeType === 3) {
        const parts = (n.nodeValue ?? '').split(sepr);
        parts.forEach((pt, k) => { if (k) row.push([]); if (pt) cell().push(wrap(document.createTextNode(pt))); });
      } else if (n.nodeName === 'BR') { rows.push(row); row = [[]]; }
      else if (n.nodeType === 1 && ((n.textContent ?? '').includes(sepr) || (n as Element).querySelector('br'))) {
        for (const k of [...n.childNodes]) put(k, x => { const w = n.cloneNode(false); w.appendChild(x); return wrap(w); });
      } else cell().push(wrap(n.cloneNode(true)));
    };
    for (const n of [...b.childNodes]) put(n);
    rows.push(row);
  }
  const live = rows.filter(r => r.some(c => c.length));
  if (!live.length) return false;
  const n = Math.max(...live.map(r => r.length));
  const t = document.createElement('table');
  t.dataset.style = 'grid'; t.dataset.header = '1'; t.dataset.banded = '0'; t.setAttribute('style', 'border-collapse:collapse;width:100%');
  const tb = document.createElement('tbody'); t.append(tb);
  for (const r of live) {
    const tr = document.createElement('tr');
    for (let i = 0; i < n; i++) {
      const td = document.createElement('td'), nodes = r[i] ?? [];
      /* spaces next to the separator go */
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (first?.nodeType === 3) first.nodeValue = (first.nodeValue ?? '').replace(/^\s+/, '');
      if (last?.nodeType === 3) last.nodeValue = (last.nodeValue ?? '').replace(/\s+$/, '');
      td.append(...nodes);
      if (!(td.textContent ?? '').trim() && !td.querySelector('img')) td.innerHTML = '<br>';
      tr.append(td);
    }
    tb.append(tr);
  }
  /* list items: the table goes where their list is, and a list left empty goes */
  const list = bs[0].tagName === 'LI' ? bs[0].closest('ul, ol') : null;
  const lists = new Set(bs.map(b => (b.tagName === 'LI' ? b.closest('ul, ol') : null)));
  step(f, () => {
    (list ?? bs[0]).before(t);
    for (const b of bs) b.remove();
    for (const l of lists) if (l && !l.querySelector('li')) l.remove();
    styleTable(t);
    const c = document.createRange(); c.selectNodeContents(t.rows[0].cells[0]); c.collapse(true); const s = getSelection(); s?.removeAllRanges(); s?.addRange(c);
  });
  return true;
}
/** The caret's table made into paragraphs: each row one, its cells joined by the separator, each cell's words,
 *  bold, links and pictures kept (its paragraphs on lines of their own). */
export function tableToText(sepr: string) {
  const c = currentCell(); if (!c) return;
  const t = tableOf(c), out: HTMLParagraphElement[] = [];
  const BLK = /^(P|H[1-6]|DIV|LI|BLOCKQUOTE|PRE|UL|OL)$/;
  /* a cell's content as one line's nodes: its blocks with line breaks between, a table inside as its words */
  const inline = (cell: HTMLElement): Node[] => {
    const nodes: Node[] = [];
    const add = (n: Node) => {
      if (n.nodeType === 1 && (n as HTMLElement).tagName === 'TABLE') { const words = [...(n as HTMLTableElement).querySelectorAll('td, th')].map(x => (x.textContent ?? '').trim()).filter(Boolean).join(' '); if (words) nodes.push(document.createTextNode(words)); return; }
      if (n.nodeType === 1 && BLK.test((n as HTMLElement).tagName)) {
        if (nodes.length && nodes[nodes.length - 1].nodeName !== 'BR') nodes.push(document.createElement('br'));
        for (const k of [...n.childNodes]) add(k);
        return;
      }
      nodes.push(n.cloneNode(true));
    };
    for (const k of [...cell.childNodes]) add(k);
    while (nodes.length && (nodes[0].nodeName === 'BR')) nodes.shift();
    while (nodes.length && nodes[nodes.length - 1].nodeName === 'BR') nodes.pop();
    return nodes;
  };
  const g = gridOf(t), wide = Math.max(0, ...[...g].map(([x, q]) => q.c + x.colSpan));
  for (const tr of t.rows) {
    const p = document.createElement('p'); p.dataset.style = 'normal';
    /* (a merged cell's words stand in its first place; the places it covers stay empty, so columns line up) */
    const own = new Map([...tr.cells].map(x => [g.get(x)!.c, x])), end = [...t.rows].some(q => [...q.cells].some(x => x.colSpan > 1 || x.rowSpan > 1)) ? wide : tr.cells.length;
    for (let i = 0; i < end; i++) { const x = own.get(i); if (i) p.append(sepr); if (x) p.append(...inline(x)); }
    if (!(p.textContent ?? '').trim() && !p.querySelector('img')) p.innerHTML = '<br>';
    out.push(p);
  }
  t.replaceWith(...out);
  if (out[0]) caretInto(out[0]);
}
/** A caption above the caret's table: the label (Table) and the table's number among the document's tables, then
 *  the words given. */
export function captionTable(label: string, words: string, root: HTMLElement) {
  const c = currentCell(); if (!c) return;
  /* (the document's own tables: one inside a cell is not counted) */
  let t = tableOf(c);
  for (let up = t.parentElement?.closest('table'); up && root.contains(up); up = t.parentElement?.closest('table')) t = up;
  const n = [...root.querySelectorAll('table')].filter(x => !x.parentElement?.closest('td, th')).indexOf(t) + 1;
  const p = document.createElement('p'); p.dataset.style = 'caption'; p.dataset.caption = '1';
  p.style.cssText = 'font-size:10pt;font-style:italic;color:#3F4652;margin:6pt 0 3pt';
  p.textContent = `${label} ${n}${words.trim() ? `: ${words.trim()}` : ''}`;
  t.before(p);
}

export const insertHtml = (html: string) => exec('insertHTML', html);
