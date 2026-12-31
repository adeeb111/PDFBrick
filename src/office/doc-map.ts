// A document as a mind map: its name in the middle left, its headings branching out under the ones they belong to (and,
// in a document with few headings, the points under them). A click goes to that place in the text.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import { textWidth } from '../draw/display';
import { goTo, headingsIn, headingWords } from './write-nav';

export interface MapNode { text: string; el: HTMLElement | null; kids: MapNode[] }
const MOST = 400;

/** The headings as a tree; with fewer than 8 of them, first lines of the lists and paragraphs under each too. */
export function mapOf(ed: HTMLElement, title: string): MapNode {
  const heads = headingsIn(ed), root: MapNode = { text: title, el: null, kids: [] }, stack: { level: number; node: MapNode }[] = [{ level: 0, node: root }], few = heads.length < 8, at = new Map(heads.map(h => [h as Element, h]));
  /* (one title at the top, alone of its level, is the document's name) */
  const first = heads[0]; if (first && (first.dataset.style === 'title' || (first.tagName === 'H1' && heads.filter(h => h.tagName === 'H1').length === 1 && heads.length > 1))) { root.text = headingWords(first); root.el = first; at.delete(first); }
  let n = 0;
  for (const e of ed.querySelectorAll<HTMLElement>(few ? 'h1,h2,h3,li,p' : 'h1,h2,h3')) {
    if (n >= MOST) break;
    const h = at.get(e), under = stack[stack.length - 1].node;
    if (h) { const level = Number(h.tagName[1]); while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop(); const node = { text: headingWords(h), el: h, kids: [] }; stack[stack.length - 1].node.kids.push(node); stack.push({ level, node }); n++; continue; }
    if (!few || e === root.el || e.closest('[data-toc],td,th,del') || (e.tagName === 'P' && e.closest('li')) || e.matches('h1,h2,h3')) continue;
    const s = headingWords(e); if (!s || under.kids.filter(k => k.el && !/^H[1-3]$/.test(k.el.tagName)).length >= 6) continue;
    under.kids.push({ text: s.length > 90 ? `${s.slice(0, s.lastIndexOf(' ', 88) > 40 ? s.lastIndexOf(' ', 88) : 88)}…` : s, el: e, kids: [] }); n++;
  }
  return root;
}

const W = 210, GAP = 52, LINE = 16, ROOM = W - 24;
/* (measured, not counted: 30 letters of one alphabet take twice the room of another's) */
const wide = (s: string) => textWidth(s, 13) > ROOM;
const letters = (s: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s]);
const rows = (s: string) => {
  const out = [''];
  for (const w of s.split(/\s+/)) for (const [k, x] of (wide(w) ? letters(w) : [w]).entries()) {
    const now = out[out.length - 1], y = (now + (k || !now ? '' : ' ') + x); if (!now || !wide(y)) { out[out.length - 1] = y; continue; }
    if (out.length === 3) { const l = letters(now); while (l.length > 1 && wide(`${l.join('')}…`)) l.pop(); out[2] = `${l.join('').trimEnd()}…`; return out; }
    out.push(x);
  }
  return out;
};
interface Spot { node: MapNode; x: number; y: number; h: number; lines: string[]; from?: Spot }
/** Where each stands: a column a level, a parent beside the middle of its own. */
export function placeMap(root: MapNode): { spots: Spot[]; w: number; h: number } {
  const spots: Spot[] = []; let y = 12, deep = 0;
  const put = (node: MapNode, level: number, from?: Spot): Spot => {
    const lines = rows(node.text), s: Spot = { node, x: 12 + level * (W + GAP), y: 0, h: lines.length * LINE + 14, lines, from }; deep = Math.max(deep, level); spots.push(s);
    if (!node.kids.length) { s.y = y; y += s.h + 10; return s; }
    const top = y, l = node.kids.map(k => put(k, level + 1, s)), a = l[0], b = l[l.length - 1];
    s.y = Math.max(top, (a.y + a.h / 2 + b.y + b.h / 2) / 2 - s.h / 2); y = Math.max(y, s.y + s.h + 10); return s;
  };
  put(root, 0); return { spots, w: 24 + deep * (W + GAP) + W, h: y + 12 };
}

/** The map over the document; a place chosen closes it and goes there. */
export function openMap(ed: HTMLElement, title: string) {
  document.querySelector('.docmap')?.remove();
  const { spots, w, h } = placeMap(mapOf(ed, title)), wrap = document.createElement('div'), before = document.activeElement as HTMLElement | null; wrap.className = 'docmap'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', t('Map of the document'));
  const rtl = document.documentElement.dir === 'rtl', X = (x: number, wide = 0) => (rtl ? w - x - wide : x);
  wrap.innerHTML = `<header><h2>${esc(t('Map of the document'))}</h2><span class="hint">${esc(t('Click a place to go there.'))}</span><button class="secondary press" data-close>${esc(t('Close'))}</button></header><div class="dmscroll"><div class="dmin" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}" aria-hidden="true">${spots.map(s => { if (!s.from) return ''; const a = X(s.from.x + W), b = X(s.x), y1 = s.from.y + s.from.h / 2, y2 = s.y + s.h / 2, m = (a + b) / 2; return `<path d="M${a} ${y1}C${m} ${y1} ${m} ${y2} ${b} ${y2}"/>`; }).join('')}</svg>${spots.map((s, i) => `<button class="dmnode${i ? '' : ' dmroot'}${s.node.kids.length ? ' dmhas' : ''}" data-n="${i}" tabindex="${i ? -1 : 0}"${s.lines.join(' ') === s.node.text ? '' : ` title="${esc(s.node.text)}"`} dir="auto" style="left:${X(s.x, W)}px;top:${s.y}px;width:${W}px;height:${s.h}px">${s.lines.map(esc).join('<br>')}</button>`).join('')}</div></div>`;
  const close = () => { wrap.remove(); before?.focus?.(); };
  wrap.addEventListener('click', e => { const c = e.target as HTMLElement; if (c.closest('[data-close]')) return close(); const b = c.closest<HTMLElement>('[data-n]'); if (!b) return; const el = spots[Number(b.dataset.n)].node.el; wrap.remove(); if (el?.isConnected) goTo(el); else if (!el) goTo((ed.firstElementChild as HTMLElement | null) ?? ed); });
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    /* Tab stays in the map: Close, and the place last on */
    if (e.key === 'Tab') { e.preventDefault(); const c = wrap.querySelector<HTMLElement>('[data-close]')!; (e.target === c ? wrap.querySelector<HTMLElement>('[data-n][tabindex="0"]') : c)?.focus(); return; }
    /* the arrows walk the tree: in, out, and up and down a column */
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'), s = b && spots[Number(b.dataset.n)]; if (!s || !/^Arrow/.test(e.key)) return;
    e.preventDefault(); const same = spots.filter(q => q.x === s.x).sort((p, q) => p.y - q.y), k = same.indexOf(s), key = rtl ? ({ ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' } as Record<string, string>)[e.key] ?? e.key : e.key;
    const to = key === 'ArrowDown' ? same[k + 1] : key === 'ArrowUp' ? same[k - 1] : key === 'ArrowLeft' ? s.from : spots.find(q => q.from === s); if (!to) return; const el = wrap.querySelector<HTMLElement>(`[data-n="${spots.indexOf(to)}"]`)!; b.tabIndex = -1; el.tabIndex = 0; el.focus();
  });
  document.body.append(wrap); const r = wrap.querySelector<HTMLElement>('.dmroot')!; r.focus(); r.scrollIntoView({ block: 'center' });
}
