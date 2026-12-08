// What the sketch engine's parts (sketch.ts) become: a web page made of real, editable parts (Sketch to Web), a web
// page that keeps the drawing as drawn with real links and words on top (Paint to Web), a sheet (a drawn grid), a
// document, a slide, or the drawing itself with its rough shapes made clean. A scribble has no words yet, so it gets
// short placeholder words in the person's language, to be typed over.
import { uid, type DPage, type DBox, type DInk, type DFrame, type DTable } from './model';
import { strokeKind, layout, rows, type Node, type Piece } from './sketch';
import { BASE_CSS, LOOK, lookCss } from '../web/sections';

type T = (s: string) => string;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Where a part goes, as the person typed it: a web page (www.x.org gets https://), an email address, a phone number, a page
 *  of the site or a place in this one. Anything else (javascript:, data:, file:) goes nowhere. */
export function linkOf(typed: string | undefined): string {
  /* (a browser ignores control characters and line ends in an address, so they are taken out before looking) */
  const u = (typed ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!u) return '#';
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(u)) return `mailto:${u}`;
  if (/^www\./i.test(u)) return `https://${u}`;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1].toLowerCase();
  /* ("localhost:3000" and "x.org:8080/a" are addresses, not schemes) */
  if (scheme && /^[^/:]+:\d+(?:[/?#]|$)/.test(u) && !/^(tel|sms)$/.test(scheme)) return `http://${u}`;
  return !scheme || /^(https?|mailto|tel|sms)$/.test(scheme) ? u : '#';
}
const href = (n: Piece) => esc(linkOf(n.href));
/** a grey picture spot, stretched to the drawn size (its width and height keep the shape), to be replaced by a real
 *  picture; a PNG, since the page editor takes no SVG pictures (they can carry scripts) */
const SPOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48+Y9AAWPAsgZErxQAAAAAElFTkSuQmCC';
const spot = (_w: number, _h: number) => SPOT;
const words = (n: Piece, t: T) => n.text?.trim() || (n.kind === 'heading' ? t('Your heading') : n.kind === 'button' ? t('Button') : n.kind === 'link' ? t('Link') : n.kind === 'picture' ? t('Picture') : Array.from({ length: n.lines ?? 1 }, () => t('Your words go here.')).join(' '));

// ---------------------------------------------------------------- Sketch to Web
const SKETCH_CSS = `.sk-row { display: grid; grid-template-columns: var(--cols, 1fr); gap: calc(var(--site-space, 8px) * 3); align-items: start; }
.sk-box { display: flex; flex-direction: column; gap: calc(var(--site-space, 8px) * 1.5); padding: calc(var(--site-space, 8px) * 3); border: 1px solid var(--site-line, #e5e5ea); border-radius: var(--site-radius, 12px); }
.sk-box > *, .sk-row > * { margin-bottom: 0; }
.sk-pic { width: 100%; height: auto; background: #ececef; border-radius: var(--site-radius, 12px); object-fit: cover; }
.sk-table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
.sk-table th, .sk-table td { border: 1px solid var(--site-line, #e5e5ea); padding: 8px 12px; text-align: left; }
.sk-table th { background: color-mix(in srgb, var(--site-accent, #a6321f) 7%, transparent); }
main > .site-section + .site-section { padding-top: calc(var(--site-space, 8px) * 2); }
@media (max-width: 720px) { .sk-row { grid-template-columns: 1fr; } }`;

/** A real web page from the sketch: header with the site's name and menu, a section for each row of the drawing (its
 *  parts side by side in columns as wide as drawn, one under another on a phone), a footer. */
export function toWeb(pieces: Piece[], t: T, opts: { title?: string; lang?: string } = {}): string {
  const tree = layout(pieces);
  let h1 = false;
  const heading = (n: Piece, depth: number) => { const lvl = !h1 ? 1 : depth > 0 ? 3 : 2; h1 = true; return `<h${lvl}>${esc(words(n, t))}</h${lvl}>`; };
  const one = (n: Node, depth: number): string => {
    switch (n.kind) {
      case 'heading': return heading(n, depth);
      case 'text': return `<p>${esc(words(n, t))}</p>`;
      case 'link': return `<p><a href="${href(n)}">${esc(words(n, t))}</a></p>`;
      case 'button': return `<p><a class="site-button" href="${href(n)}">${esc(words(n, t))}</a></p>`;
      case 'picture': return `<img class="sk-pic" src="${n.src && /^data:image\//.test(n.src) ? n.src : spot(n.w, n.h)}" alt="${esc(n.text?.trim() ?? '')}" width="${Math.round(n.w)}" height="${Math.round(n.h)}">`;
      case 'table': return table(n.rows ?? [[]], n.plain);
      default: return `<div class="sk-box">${n.text ? heading(n, depth + 1) : ''}${group(n.kids, depth + 1)}</div>`;
    }
  };
  const group = (ns: Node[], depth: number) => rows(ns).map(r => r.length === 1 ? one(r[0], depth) : `<div class="sk-row" style="--cols:${cols(r)}">${r.map(n => `<div>${one(n, depth)}</div>`).join('')}</div>`).join('\n');
  const header = tree.find(n => n.kind === 'header'), footer = tree.find(n => n.kind === 'footer');
  const body = tree.filter(n => n !== header && n !== footer);
  let head = '';
  if (header) {
    const [brand, ...rest] = header.kids.length ? header.kids : [header];
    const menu = rest.map(n => `<a href="${href(n)}">${esc(n.text?.trim() || t('Link'))}</a>`).join('');
    head = `<header class="site-wrap site-header"><a class="site-brand" href="#">${esc((brand === header ? header.text : brand.text)?.trim() || t('Your site'))}</a>${menu ? `<nav class="site-menu" aria-label="${esc(t('Menu'))}">${menu}</nav>` : ''}</header>`;
  }
  const main = rows(body).map(r => `<section class="site-section"><div class="site-wrap">${r.length === 1 && r[0].kind === 'box' ? `${r[0].text ? heading(r[0], 0) : ''}${group(r[0].kids, 0)}` : r.length === 1 ? one(r[0], 0) : `<div class="sk-row" style="--cols:${cols(r)}">${r.map(n => `<div>${one(n, 0)}</div>`).join('')}</div>`}</div></section>`).join('\n');
  const foot = footer ? `<footer class="site-footer"><div class="site-wrap">${footer.kids.length ? group(footer.kids, 1) : `<p>${esc(footer.text ?? '')}</p>`}</div></footer>` : '';
  const title = opts.title || header?.text || (body.flatMap(all).find(n => n.kind === 'heading' && n.text)?.text) || t('My page');
  return page(title, `${head}\n<main>\n${main.includes('<h1') ? main : `<section class="site-title"><div class="site-wrap"><h1>${esc(title)}</h1></div></section>\n${main}`}\n</main>\n${foot}`, opts.lang ?? 'en', SKETCH_CSS);
}
/** The sketch as a part to put into a page already open in Web Studio: its sections, and the few rules they need
 *  (the site's button and section rules, which read the page's own look when it has one). */
export function toWebPart(pieces: Piece[], t: T): { html: string; css: string } {
  const full = toWeb(pieces, t);
  const body = /<body>([\s\S]*)<\/body>/.exec(full)?.[1] ?? '';
  const main = /<main>([\s\S]*)<\/main>/.exec(body)?.[1] ?? body;
  const site = BASE_CSS.split('\n').filter(l => /^\.site-(wrap|button|section|muted)\b/.test(l)).join('\n');
  return { html: `<div class="sk-part">${main.replace(/<section class="site-title">[\s\S]*?<\/section>/, '')}</div>`, css: `${site}\n${SKETCH_CSS}` };
}
const all = (n: Node): Node[] => [n, ...n.kids.flatMap(all)];
/** columns as wide as drawn, in whole parts of 12 */
const cols = (r: Piece[]) => { const w = r.reduce((s, n) => s + n.w, 0); return r.map(n => `${Math.max(1, Math.round((n.w / w) * 12))}fr`).join(' '); };
/* (an empty cell keeps a line's height: a space that does not collapse) */
const cellOf = (c: string) => esc(c) || '&nbsp;';
const table = (rs: string[][], plain = false) => `<table class="sk-table">${plain ? '' : `<thead><tr>${(rs[0] ?? []).map(c => `<th scope="col">${cellOf(c)}</th>`).join('')}</tr></thead>`}<tbody>${rs.slice(plain ? 0 : 1).map(r => `<tr>${r.map(c => `<td>${cellOf(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const page = (title: string, body: string, lang: string, css: string) => `<!DOCTYPE html>
<html lang="${esc(lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <style>
${lookCss(LOOK)}
${BASE_CSS}
${css}
  </style>
</head>
<body>
${body}
</body>
</html>
`;

// ---------------------------------------------------------------- Paint to Web
const ART_CSS = `.art { position: relative; max-width: var(--w); margin: 0 auto; }
.art > img { display: block; width: 100%; height: auto; }
.art-hit { position: absolute; display: block; border-radius: 6px; }
/* (on a small screen the drawing shrinks and its links with it: a finger still gets a spot it can hit) */
@media (pointer: coarse) { .art-hit::after { content: ""; position: absolute; left: 50%; top: 50%; width: max(100%, 44px); height: max(100%, 44px); transform: translate(-50%, -50%); } }
.art-hit:hover { background: color-mix(in srgb, var(--site-accent, #a6321f) 10%, transparent); }
.art-hit:focus-visible { outline: 2px solid var(--site-accent, #a6321f); outline-offset: 2px; }
.art-words { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
.art-phone { display: none; }
@media (max-width: 640px) { .art-wide.has-phone { display: none; } .art-phone { display: block; } }`;

/** the drawing as a picture (a PNG data address: the page editor takes no SVG pictures) and the area it covers */
export interface Art { img: string; box: { x: number; y: number; w: number; h: number }; pieces: Piece[] }
/** A web page that keeps the drawing exactly as drawn (a picture of it), with real links and buttons laid over the
 *  parts marked as such, and every part's words there for screen readers (and search) in reading order. A second
 *  drawing, when given, is the page on a phone. */
export function toArt(wide: Art, t: T, opts: { title?: string; lang?: string; phone?: Art } = {}): string {
  const block = (a: Art, cls: string) => {
    const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
    const tree = layout(a.pieces).flatMap(all);
    let h1 = false;
    const parts = tree.map(n => {
      const at = `left:${pct(n.x - a.box.x, a.box.w)};top:${pct(n.y - a.box.y, a.box.h)};width:${pct(n.w, a.box.w)};height:${pct(n.h, a.box.h)}`;
      const w = esc(n.text?.trim() ?? '');
      if (n.kind === 'button' || n.kind === 'link') return `<a class="art-hit" style="${at}" href="${href(n)}">${`<span class="art-words">${w || esc(words(n, t))}</span>`}</a>`;
      if (!w) return '';
      if (n.kind === 'heading') { const l = h1 ? 2 : 1; h1 = true; return `<h${l} class="art-words">${w}</h${l}>`; }
      if (n.kind === 'picture') return `<span class="art-words" role="img" aria-label="${w}"></span>`;
      return `<p class="art-words">${w}</p>`;
    }).filter(Boolean).join('\n');
    const alt = h1 ? '' : esc(opts.title ?? '');
    return `<div class="art ${cls}" style="--w:${Math.round(a.box.w * 1.5)}px">${!h1 && opts.title ? `<h1 class="art-words">${esc(opts.title)}</h1>` : ''}<img src="${esc(a.img)}" alt="${alt}" width="${Math.round(a.box.w)}" height="${Math.round(a.box.h)}">
${parts}</div>`;
  };
  const body = `<main>\n${block(wide, `art-wide${opts.phone ? ' has-phone' : ''}`)}\n${opts.phone ? block(opts.phone, 'art-phone') : ''}\n</main>`;
  return page(opts.title || t('My page'), body, opts.lang ?? 'en', ART_CSS);
}

// ---------------------------------------------------------------- Sketch to Sheets
/** The drawn grids as CSV (one table under another, a blank row between); null when there is no grid. */
export function toCsv(pieces: Piece[]): string | null {
  const tbs = layout(pieces).flatMap(all).filter(n => n.kind === 'table' && n.rows?.length);
  if (!tbs.length) return null;
  /* (words that a spreadsheet would work out as a formula stay words, also after a space; -5 and +3.2% are numbers) */
  const acts = (s: string) => /^\s*[=+\-@]/.test(s) && !/^\s*[-+]?[\d.,]+\s*%?\s*$/.test(s);
  const cell = (s: string) => (/[",\n\r]/.test(s) || acts(s) ? `"${(acts(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s);
  return tbs.map(tb => tb.rows!.map(r => r.map(cell).join(',')).join('\r\n')).join('\r\n\r\n') + '\r\n';
}

// ---------------------------------------------------------------- Sketch to Write
/** A document in reading order: headings, paragraphs, links, tables, picture spots. */
export function toDoc(pieces: Piece[], t: T): string {
  let h1 = false;
  const one = (n: Node, d: number): string => {
    switch (n.kind) {
      case 'heading': { const l = !h1 ? 1 : d ? 3 : 2; h1 = true; return `<h${l}>${esc(words(n, t))}</h${l}>`; }
      case 'text': return `<p>${esc(words(n, t))}</p>`;
      case 'link': case 'button': return n.kind === 'button' && !n.text?.trim() ? '' : `<p><a href="${href(n)}">${esc(words(n, t))}</a></p>`;
      case 'picture': return n.src && /^data:image\//.test(n.src) ? `<p><img src="${n.src}" alt="${esc(n.text ?? '')}" style="max-width:100%"></p>` : `<p style="color:#6e6e73">[${esc(words(n, t))}]</p>`;
      case 'table': return table(n.rows ?? [[]], n.plain).replace(' class="sk-table"', ' border="1" style="border-collapse:collapse;width:100%"');
      default: return `${n.text ? `<h${h1 ? 2 : 1}>${esc(n.text)}</h${h1 ? 2 : 1}>` : ''}${n.kids.map(k => one(k, d + 1)).join('')}`;
    }
  };
  return layout(pieces).map(n => one(n, 0)).join('') || '<p><br></p>';
}

// ---------------------------------------------------------------- Sketch to Slides
/** A slide: the sketch fitted into it, the first heading as the slide's title, words as text boxes, picture spots
 *  as boxes, grids as tables, kept where they were drawn. */
export function toSlide(pieces: Piece[], t: T, size = { w: 960, h: 540 }): DPage {
  const ns = layout(pieces).flatMap(all).filter(n => n.kind !== 'box' && n.kind !== 'header' && n.kind !== 'footer');
  const out: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [] };
  if (!ns.length) return out;
  const L = Math.min(...ns.map(n => n.x)), T = Math.min(...ns.map(n => n.y)), W = Math.max(...ns.map(n => n.x + n.w)) - L, H = Math.max(...ns.map(n => n.y + n.h)) - T;
  const k = Math.min((size.w - 120) / Math.max(1, W), (size.h - 100) / Math.max(1, H), 2.5), ox = (size.w - W * k) / 2, oy = (size.h - H * k) / 2;
  const at = (n: Piece) => ({ x: ox + (n.x - L) * k, y: oy + (n.y - T) * k, w: Math.max(40, n.w * k), h: Math.max(24, n.h * k) });
  let titled = false;
  for (const n of ns) {
    const r = at(n);
    if (n.kind === 'heading' && !titled) { titled = true; out.frames.push({ id: uid('TF:'), ph: 'title', ...r, h: Math.max(r.h, 50), html: `<p data-style="title" style="font-size:36px;line-height:1.1;margin:0;color:#16181D">${esc(words(n, t))}</p>` } as DFrame); continue; }
    /* (words get room to run on: a scribble is shorter than the words standing for it) */
    if (n.kind === 'heading' || n.kind === 'text' || n.kind === 'link') { out.frames.push({ id: uid('TF:'), ...r, w: Math.max(r.w, Math.min(260, size.w - r.x - 20)), html: `<p style="font-size:${n.kind === 'heading' ? 26 : 18}px;line-height:1.3;margin:0;color:#3F4652">${esc(words(n, t))}</p>` } as DFrame); continue; }
    if (n.kind === 'button') { out.boxes.push({ id: uid('DB:'), shape: 'box', text: words(n, t), x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, fill: '#a6321f', color: '#a6321f' } as DBox); continue; }
    if (n.kind === 'picture') {
      if (n.src) out.pics.push({ id: uid('DP:'), ...r, src: n.src });
      else out.boxes.push({ id: uid('DB:'), shape: 'box', text: t('Picture'), x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, fill: '#ECECEF', color: '#C7C7CC' } as DBox);
      continue;
    }
    if (n.kind === 'table' && n.rows?.length) { const c = Math.max(1, ...n.rows.map(x => x.length)); out.tables.push({ id: uid('TB:'), x: r.x, y: r.y, cols: Array.from({ length: c }, () => r.w / c), rows: n.rows.map(x => [...x, ...Array<string>(c - x.length).fill('')]), header: !n.plain, fs: 12 } as DTable); }
  }
  return out;
}

// ---------------------------------------------------------------- tidy drawing (clean PDF and SVG)
/** The page with its rough pen shapes made clean: drawn boxes and ovals become real boxes (pictures keep their X),
 *  straight strokes become straight lines; scribbles and the rest stay as drawn. */
export function tidy(p: DPage): { page: DPage; changed: number } {
  let changed = 0;
  const boxes: DBox[] = [], ink: DInk[] = [];
  for (const k of p.ink) {
    if (k.hide || k.lock || (k.kind !== 'pen' && k.kind !== 'marker') || k.straight) { ink.push(k); continue; }
    const s = strokeKind(k), r = s.r;
    if (s.k === 'rect' || s.k === 'oval') { boxes.push({ id: k.id, shape: s.k === 'rect' ? 'box' : 'circle', text: '', x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, color: k.col } as DBox); changed++; continue; }
    if (s.k === 'h' || s.k === 'v' || s.k === 'diag') {
      const a = k.pts[0], z = k.pts[k.pts.length - 1], w = a[2] || 2;
      const ends: [number, number, number][] = s.k === 'h' ? [[a[0], (a[1] + z[1]) / 2, w], [z[0], (a[1] + z[1]) / 2, w]] : s.k === 'v' ? [[(a[0] + z[0]) / 2, a[1], w], [(a[0] + z[0]) / 2, z[1], w]] : [[a[0], a[1], w], [z[0], z[1], w]];
      ink.push({ ...k, straight: true, pts: ends }); changed++; continue;
    }
    ink.push(k);
  }
  return { page: { ...p, boxes: [...p.boxes, ...boxes], ink }, changed };
}
