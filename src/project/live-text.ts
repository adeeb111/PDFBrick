/* Live values and charts in text (a Write document, a text box): a number or a chart from a project workbook, kept up
   to date the same way as the live items on slides and drawings (Live Bricks). In the HTML a live value is Document
   Fusion's <span data-live="book|sheet id|row|column">value</span>, and a live chart
   <img data-live="book|sheet id|row|column|last row|last column|kind|width|height" src="…" alt="title">. */
import type { LiveRef } from '../draw/model';
import { parseLive } from '../inspect/fusion';
import { ROLES, VIZ_KINDS, type Kind, type Fields } from '../viz/data';

const CHARTS = ['bar', 'hbar', 'stacked', 'line', 'area', 'scatter', 'pie', 'histogram'] as const;
type ChartKind = typeof CHARTS[number];
const KINDS: Kind[] = [...CHARTS, ...VIZ_KINDS];
/** A chart's fields in an attribute: each field's column in the kind's order, '.' between them; '+' between the columns
 *  of a field that takes many; x for one left out. */
export function fieldsText(kind: Kind, f: Fields): string {
  return ROLES[kind].map(r => { const v = f[r.id]; return Array.isArray(v) ? (v.length ? v.join('+') : 'x') : typeof v === 'number' && v >= 0 ? String(v) : 'x'; }).join('.');
}
export function readFields(kind: Kind, s: string): Fields | null {
  const parts = s.split('.'), roles = ROLES[kind]; if (parts.length !== roles.length) return null;
  const out: Fields = {};
  for (const [i, r] of roles.entries()) {
    const p = parts[i];
    /* (x: a field left out, kept as the studio keeps it) */
    if (p === 'x') { out[r.id] = r.many ? [] : -1; continue; }
    const cols = p.split('+');
    if ((!r.many && cols.length > 1) || cols.some(c => !/^\d{1,5}$/.test(c) || Number(c) > 16383)) return null;
    out[r.id] = r.many ? cols.map(Number) : Number(cols[0]);
  }
  return out;
}
const ID = /^[\w-]{1,60}$/;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The place a live item in text reads (null: not one, or not well formed): one cell (a value), a range (the data a
 *  finding rests on), or a range drawn as a chart, whose title comes from its alt text. */
export function readLiveAttr(attr: string | null | undefined, title = ''): LiveRef | null {
  const ref = readAttr(attr, title);
  /* what it showed was deleted in its workbook (see shiftLiveAttr): a broken link that keeps its last value */
  if (ref?.sheetId?.startsWith('gone-')) return { ...ref, sheetId: ref.sheetId.slice(5), range: { r: -1, c: -1, r2: -1, c2: -1 } };
  return ref;
}
function readAttr(attr: string | null | undefined, title: string): LiveRef | null {
  if (!attr || attr.length > 300) return null;
  const v = parseLive(attr);
  if (v) return { book: v.book, sheet: '', sheetId: v.sheetId, range: { r: v.r, c: v.c, r2: v.r, c2: v.c } };
  const g = /^([\w-]{1,60})\|([\w-]{1,60})\|(\d{1,7})\|(\d{1,5})\|(\d{1,7})\|(\d{1,5})$/.exec(attr);
  if (g) {
    const [r, c, r2, c2] = [3, 4, 5, 6].map(i => Number(g[i]));
    return r2 < r || c2 < c ? null : { book: g[1], sheet: '', sheetId: g[2], range: { r, c, r2, c2 } };
  }
  const m = /^([\w-]{1,60})\|([\w-]{1,60})\|(\d{1,7})\|(\d{1,5})\|(\d{1,7})\|(\d{1,5})\|([a-z]{3,9})\|(\d{2,4})\|(\d{2,4})(?:\|([0-9x.+]{1,80})(?:\|([lv]{1,2}))?|\|\|([lv]{1,2}))?$/.exec(attr);
  if (!m) return null;
  const [r, c, r2, c2, w, h] = [3, 4, 5, 6, 8, 9].map(i => Number(m[i]));
  const type = KINDS.find(k => k === m[7]);
  if (!type || r2 < r || c2 < c || w < 40 || h < 40 || w > 4000 || h > 4000) return null;
  const fields = m[10] ? readFields(type, m[10]) : null;
  if (m[10] && !fields) return null;
  const flags = m[11] ?? m[12];
  const vopts = flags ? { ...(flags.includes('l') ? { log: true } : {}), ...(flags.includes('v') ? { labels: true } : {}) } : null;
  return { book: m[1], sheet: '', sheetId: m[2], range: { r, c, r2, c2 }, chart: { type, title: title.slice(0, 200), w, h, ...(fields ? { fields } : {}), ...(vopts ? { vopts } : {}) } };
}
/** The attribute for a place (null when the workbook or sheet has no lasting id to point at). */
export function liveAttr(ref: LiveRef): string | null {
  const g = ref.range;
  if (!ID.test(ref.book) || !ref.sheetId || !ID.test(ref.sheetId)) return null;
  if (!ref.chart) return g.r === g.r2 && g.c === g.c2 ? `${ref.book}|${ref.sheetId}|${g.r}|${g.c}` : `${ref.book}|${ref.sheetId}|${g.r}|${g.c}|${g.r2}|${g.c2}`;
  const ch = ref.chart, flags = `${ch.vopts?.log ? 'l' : ''}${ch.vopts?.labels ? 'v' : ''}`;
  return `${ref.book}|${ref.sheetId}|${g.r}|${g.c}|${g.r2}|${g.c2}|${ch.type}|${Math.round(ch.w)}|${Math.round(ch.h)}${ch.fields || flags ? `|${ch.fields ? fieldsText(ch.type, ch.fields) : ''}${flags ? `|${flags}` : ''}` : ''}`;
}

/** What a live value in text shows: a dash for an empty cell, so its place can still be seen. */
const shown = (text: string) => text || '—';
/** A live value as it goes into the text. */
export const liveValueHtml = (attr: string, text: string) => `<span data-live="${esc(attr)}">${esc(shown(text))}</span>`;
/** A live chart as a paragraph of its own; fp: the fingerprint of the cells it was drawn from, so it is known to be out
 *  of date by its data (a picture drawn again can differ by a pixel while the data has not changed). */
export const liveChartHtml = (attr: string, src: string, title: string, w: number, fp?: string) => `<p data-style="normal" style="text-align:center"><img data-live="${esc(attr)}"${fp && /^[0-9a-f]{8}$/.test(fp) ? ` data-lfp="${fp}"` : ''} src="${esc(src)}" alt="${esc(title)}" style="width:${Math.round(w * 0.75)}pt;max-width:100%"></p>`;

export interface TextLive { i: number; attr: string; ref: LiveRef; chart: boolean; text: string; src: string; /** a chart's data fingerprint when drawn */ fp?: string }
const parse = (html: string) => { const tpl = document.createElement('template'); tpl.innerHTML = html; return tpl; };
const items = (tpl: HTMLTemplateElement) => [...tpl.content.querySelectorAll<HTMLElement>('span[data-live], img[data-live]')];

/** The live values and charts in some text, in order (i: the item's place among them). */
export function liveInHtml(html: string): TextLive[] {
  if (!html.includes('data-live')) return [];
  const out: TextLive[] = [];
  items(parse(html)).forEach((el, i) => {
    const attr = el.getAttribute('data-live') ?? '', img = el.tagName === 'IMG';
    const ref = readLiveAttr(attr, img ? el.getAttribute('alt') ?? '' : '');
    if (ref && img === !!ref.chart && (img || (ref.range.r === ref.range.r2 && ref.range.c === ref.range.c2))) out.push({ i, attr, ref, chart: img, text: img ? '' : el.textContent ?? '', src: img ? el.getAttribute('src') ?? '' : '', ...(img && /^[0-9a-f]{8}$/.test(el.getAttribute('data-lfp') ?? '') ? { fp: el.getAttribute('data-lfp')! } : {}) });
  });
  return out;
}

/** A new value in a live item's text, in the format its first words have (a bold value stays bold). */
function setWords(el: HTMLElement, text: string) {
  const words: Text[] = [];
  const walk = (n: Node) => { for (const c of [...n.childNodes]) if (c.nodeType === 3) words.push(c as Text); else walk(c); };
  walk(el);
  const first = words.find(w => w.data.trim()) ?? words[0];
  if (!first) { el.textContent = text; return; }
  first.data = text;
  for (const w of words) {
    if (w === first) continue;
    let gone: ChildNode = w;
    while (gone.parentElement && gone.parentElement !== el && gone.parentElement.childNodes.length === 1) gone = gone.parentElement;
    gone.remove();
  }
}

/** The text with new values put in; n: how many changed. An item is found by its place, and changed only if it is still
 *  the one meant: its link (attr) and what it said (was), where given. Nothing else in the text is touched. */
export function setLiveInHtml(html: string, vals: Map<number, { text?: string; src?: string; fp?: string; attr?: string; was?: string }>): { html: string; n: number } {
  const tpl = parse(html);
  let n = 0;
  items(tpl).forEach((el, i) => {
    const v = vals.get(i); if (!v) return;
    if (v.attr !== undefined && v.attr !== el.getAttribute('data-live')) return;
    if (v.was !== undefined && v.was !== (el.textContent ?? '')) return;
    if (el.tagName === 'IMG') {
      if (v.fp && el.getAttribute('data-lfp') === v.fp) return;
      /* (the same picture from changed data: its new fingerprint is kept, or it would be called out of date for ever) */
      const redrawn = !!v.src && el.getAttribute('src') !== v.src;
      if (redrawn) el.setAttribute('src', v.src!);
      if (v.fp) el.setAttribute('data-lfp', v.fp);
      if (redrawn || v.fp) n++;
    }
    else if (v.text !== undefined && el.textContent !== shown(v.text)) { setWords(el, shown(v.text)); n++; }
  });
  return n ? { html: tpl.innerHTML, n } : { html, n: 0 };
}
export type { ChartKind };

/** Whether a live item in text no longer shows its data: a value by its text; a chart by the fingerprint of its cells
 *  when it has one (else by its picture). An item whose data cannot be read (`now` null) is neither: callers ask that
 *  first and say so (it cannot be updated). */
export function textStale(x: TextLive, now: { text?: string; src?: string } | null, fp: string | null): boolean {
  if (!now) return false;
  if (!x.chart) return now.text !== undefined && shown(now.text) !== x.text;
  if (x.fp && fp) return x.fp !== fp;
  return !!now.src && now.src !== x.src;
}
