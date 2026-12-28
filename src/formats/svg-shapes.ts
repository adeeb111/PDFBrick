// An SVG picture as an editable drawing: rectangles, circles and ellipses as boxes (as outlines when they are turned or
// slanted), lines and paths as strokes, text as text, pictures kept inside it as pictures. Parts used again (<use>,
// symbols) are drawn where they are used, moved, turned and scaled as the file says; what the file hides stays out.
import type { DBox, DInk, DText } from '../draw/model';
import { NAMED } from './colour-names';
import { Left } from '../draw/left';
import { textWidth } from '../draw/measure';
import { blank, colour, fit, nid, ENTITIES, type DiagramPage } from './diagrams';

/** a b c d e f, as in SVG's matrix(): x' = ax + cy + e, y' = bx + dy + f */
type M = [number, number, number, number, number, number];
type Look = Record<string, string>;
const ONE: M = [1, 0, 0, 1, 0, 0];
const times = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const put = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A transform attribute as one matrix. */
export function transformOf(s: string): M {
  let m = ONE;
  for (const [, name, args] of s.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const n = (args.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number), a = n[0] ?? 0, r = (a * Math.PI) / 180;
    if (name === 'matrix') { if (n.length === 6) m = times(m, n as M); }
    else if (name === 'translate') m = times(m, [1, 0, 0, 1, a, n[1] ?? 0]);
    else if (name === 'scale') m = times(m, [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]);
    else if (name === 'skewX') m = times(m, [1, 0, Math.tan(r), 1, 0, 0]);
    else if (name === 'skewY') m = times(m, [1, Math.tan(r), 0, 1, 0, 0]);
    else { const [x, y] = [n[1] ?? 0, n[2] ?? 0], c = Math.cos(r), q = Math.sin(r); m = times(times(times(m, [1, 0, 0, 1, x, y]), [c, q, -q, c, 0, 0]), [1, 0, 0, 1, -x, -y]); }
  }
  return m;
}

function paint(v: string | undefined): string | undefined {
  const s = (v ?? '').trim().toLowerCase(), rgb = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?/.exec(s);
  if (rgb) return `#${[rgb[1], rgb[3], rgb[4]].map(x => Math.min(255, Math.round(Number(x) * (rgb[2] ? 2.55 : 1))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  return NAMED[s] ?? colour(/^#[0-9a-f]{3,4}$/.test(s) ? s.slice(0, 4).replace(/[0-9a-f]/g, '$&$&') : s);
}
/** A number or a share ("0.5", "50%") from 0 to 1; none or unreadable is 1. */
const share = (v: string | undefined): number => { const s = (v ?? '').trim(), n = parseFloat(s); return Number.isFinite(n) ? Math.min(1, Math.max(0, /%$/.test(s) ? n / 100 : n)) : 1; };
/** How solid a colour is: the alpha of rgba(), #RGBA and #RRGGBBAA; 1 for any other. */
function alphaOf(v: string | undefined): number {
  const s = (v ?? '').trim().toLowerCase(), a = /^rgba?\([^)]*?[\s,/]\s*([\d.]+%?)\s*\)$/.exec(s);
  if (a && (s.match(/[\d.]+%?/g) ?? []).length >= 4) return share(a[1]);
  if (/^#[0-9a-f]{4}$/.test(s)) return parseInt(s[4] + s[4], 16) / 255;
  if (/^#[0-9a-f]{8}$/.test(s)) return parseInt(s.slice(7), 16) / 255;
  return 1;
}

const rules = (s: string): Look => { const o: Look = {}; for (const p of s.split(';')) { const i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).replace(/!important/i, '').trim(); } return o; };
/** The plain rules of the file's own <style>: by class, id and tag (".cls-1, .cls-2 { … }", as Illustrator writes). */
function sheetOf(svg: Element): Map<string, Look> {
  const out = new Map<string, Look>(), css = [...svg.getElementsByTagName('style')].map(s => s.textContent ?? '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, names, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const n of names.split(',')) { const k = n.trim(); if (/^[.#]?[\w-]+$/.test(k)) out.set(k, { ...out.get(k), ...rules(body) }); }
  return out;
}
const KEPT = ['fill', 'stroke', 'stroke-width', 'font-size', 'visibility', 'font-weight', 'font-style', 'text-anchor', 'fill-opacity', 'stroke-opacity', 'stroke-dasharray', 'marker', 'marker-start', 'marker-mid', 'marker-end'];
/** (of the part alone, not passed down) */
const OWN = ['display', 'opacity', 'clip-path', 'mask', 'filter'];
/** (a part's opacity times every group's around it: it is not passed down as the others are, it multiplies) */
const OP = '-op';
const NOT_DRAWN = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'clippath', 'mask', 'lineargradient', 'radialgradient', 'symbol', 'marker', 'pattern', 'filter', 'script']);
/** More parts than this (a small file whose parts use each other many times over) are counted, not drawn. */
const MAX_PARTS = 50_000;
/** Parts nested deeper than this are not followed (real pictures nest a few dozen deep at most). */
const MAX_DEPTH = 200;

export function readSvgShapes(text: string): DiagramPage[] {
  // entities of its own would grow inside the browser's parser before any limit here sees them
  if (/<!ENTITY/i.test(text)) throw new Error(ENTITIES);
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
  if (svg.nodeName.toLowerCase().replace(/^svg:/, '') !== 'svg') throw new Error('this is not an SVG picture');
  const p = blank(), css = sheetOf(svg), ids = new Map([...svg.querySelectorAll('[id]')].map(e => [e.getAttribute('id')!, e] as const));
  const left = new Left();
  let skipped = 0, parts = 0;
  const boxOf = (e: Element) => { const v = (e.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number); return v.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? v : null; };
  const vb = boxOf(svg), W = vb?.[2] ?? (parseFloat(svg.getAttribute('width') ?? '') || 0), H = vb?.[3] ?? (parseFloat(svg.getAttribute('height') ?? '') || 0);
  /* the first number of a list ("100 200" for text with a place for each letter); a share is of the picture's size */
  const num = (e: Element, a: string) => { const s = e.getAttribute(a) ?? '', v = parseFloat(s) || 0; return /^\s*[-\d.]+%/.test(s) ? (v / 100) * (/^(y|height|cy|ry|y1|y2)$/.test(a) ? H : W) : v; };
  const href = (e: Element) => (e.getAttribute('href') ?? e.getAttribute('xlink:href') ?? e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '').trim();
  const lookOf = (e: Element, from: Look): Look & { display?: string } => {
    const o: Look = {};
    for (const k of KEPT) if (from[k] !== undefined) o[k] = from[k];
    const set = (s?: Look) => { if (s) for (const [k, v] of Object.entries(s)) if (v !== 'inherit') o[k] = v; };
    for (const k of [...KEPT, ...OWN]) { const v = e.getAttribute(k); if (v !== null && v !== 'inherit') o[k] = v.trim(); }
    set(css.get(e.nodeName.toLowerCase()));
    for (const c of (e.getAttribute('class') ?? '').split(/\s+/)) if (c) set(css.get(`.${c}`));
    if (e.id) set(css.get(`#${e.id}`));
    set(rules(e.getAttribute('style') ?? ''));
    o[OP] = String(share(from[OP]) * share(o.opacity));
    delete o.opacity;
    return o;
  };

  /* the part another one names: url(#id) */
  const named = (v: string | undefined) => ids.get(/^url\(\s*["']?#([^"')]+)/.exec(v ?? '')?.[1] ?? '');
  /* a colour: of a gradient the one between all of its stops, of a pattern the one given beside it, if any */
  const colourOf = (v: string | undefined): string | undefined => {
    if (!/^\s*url\(/.test(v ?? '')) return paint(v);
    left.add('shade');
    let g = named(v?.trim()), stops: Element[] = [];
    /* (a gradient may take its stops from another) */
    for (let k = 0; g && k < 5 && /gradient$/i.test(g.nodeName) && !(stops = [...g.children].filter(s => /stop$/i.test(s.nodeName))).length; k++) g = ids.get(href(g).replace(/^#/, ''));
    const l = stops.flatMap(s => { const c = paint(rules(s.getAttribute('style') ?? '')['stop-color'] ?? css.get(`.${s.getAttribute('class')}`)?.['stop-color'] ?? s.getAttribute('stop-color') ?? 'black'); return c ? [[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))] : []; });
    if (l.length) return `#${[0, 1, 2].map(i => Math.round(l.reduce((n, c) => n + c[i], 0) / l.length).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    return paint(/\)\s*(\S.*)$/.exec(v ?? '')?.[1]);
  };
  const draw = (e: Element, m0: M, from: Look, using: string[], depth = 0): void => {
    const tag = e.nodeName.toLowerCase().replace(/^svg:/, '');
    if (NOT_DRAWN.has(tag) && !(tag === 'symbol' && using.length)) return;
    if (++parts > MAX_PARTS) { skipped++; return; }
    /* groups inside groups past this (a crafted or machine-made file) are counted, not followed: the stack would end first */
    if (depth > MAX_DEPTH) { skipped++; return; }
    const look = lookOf(e, from), m = times(m0, transformOf(e.getAttribute('transform') ?? ''));
    if (look.display === 'none') return;
    for (const [k, what] of [['clip-path', 'clip'], ['mask', 'clip'], ['filter', 'shadow']] as const) if (/^url\(/.test(look[k] ?? '')) left.add(what);
    const inside = (at: M) => { for (const c of [...e.children]) draw(c, at, look, using, depth + 1); };
    if (tag === 'g' || tag === 'a' || tag === 'switch' || tag === 'symbol') { inside(m); return; }
    if (tag === 'svg') { inside(times(times(m, [1, 0, 0, 1, num(e, 'x'), num(e, 'y')]), into(e, e))); return; }
    if (tag === 'use') {
      const id = href(e).replace(/^#/, ''), to = ids.get(id);
      /* (a part that uses itself is drawn no further) */
      if (!to || using.includes(id) || using.length > 20) { skipped++; return; }
      const at = times(m, [1, 0, 0, 1, num(e, 'x'), num(e, 'y')]);
      draw(to, /^(svg:)?symbol$/i.test(to.nodeName) ? times(at, into(to, e)) : at, look, [...using, id], depth + 1);
      return;
    }
    if (look.visibility === 'hidden' || look.visibility === 'collapse') return;
    /* see-through: rgba() and #RRGGBBAA alpha, fill-opacity, stroke-opacity and opacity; a fully clear fill or outline is none */
    const fa = alphaOf(look.fill) * share(look['fill-opacity']), sa = alphaOf(look.stroke) * share(look['stroke-opacity']), go = share(look[OP]);
    const none = (v?: string) => v === 'none' || v === 'transparent', shown = !/^(image|text)$/.test(tag), fill = shown && fa > 0 ? colourOf(look.fill) : undefined, stroke = shown && sa > 0 ? colourOf(look.stroke) : undefined;
    const size = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, wide = (parseFloat(look['stroke-width'] ?? '') || 1.5) * size;
    const unseen = go <= 0 || ((none(look.fill) || fa <= 0) && (!look.stroke || none(look.stroke) || sa <= 0));
    /* one opacity per shape: its fill's when it is filled, else its outline's */
    const opOf = (filled: boolean) => { const v = Math.round(go * (filled ? fa : sa) * 100) / 100; return v < 1 ? { op: Math.max(0, v) } : {}; };
    /* upright: not turned, or by a quarter turn; only then is a box still a box */
    const flat = (Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6) || (Math.abs(m[0]) < 1e-6 && Math.abs(m[3]) < 1e-6);
    const area = (x: number, y: number, w: number, h: number) => { const c = [put(m, x, y), put(m, x + w, y), put(m, x, y + h), put(m, x + w, y + h)], xs = c.map(q => q[0]), ys = c.map(q => q[1]), l = Math.min(...xs), t = Math.min(...ys); return { x: l, y: t, w: Math.max(...xs) - l, h: Math.max(...ys) - t }; };
    /* a dashed line, a dotted one when its dashes are no longer than it is thick */
    const gaps = (look['stroke-dasharray'] ?? '').split(/[\s,]+/).map(parseFloat).filter(n => n >= 0), dash = stroke && gaps.some(n => n > 0) ? (gaps[0] <= (parseFloat(look['stroke-width'] ?? '') || 1) * 1.2 ? 'dot' as const : 'dash' as const) : undefined;
    /* an arrow head at an end (a mark made of lines; a dot or a bar is none), as Draw has it at the end of an open line */
    const mark = (k: string) => { const v = look[k] ?? look.marker, m1 = named(v?.trim()); if (!m1 || !stroke) return false; const d = [...m1.getElementsByTagName('*')].find(x => /^(path|polygon|polyline)$/i.test(x.nodeName)); return d ? true : (left.add('ends'), false); };
    /* `first`, `last`: this is the beginning, the end, of the whole line (a path may have several pieces) */
    const line = (given: [number, number][], closed: boolean, first = true, last = true) => {
      if (given.length < 2) return;
      const s = first && mark('marker-start'), z = last && mark('marker-end'), head = (s || z) && !(fill && closed); if (first && named((look['marker-mid'] ?? look.marker)?.trim())) left.add('ends'); if (s && (z || !head)) left.add('ends'); else if (z && !head) left.add('ends');
      const pts = head && !z ? [...given].reverse() : given;
      p.ink.push({ id: nid('K:'), col: stroke ?? fill ?? '#16181D', kind: head ? 'arrow' : 'pen', straight: true, ...(dash ? { dash } : {}), ...(fill && closed ? { fill } : {}), ...opOf(!!fill && (closed || !stroke)), pts: pts.map(([x, y]) => [...put(m, x, y), wide]) } as DInk);
    };
    const box = (shape: 'box' | 'circle', x: number, y: number, w: number, h: number, outline: () => [number, number][]) => {
      if (!(w > 0 && h > 0) || unseen) return;
      if (!flat) { line(outline(), true); return; }
      const b = area(x, y, w, h); if (dash) left.add('dash');
      p.boxes.push({ id: nid('DB:'), text: '', shape, x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h, ...(stroke ? { color: stroke } : {}), ...(fill ? { fill } : {}), ...opOf(!!fill) } as DBox);
    };
    if (tag === 'rect') { const x = num(e, 'x'), y = num(e, 'y'), w = num(e, 'width'), h = num(e, 'height'); box('box', x, y, w, h, () => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]); return; }
    if (tag === 'circle' || tag === 'ellipse') {
      const rx = num(e, tag === 'circle' ? 'r' : 'rx'), ry = num(e, tag === 'circle' ? 'r' : 'ry'), cx = num(e, 'cx'), cy = num(e, 'cy');
      box('circle', cx - rx, cy - ry, rx * 2, ry * 2, () => Array.from({ length: 33 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 16), cy + ry * Math.sin((i * Math.PI) / 16)] as [number, number]));
      return;
    }
    if (tag === 'text') { words(e, m, look, size); return; }
    if (tag === 'image') {
      const src = href(e).replace(/\s+/g, ''), w = num(e, 'width'), h = num(e, 'height');
      if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(src) && w > 0 && h > 0) { p.pics.push({ id: nid('DP:'), ...area(num(e, 'x'), num(e, 'y'), w, h), src }); if (!flat) skipped++; }
      else skipped++;
      return;
    }
    if (tag === 'line') { if (!unseen) line([[num(e, 'x1'), num(e, 'y1')], [num(e, 'x2'), num(e, 'y2')]], false); return; }
    if (tag === 'polyline' || tag === 'polygon') {
      const n = (e.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number), pts: [number, number][] = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      if (tag === 'polygon' && pts.length) pts.push(pts[0]);
      if (!unseen) line(pts, tag === 'polygon');
      return;
    }
    if (tag === 'path') {
      if (unseen) return;
      /* each piece of the path is its own stroke: no line is drawn from the end of one to the start of the next */
      /* (a fill fills every piece, closed or not, as SVG does: each is taken as closed for its fill) */
      const d = e.getAttribute('d') ?? '', starts: number[] = [], pts = pathPoints(d, starts);
      starts.forEach((s, i) => line(pts.slice(s, starts[i + 1] ?? pts.length), true, !i, i === starts.length - 1));
      return;
    }
    skipped++;
  };
  /* the inner size of a symbol or an svg inside this one, made to fit where it is used */
  const into = (e: Element, at: Element): M => {
    const v = boxOf(e); if (!v) return ONE;
    const w = num(at, 'width') || num(e, 'width') || v[2], h = num(at, 'height') || num(e, 'height') || v[3], k = Math.min(w / v[2], h / v[3]);
    return [k, 0, 0, k, (w - v[2] * k) / 2 - v[0] * k, (h - v[3] * k) / 2 - v[1] * k];
  };
  /* text: a part with a place of its own (a new line) is a text of its own */
  const words = (e: Element, m: M, look: Look, scale: number) => {
    const turned = Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6;
    let x = num(e, 'x') + num(e, 'dx'), y = num(e, 'y') + num(e, 'dy'), said = '', at = look;
    const px = (l: Look) => parseFloat(l['font-size'] ?? '') || 12;
    const end = () => {
      const s = said.replace(/\s+/g, ' ').trim(); said = '';
      if (!s) return;
      const [X0, Y] = put(m, x, y), c = colourOf(at.fill), size = Math.max(1, Math.round(px(at) * scale)), b = /^(bold|[6-9]00)$/.test(at['font-weight'] ?? '');
      /* (words set round their place, or up to it, begin that much further left) */
      const X = X0 - (at['text-anchor'] === 'middle' ? 0.5 : at['text-anchor'] === 'end' ? 1 : 0) * textWidth(s, size, b);
      if (/^(italic|oblique)/.test(at['font-style'] ?? '')) left.add('italic');
      /* see-through words: their fill's alpha, fill-opacity and the opacity of every group around them */
      const op = Math.round(alphaOf(at.fill) * share(at['fill-opacity']) * share(at[OP]) * 100) / 100;
      p.texts.push({ id: nid('DT:'), text: s, x: X, y: Y, size, ...(c ? { color: c } : {}), ...(b ? { b: true } : {}), ...(op < 1 ? { op: Math.max(0, op) } : {}) } as DText);
      if (turned) skipped++;
    };
    const walk = (n: Element, l: Look, depth = 0) => {
      if (depth > MAX_DEPTH) { skipped++; return; }
      for (const c of [...n.childNodes]) {
        if (c.nodeType === 3 || c.nodeType === 4) { if (!said.trim()) at = l; said += c.nodeValue ?? ''; continue; }
        if (c.nodeType !== 1 || NOT_DRAWN.has(c.nodeName.toLowerCase())) continue;
        const t = c as Element, own = lookOf(t, l);
        if (own.display === 'none' || own.visibility === 'hidden') continue;
        /* (words along a curve start where it does, in a straight line) */
        const way = /textpath$/i.test(t.nodeName) ? ids.get(href(t).replace(/^#/, '')) : undefined; if (/textpath$/i.test(t.nodeName)) left.add('path');
        const at0 = way && pathPoints(way.getAttribute('d') ?? '')[0]; if (at0) { end(); [x, y] = at0; }
        if (['x', 'y', 'dy'].some(a => t.hasAttribute(a))) {
          end();
          const em = (a: string) => { const s = t.getAttribute(a) ?? ''; return (parseFloat(s) || 0) * (/em\s*$/.test(s) ? px(own) : 1); };
          if (t.hasAttribute('x')) x = num(t, 'x');
          if (t.hasAttribute('y')) y = num(t, 'y');
          y += em('dy');
        }
        walk(t, own, depth + 1);
      }
    };
    walk(e, look); end();
  };
  /* a viewBox starting away from 0 0 moves the drawing back */
  const top = lookOf(svg, {});
  for (const c of [...svg.children]) draw(c, vb ? [1, 0, 0, 1, -vb[0], -vb[1]] : ONE, top, []);
  return [{ ...fit(p, 'SVG', skipped), ...(left.told ? { told: left.told } : {}) }];
}

/** A path's points (lines and curves sampled), absolute and relative, for M L H V C S Q T Z. Arcs go straight. `starts`
 *  is given the place in the list where each piece of the path begins. */
export function pathPoints(d: string, starts: number[] = []): [number, number][] {
  const tok = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: [number, number][] = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, qx = 0, qy = 0, ended = false;
  const n = () => Number(tok[i++]);
  /* an arc's two flags are one digit each and may run into what follows ("01162.55" is 0, 1 and 162.55) */
  const flag = () => { const s = tok[i]; if (s && s.length > 1 && /^[01]/.test(s)) { tok[i] = s.slice(1); return +s[0]; } return n(); };
  const curve = (pts: [number, number][], q: boolean) => {
    const [p0, p1, p2, p3] = pts;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8, u = 1 - t, mix = (a: 0 | 1) => (q ? u * u * p0[a] + 2 * u * t * p1[a] + t * t * p2[a] : u * u * u * p0[a] + 3 * u * u * t * p1[a] + 3 * u * t * t * p2[a] + t * t * t * p3[a]);
      out.push([mix(0), mix(1)]);
    }
  };
  for (let guard = 0; i < tok.length && out.length < 20000 && guard < 200000; guard++) {
    if (/^[a-zA-Z]$/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), bx = rel ? x : 0, by = rel ? y : 0;
    /* (after a closed piece, one that goes on without a move starts where that one did) */
    if (ended && C !== 'M' && C !== 'Z') { starts.push(out.length); out.push([x, y]); }
    ended = false;
    if (C === 'M') { x = bx + n(); y = by + n(); sx = x; sy = y; starts.push(out.length); out.push([x, y]); cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { x = bx + n(); y = by + n(); out.push([x, y]); }
    else if (C === 'H') { x = bx + n(); out.push([x, y]); }
    else if (C === 'V') { y = by + n(); out.push([x, y]); }
    else if (C === 'C') { const a: [number, number] = [bx + n(), by + n()], b: [number, number] = [bx + n(), by + n()], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, b, e], false); cx = b[0]; cy = b[1]; x = e[0]; y = e[1]; qx = x; qy = y; continue; }
    else if (C === 'S') { const a: [number, number] = [2 * x - cx, 2 * y - cy], b: [number, number] = [bx + n(), by + n()], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, b, e], false); cx = b[0]; cy = b[1]; x = e[0]; y = e[1]; qx = x; qy = y; continue; }
    /* a smooth quadratic (T) takes its control point mirrored from the one before, when that was a Q or T */
    else if (C === 'Q' || C === 'T') { const a: [number, number] = C === 'Q' ? [bx + n(), by + n()] : [2 * x - qx, 2 * y - qy], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, e], true); x = e[0]; y = e[1]; cx = x; cy = y; qx = a[0]; qy = a[1]; continue; }
    else if (C === 'A') { n(); n(); n(); flag(); flag(); x = bx + n(); y = by + n(); out.push([x, y]); }
    else if (C === 'Z') { x = sx; y = sy; out.push([x, y]); ended = true; }
    else i++;
    /* (a smooth curve after anything but a curve starts from its own place) */
    cx = x; cy = y; qx = x; qy = y;
  }
  return out.slice(0, 20000);
}
