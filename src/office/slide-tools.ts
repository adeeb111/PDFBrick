// Slides' arranging tools: lining items up and spacing them evenly (PowerPoint's Align and Distribute), their order
// front to back, an exact place and size, and a slide made another size with what is on it scaled to fit.
import { mapInk, type DPage, type DFrame } from '../draw/model';

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
type Rect = { x: number; y: number; w: number; h: number };

/** Lines the items up: to each other when there are several, to the slide when there is one. */
export function alignItems(items: Rect[], how: Align, slide: { w: number; h: number }) {
  if (!items.length) return;
  const many = items.length > 1;
  const L = many ? Math.min(...items.map(r => r.x)) : 0, R = many ? Math.max(...items.map(r => r.x + r.w)) : slide.w;
  const T = many ? Math.min(...items.map(r => r.y)) : 0, B = many ? Math.max(...items.map(r => r.y + r.h)) : slide.h;
  for (const r of items) {
    if (how === 'left') r.x = L; else if (how === 'right') r.x = R - r.w; else if (how === 'center') r.x = (L + R) / 2 - r.w / 2;
    else if (how === 'top') r.y = T; else if (how === 'bottom') r.y = B - r.h; else r.y = (T + B) / 2 - r.h / 2;
  }
}

/** Spaces three or more items evenly across (or down) the room the outer two take: the gaps between them the same. */
export function distribute(items: Rect[], across: boolean): boolean {
  if (items.length < 3) return false;
  const pos = (r: Rect) => (across ? r.x : r.y), size = (r: Rect) => (across ? r.w : r.h);
  const s = [...items].sort((a, b) => pos(a) - pos(b));
  /* the first and last stay where they are (by their far edge), the ones between are spaced evenly */
  const far = [...s].sort((a, b) => pos(a) + size(a) - (pos(b) + size(b))).pop()!;
  /* (an item that reaches from before the first to past the last leaves no room: the others are spaced among themselves) */
  if (far === s[0]) return distribute(s.slice(1), across);
  const last = far, mid = s.filter(r => r !== s[0] && r !== last);
  const room = pos(last) - (pos(s[0]) + size(s[0])), gap = (room - mid.reduce((a, r) => a + size(r), 0)) / (mid.length + 1);
  let at = pos(s[0]) + size(s[0]) + gap;
  for (const r of mid) { if (across) r.x = at; else r.y = at; at += size(r) + gap; }
  return true;
}

/** Moves the text boxes with these ids to the front or the back, or one place forward or back. */
export function reorder(frames: DFrame[], ids: Set<string>, how: 'front' | 'back' | 'forward' | 'backward'): DFrame[] {
  const pick = frames.filter(f => ids.has(f.id)), rest = frames.filter(f => !ids.has(f.id));
  if (how === 'front') return [...rest, ...pick];
  if (how === 'back') return [...pick, ...rest];
  const out = [...frames];
  const order = how === 'forward' ? [...out.keys()].reverse() : [...out.keys()];
  for (const i of order) {
    if (!ids.has(out[i].id)) continue;
    const j = how === 'forward' ? i + 1 : i - 1;
    if (j < 0 || j >= out.length || ids.has(out[j].id)) continue;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The size text in a box has when it was given none (the editor's default). */
const DEFAULT_PX = 11;
/** Font sizes inside rich text scaled (font-size:24px → 18px at 0.75). */
const scaleHtml = (html: string, k: number) => {
  /* sizes, spacing, indents and pictures' widths in points; text with no size of its own gets the default size scaled */
  let out = html.replace(/((?:font-size|line-height|letter-spacing|text-indent|width|height|margin|padding|border)[-a-z]*):\s*([^;"]+)/g, (_, p, v: string) => `${p}:${v.replace(/(-?[\d.]+)(px|pt|rem)\b/g, (_w, n, u) => `${+(Number(n) * k).toFixed(u === 'rem' ? 3 : 1)}${u}`)}`);
  if (Math.abs(k - 1) > 0.01 && typeof DOMParser !== 'undefined') {
    const d = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
    for (const b of d.body.querySelectorAll<HTMLElement>('p, li, h1, h2, h3, h4, td, th')) if (!b.style.fontSize && !b.closest('[style*="font-size"]')) b.style.fontSize = `${+(DEFAULT_PX * k).toFixed(1)}px`;
    out = d.body.innerHTML;
  }
  return out;
};

/** A slide's items scaled by k and moved by (dx, dy): the slide made another size with everything kept in proportion
 *  (PowerPoint's Ensure fit). A background that filled the old slide fills the new one. */
export function scalePage(p: DPage, k: number, dx: number, dy: number, to: { w: number; h: number }) {
  const at = (x: number, y: number) => [x * k + dx, y * k + dy];
  for (const f of p.frames) { [f.x, f.y] = at(f.x, f.y); f.w *= k; f.h *= k; f.html = scaleHtml(f.html, k); }
  for (const q of p.pics) { [q.x, q.y] = at(q.x, q.y); q.w *= k; q.h *= k; }
  for (const c of p.covers) {
    if (c.id.startsWith('CV:bg')) { c.x = 0; c.y = 0; c.w = to.w; c.h = to.h; continue; }
    [c.x, c.y] = at(c.x, c.y); c.w *= k; c.h *= k;
  }
  for (const b of p.boxes) { [b.x, b.y] = at(b.x, b.y); b.w *= k; b.h *= k; if (b.fs) b.fs *= k; }
  for (const t of p.texts) { [t.x, t.y] = at(t.x, t.y); if (t.size) t.size *= k; }
  for (const n of p.notes) [n.x, n.y] = at(n.x, n.y);
  for (const t of p.tables) { [t.x, t.y] = at(t.x, t.y); t.cols = t.cols.map(c => c * k); if (t.fs) t.fs *= k; }
  for (const l of p.links) { if (l.em) l.em *= k; if (l.width) l.width *= k; }
  for (const i of p.ink) mapInk(i, ([x, y, w]) => { const [a, b] = at(x, y); return [a, b, w * k]; });
  if (p.legend) [p.legend.x, p.legend.y] = at(p.legend.x, p.legend.y);
}

/** The usual slide sizes, in points. */
export const SLIDE_SIZES: { id: string; w: number; h: number }[] = [
  { id: 'wide', w: 960, h: 540 }, { id: 'standard', w: 720, h: 540 }, { id: 'a4', w: 841.89, h: 595.28 }, { id: 'letter', w: 792, h: 612 },
];

/** A deck's look (PowerPoint's design theme): the fonts of headings and of the rest, the text, accent and background
 *  colours. Applied to every slide; written into the PowerPoint file's theme. */
export interface DeckTheme { name: string; head: string; body: string; text: string; accent: string; bg: string }
export const THEMES: DeckTheme[] = [
  { name: 'Plain', head: 'Noto Sans', body: 'Noto Sans', text: '#16181D', accent: '#1F5FD6', bg: '#FFFFFF' },
  { name: 'Paper', head: 'Noto Serif', body: 'Noto Sans', text: '#1F2933', accent: '#A6321F', bg: '#F5F3EE' },
  { name: 'Night', head: 'Noto Sans', body: 'Noto Sans', text: '#F2F4F7', accent: '#E3B341', bg: '#16181D' },
  { name: 'Forest', head: 'Noto Serif', body: 'Noto Serif', text: '#17211B', accent: '#3B7A57', bg: '#FFFFFF' },
  { name: 'Harbour', head: 'Noto Sans', body: 'Noto Serif', text: '#14213D', accent: '#1F3A5F', bg: '#EEF1F6' },
];

/** A text box's words in a theme's fonts and colours: headings in the heading font and accent colour, the rest in the
 *  body font and text colour (colours set on single words stay). */
export function themeHtml(html: string, th: DeckTheme): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const el of d.body.querySelectorAll<HTMLElement>('h1, h2, h3, h4, [data-style="title"], [data-style="subtitle"]')) {
    el.style.fontFamily = `'${th.head}'`; el.style.color = th.accent;
  }
  for (const el of d.body.querySelectorAll<HTMLElement>('p, li, td, th, blockquote')) {
    if (el.closest('h1, h2, h3, h4, [data-style="title"], [data-style="subtitle"]') || el.matches('[data-style="title"], [data-style="subtitle"]')) continue;
    el.style.fontFamily = `'${th.body}'`; el.style.color = th.text;
  }
  return d.body.innerHTML;
}

/** A deck's footer (PowerPoint's Header and Footer): the words and the slide number on each slide, bottom left and right,
 *  in the theme's body font. Made again on each slide when changed; marked so they are found again. */
export function footerFrames(text: string, numbers: boolean, n: number, size: { w: number; h: number }, colour = '#5B6270', date?: { auto: boolean; text: string }): DFrame[] {
  const out: DFrame[] = [], y = size.h - 34, st = `font-size:12px;color:${colour};margin:0`;
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  /* (on a narrow slide the date stays clear of the number, and the words of the date) */
  const dx = Math.max(44, Math.min(size.w * 0.6 + 44, size.w - 96 - 8 - 60));
  if (text.trim()) out.push({ id: `FT:t${n}`, x: 36, y, w: date?.text.trim() ? Math.max(20, dx - 44) : size.w * 0.6, h: 18, html: `<p style="${st}">${esc(text.trim().slice(0, 200))}</p>`, lock: true });
  if (date?.text.trim()) out.push({ id: `FT:d${n}`, x: dx, y, w: Math.max(60, size.w * 0.4 - 148), h: 18, html: `<p style="${st};text-align:center">${date.auto ? `<span data-field="datetime1">${esc(date.text)}</span>` : esc(date.text.trim().slice(0, 60))}</p>`, lock: true });
  if (numbers) out.push({ id: `FT:n${n}`, x: size.w - 96, y, w: 60, h: 18, html: `<p style="${st};text-align:right"><span data-field="page">${n}</span></p>`, lock: true });
  /* (a slide too narrow for that: the frames share its width side by side, words widest, none over another) */
  const clear = out.every((f, i) => f.w > 0 && f.x + f.w <= (i + 1 < out.length ? out[i + 1].x : size.w));
  if (!clear) {
    const m = Math.min(36, size.w * 0.06), g = Math.min(8, size.w * 0.02), weight = (f: DFrame) => (f.id.startsWith('FT:t') ? 3 : f.id.startsWith('FT:d') ? 2 : 1.5);
    const room = size.w - 2 * m - g * (out.length - 1), sum = out.reduce((a, f) => a + weight(f), 0);
    let x = m;
    for (const f of out) { f.x = x; f.w = room * weight(f) / sum; x += f.w + g; }
  }
  return out;
}
