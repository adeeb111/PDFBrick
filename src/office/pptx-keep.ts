// A PowerPoint slide changed here is written again from what PDFBrick read of it (pptx-io slidesToPptx), and that
// writing knows only what PDFBrick draws: a theme's gradient becomes a colour, an elbow connector a line, a group
// inside a group one group. So each of its shapes is compared with what the same writing makes of the slide as it
// stands in the file: a shape that comes out the same was not changed here and goes back as PowerPoint wrote it; one
// whose words alone changed keeps PowerPoint's shape with its new words; a group whose shapes all go back so keeps
// its groups inside it and their placing. Anything else is written as PDFBrick drew it. Kept light (package.ts uses
// it): pptx-io, which reads and writes slides, hands in how a slide in the file is written (setOwnLook).
import { childrenOf } from './docx-keep';

/** How each of these slide parts of the file comes out written again unchanged (set by pptx-io when it loads). */
let ownLook: ((original: Uint8Array, parts: string[]) => Map<string, string>) | null = null;
export const setOwnLook = (f: typeof ownLook) => { ownLook = f; };
export function ownLooks(original: Uint8Array, parts: string[]): Map<string, string> {
  if (!ownLook || !parts.length) return new Map();
  try { return ownLook(original, parts); } catch { return new Map(); }
}

/* a relationship named in a shape: a picture, a link, a slide it jumps to */
const REL = /(\s[\w-]+:(?:id|embed|link|pict)=")([^"]+)"/g;
/** XML with each relationship in it replaced by what it leads to (`to`), so shapes of two files can be compared. */
/* (and without the language its words are checked in: choosing another does not rewrite a shape PowerPoint made) */
export const relKeyed = (xml: string, to: (id: string) => string) => xml.replace(/(<a:(?:rPr|endParaRPr)) lang="[^"]*"/g, '$1').replace(REL, (_w, a, id) => `${a}${to(id).replace(/[&<>"']/g, '_')}"`);
/** A picture's bytes in few characters, worked out once for each picture (a part's bytes are replaced, never changed in place). */
const bytesKeys = new WeakMap<Uint8Array, string>();
export function bytesKey(b: Uint8Array | undefined): string {
  if (!b) return '';
  let k = bytesKeys.get(b);
  if (k === undefined) { let h = 0; for (let i = 0; i < b.length; i++) h = (Math.imul(h, 31) + b[i]) | 0; bytesKeys.set(b, k = `${b.length}.${h}`); }
  return k;
}
/** Marks a relationship that is the original slide's own, in shapes put back from it. */
export const OWN_REL = 'own:';

const SHAPES = /^(sp|cxnSp|pic|graphicFrame|grpSp|contentPart|AlternateContent)$/;
const nameOf = (el: string) => /^<(?:[\w-]+:)?([\w-]+)/.exec(el)?.[1] ?? '';
const idOf = (el: string) => /<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d+)"/.exec(el)?.[1];
const TREE = /<((?:[\w-]+:)?)spTree\b[^>]*>([\s\S]*)<\/\1spTree>/;
/** A group's inside: what comes between its own tags. */
const inside = (el: string) => /^<([\w-]+:)?grpSp\b[^>]*>([\s\S]*)<\/\1grpSp>$/.exec(el)?.[2] ?? '';

type Node = { xml: string; name: string; id?: string; kids?: Node[]; up?: Node };
function nodes(inner: string, up?: Node): Node[] {
  return childrenOf(inner).filter(el => SHAPES.test(nameOf(el))).map(xml => {
    const n: Node = { xml, name: nameOf(xml), id: idOf(xml), up };
    if (n.name === 'grpSp') n.kids = nodes(inside(xml), n);
    return n;
  });
}
const walk = (list: Node[], f: (n: Node) => void) => { for (const n of list) { f(n); if (n.kids) walk(n.kids, f); } };
/** A group's own part: its place (the shapes in it left out). */
const wrapper = (g: Node) => /<(?:[\w-]+:)?grpSpPr\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?grpSpPr>)/.exec(g.xml)?.[0] ?? '';
/** A group that places its shapes where they say (no move, size or turn of its own): their places are the slide's. */
const plain = (g: Node) => {
  const xf = /<(?:[\w-]+:)?xfrm\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?xfrm>/.exec(wrapper(g)); if (!xf) return true;
  if (/\s(?:rot|flipH|flipV)="(?!0")/.test(xf[1])) return false;
  const v = (tag: string, a: string) => new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*\\s${a}="(-?\\d+)"`).exec(xf[2])?.[1];
  return v('off', 'x') === v('chOff', 'x') && v('off', 'y') === v('chOff', 'y') && v('ext', 'cx') === v('chExt', 'cx') && v('ext', 'cy') === v('chExt', 'cy');
};
const plainUp = (n: Node, top?: Node) => { for (let g = n.up; g; g = g.up) { if (!plain(g)) return false; if (g === top) break; } return true; };

/* the shapes written for each shape of the file: the one with its id and the new ones right after it (its words
   over it, the pieces it became), or a group written for it */
type Run = { key?: string; els: string[] };
type Item = { run: Run } | { group: Node };
function items(list: Node[], ids: Map<string, Node>): Item[] {
  const out: Item[] = [];
  let cur: Run | null = null;
  for (const n of list) {
    const own = n.id !== undefined ? ids.get(n.id) : undefined;
    if (n.name === 'grpSp' && !(own && own.name !== 'grpSp')) { out.push({ group: n }); cur = null; continue; }
    if (own) { cur = { key: n.id, els: [n.xml] }; out.push({ run: cur }); continue; }
    if (cur) cur.els.push(n.xml); else { cur = { els: [n.xml] }; out.push({ run: cur }); }
  }
  return out;
}
function runsIn(list: Node[], ids: Map<string, Node>, runs = new Map<string, string[]>(), groups = new Map<string, string>()) {
  for (const it of items(list, ids)) {
    if ('run' in it) { if (it.run.key !== undefined) runs.set(it.run.key, it.run.els); continue; }
    if (it.group.id !== undefined) groups.set(it.group.id, it.group.xml);
    runsIn(it.group.kids ?? [], ids, runs, groups);
  }
  return { runs, groups };
}

const PARA = /<a:p\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/a:p>)/g;
const BODY = /(<((?:[\w-]+:)?)txBody\b[^>]*>)([\s\S]*?)(<\/\2txBody>)/g;
const T = /(<(?:[\w-]+:)?t>)([^<]*)(<\/(?:[\w-]+:)?t>)/g;
const decode = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[e.toLowerCase()] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : m));
const words = (x: string) => decode([...x.matchAll(T)].map(m => m[2]).join(''));

/** Written shapes as they compare: new shapes' ids, names (a box is named by its words) and the size its words are
 *  fitted to left out; `paras`: their paragraphs left out too, and a text box's height (it follows its words as they
 *  are typed). */
function norm(els: string[], ids: Map<string, Node>, paras = false): string {
  let s = (paras ? els.map(e => (/<a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"/.test(e) ? e.replace(/(<a:ext cx="\d+" cy=")\d+"/, '$1#"') : e)) : els).join('').replace(/(<(?:[\w-]+:)?cNvPr\b[^>]*?\s)id="(\d+)"/g, (w, a, n) => (ids.has(n) ? w : `${a}id="#"`)).replace(/(<(?:[\w-]+:)?cNvPr\b[^>]*?)\sname="[^"]*"/g, '$1').replace(/\sfontScale="\d+"/g, '');
  /* (a table's rows as written follow its words too, and its height its rows) */
  if (paras) s = s.replace(/<((?:[\w-]+:)?)graphicFrame\b[\s\S]*?<\/\1graphicFrame>/g, g => (/<a:tbl\b/.test(g) ? g.replace(/(<a:tr\b[^>]*?\sh=")\d+"/g, '$1#"').replace(EXT, '$1$2$3#"') : g)).replace(PARA, '');
  return s;
}

type Key = (x: string) => string;
const bodies = (x: string) => [...x.matchAll(BODY)].map(m => ({ at: m.index!, all: m[0], open: m[1], inner: m[3], close: m[4] }));
/** Paragraphs of the file's text body `o` with the words now: one not changed stays as written; one whose words alone
 *  changed keeps its runs' looks; any other is as PDFBrick wrote it. `b`: the body as written unchanged, `f` now. */
function paras(o: string, b: string, f: string, key: Key): string {
  const op = o.match(PARA) ?? [], bp = b.match(PARA) ?? [], fp = f.match(PARA) ?? [];
  const same = bp.length === op.length && bp.every((p, k) => words(p).trim() === words(op[k]).trim());
  const used = new Set<number>();
  const out = fp.map((p, k) => {
    if (!same) return p;
    const kp = key(p), at = bp[k] === kp && !used.has(k) ? k : bp.findIndex((q, i) => q === kp && !used.has(i));
    if (at >= 0) { used.add(at); return op[at]; }
    const runs = (op[k]?.match(/<(?:[\w-]+:)?r>[\s\S]*?<\/(?:[\w-]+:)?r>/g) ?? []).filter(r => /<(?:[\w-]+:)?t>/.test(r));
    const fresh = [...p.matchAll(T)].map(m => m[2]);
    if (k < bp.length && !used.has(k) && bp[k].replace(T, '$1$3') === kp.replace(T, '$1$3') && !/<(?:[\w-]+:)?(fld|br)\b/.test(op[k]) && runs.length === fresh.length && (op[k].match(T) ?? []).length === fresh.length) {
      used.add(k); let n = 0;
      return op[k].replace(T, (_w, a, _t, c) => `${a}${fresh[n++]}${c}`);
    }
    return p;
  });
  return out.join('') || '<a:p/>';
}

/** The file's shape `o` with the words of the shapes written for it now (`f`; `b` as written unchanged), or null
 *  when its text bodies and theirs do not match one for one. */
function withWords(o: string, b: string[], f: string[], key: Key): string | null {
  const ob = bodies(o); if (!ob.length) return null;
  let bb = b.flatMap(e => bodies(e)), fb = f.flatMap(e => bodies(e));
  if (bb.length !== fb.length) return null;
  if (bb.length !== ob.length) {
    /* (a shape whose words were drawn over it: the shape's own empty text is not the file's) */
    const keep = bb.map((x, k) => !!words(x.inner).trim() || !!words(fb[k].inner).trim());
    bb = bb.filter((_, k) => keep[k]); fb = fb.filter((_, k) => keep[k]);
    if (bb.length !== ob.length) return null;
  }
  let out = '', last = 0;
  ob.forEach((x, k) => {
    const head = (/^\s*<(?:[\w-]+:)?bodyPr\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?bodyPr>)/.exec(x.inner)?.[0] ?? '<a:bodyPr/>') + (/<(?:[\w-]+:)?lstStyle\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?lstStyle>)/.exec(x.inner)?.[0] ?? '');
    out += o.slice(last, x.at) + x.open + head + paras(x.inner, bb[k].inner, fb[k].inner, key) + x.close;
    last = x.at + x.all.length;
  });
  return out + o.slice(last);
}

/* A shape's place and size: its own xfrm (the first in it, before any inside its text or table), off and ext. */
const XF = /(<(?:[\w-]+:)?xfrm\b[^>]*>)([\s\S]*?)(<\/(?:[\w-]+:)?xfrm>)/;
const OFF = /(<(?:[\w-]+:)?off\b[^>]*?\sx=")(-?\d+)("[^>]*?\sy=")(-?\d+)"/;
const EXT = /(<(?:[\w-]+:)?ext\b[^>]*?\scx=")(\d+)("[^>]*?\scy=")(\d+)"/;
const placeOf = (el: string): number[] | null => {
  const xf = XF.exec(el), o = xf && OFF.exec(xf[2]), e = xf && EXT.exec(xf[2]);
  return o && e ? [Number(o[2]), Number(o[4]), Number(e[2]), Number(e[4])] : null;
};
/** A written shape with its place and size left out (to compare what else of it changed). */
const unplaced = (el: string) => el.replace(XF, (_w, a: string, inner: string, c: string) => a + inner.replace(OFF, '$1#$3#"').replace(EXT, '$1#$3#"') + c);
/** How far the shapes written for a shape now (`f`) were moved and resized from how they are written unchanged (`b`),
 *  as [x, y, width, height]; null when they were not, or not all by the same. */
function shift(b: string[], f: string[]): number[] | null {
  let d: number[] | null = null;
  for (const [k, el] of f.entries()) {
    const p = placeOf(b[k]), q = placeOf(el);
    if (!p || !q) { if (p || q) return null; continue; }
    const dk = q.map((v, i) => v - p[i]);
    if (d && dk.some((v, i) => v !== d![i])) return null;
    d = dk;
  }
  return d && d.some(v => v !== 0) ? d : null;
}
/** The file's shape `o` moved and resized by `d`: only the numbers of its off and ext change, so its turn and flips (on
 *  the xfrm) stay. A shape with no place of its own (a placeholder placed by its layout) gets one, where `f` (the
 *  shape written now) is. Null when it has neither. */
function placed(o: string, d: number[], f: string): string | null {
  const xf = XF.exec(o);
  if (xf && OFF.test(xf[2]) && EXT.test(xf[2])) {
    const inner = xf[2].replace(OFF, (_w, a, x, m, y) => `${a}${Number(x) + d[0]}${m}${Number(y) + d[1]}"`).replace(EXT, (_w, a, cx, m, cy) => `${a}${Math.max(0, Number(cx) + d[2])}${m}${Math.max(0, Number(cy) + d[3])}"`);
    return o.slice(0, xf.index) + xf[1] + inner + xf[3] + o.slice(xf.index + xf[0].length);
  }
  const at = placeOf(f);
  if (xf || !at) return null;
  const put = `<a:xfrm><a:off x="${at[0]}" y="${at[1]}"/><a:ext cx="${at[2]}" cy="${at[3]}"/></a:xfrm>`;
  if (/<(?:[\w-]+:)?spPr\s*\/>/.test(o)) return o.replace(/<((?:[\w-]+:)?)spPr\s*\/>/, (_w, p) => `<${p}spPr>${put}</${p}spPr>`);
  return /<(?:[\w-]+:)?spPr\b[^>]*>/.test(o) ? o.replace(/<(?:[\w-]+:)?spPr\b[^>]*>/, w => w + put) : null;
}

/** The slide `fresh` (written here) with its shapes that were not changed, or only in their words, put back from the
 *  file's slide `base`; `look`: the file's slide as written unchanged, its relationships as what they lead to (`key`
 *  does the same for `fresh`). The relationships of a shape put back are the file's own, marked OWN_REL. */
export function keepOwnShapes(base: string, fresh: string, look: string | undefined, key: Key = x => x): string {
  const t0 = TREE.exec(base), t1 = TREE.exec(fresh), t2 = look ? TREE.exec(look) : null;
  if (!t0 || !t1 || !t2) return fresh;
  const orig = nodes(t0[2].replace(REL, `$1${OWN_REL}$2"`)), ids = new Map<string, Node>();
  walk(orig, n => { if (n.id !== undefined && !ids.has(n.id)) ids.set(n.id, n); });
  const was = runsIn(nodes(t2[2]), ids);
  /* (a chart or SmartArt goes as written here, or as kept in package.ts: its numbers are in a part of its own) */
  const own = (n: Node) => /^(sp|cxnSp|pic)$/.test(n.name) || (n.name === 'graphicFrame' && (/<(?:[\w-]+:)?tbl\b/.test(n.xml) || !/\s[\w-]+:(?:id|embed|link|dm|lo|qs|cs|pict)="/.test(n.xml)));
  /* (`after`: shapes new here that came right after it, written as they are; none inside a group of the file) */
  /* (`moves`: the shape and what it was written in place on the slide itself, so a move here is a move in the file) */
  const leaf = (r: Run, after = false, moves = false): string | null => {
    const o = r.key !== undefined ? ids.get(r.key) : undefined, b = r.key !== undefined ? was.runs.get(r.key) : undefined;
    if (!o || !b || o.name === 'grpSp' || !own(o) || r.els.length < b.length || (!after && r.els.length > b.length)) return null;
    const els = r.els.slice(0, b.length), ks = els.map(key), rest = r.els.slice(b.length).join('');
    if (norm(ks, ids) === norm(b, ids)) return o.xml + rest;
    const s = norm(ks, ids, true) === norm(b, ids, true) ? withWords(o.xml, b, els, key) : null;
    if (s !== null) return s + rest;
    /* a shape moved or resized here, its words the same or changed: PowerPoint's shape (its turn, description, insets,
       anchor, fonts and spacing, none of which the writing here knows) with its new place and size, and new words.
       A shape only: a connector moved here is drawn again as PDFBrick draws it (its ends are what was moved) */
    const table = o.name === 'graphicFrame', d = moves && (table || /^(sp|pic)$/.test(o.name)) ? shift(b, els) : null;
    /* (a table made wider has other columns: written here; its height is its rows', not a size given here) */
    if (!d || (table && d[2])) return null;
    if (table) d[3] = 0;
    const ub = b.map(unplaced), ue = ks.map(unplaced);
    const kept = norm(ue, ids) === norm(ub, ids) ? o.xml : norm(ue, ids, true) === norm(ub, ids, true) ? withWords(o.xml, b, els, key) : null;
    const at = kept === null ? null : placed(kept, d, els[0]);
    return at === null ? null : at + rest;
  };
  /* a group of the file whose shapes are all here, in its order, and placed as before: its own groups inside it */
  const group = (g: Node): string | null => {
    const o = g.id !== undefined ? ids.get(g.id) : undefined, b = g.id !== undefined ? was.groups.get(g.id) : undefined;
    if (!o || o.name !== 'grpSp' || b === undefined || wrapper(g) !== wrapper({ xml: b, name: 'grpSp' })) return null;
    const runs: Run[] = []; let odd = false;
    const flat = (list: Node[]) => { for (const it of items(list, ids)) { if ('run' in it) runs.push(it.run); else if (it.group.id !== undefined && ids.get(it.group.id)?.name === 'grpSp') odd = true; else flat(it.group.kids ?? []); } };
    flat(g.kids ?? []);
    const leaves: Node[] = []; walk(o.kids ?? [], n => { if (n.name !== 'grpSp') leaves.push(n); });
    if (odd || runs.length !== leaves.length || runs.some((r, k) => r.key !== leaves[k].id)) return null;
    const put = new Map<Node, string>();
    for (const [k, r] of runs.entries()) { const s = leaf(r) ?? (plainUp(leaves[k], o) ? r.els.join('') : null); if (s === null) return null; put.set(leaves[k], s); }
    const build = (n: Node): string => {
      if (n.name !== 'grpSp') return put.get(n)!;
      const open = /^<[^>]*>/.exec(n.xml)![0], close = /<\/[^>]*>$/.exec(n.xml)![0], kids = childrenOf(inside(n.xml));
      let k = 0;
      return open + kids.map(el => (SHAPES.test(nameOf(el)) ? build(n.kids![k++]) : el)).join('') + close;
    };
    return build(o);
  };
  /* (`flat`: no group written here around these places its shapes other than where they say) */
  const out = (list: Node[], flat = true): string => items(list, ids).map(it => {
    if ('group' in it) {
      const g = it.group, mine = group(g); if (mine !== null) return mine;
      const open = /^<[^>]*>/.exec(g.xml)![0], close = /<\/[^>]*>$/.exec(g.xml)![0], kids = childrenOf(inside(g.xml));
      const head = kids.filter(el => !SHAPES.test(nameOf(el))).join('');
      return open + head + out(g.kids ?? [], flat && plain(g)) + close;
    }
    const o = it.run.key !== undefined ? ids.get(it.run.key) : undefined;
    const s = o && plainUp(o) ? leaf(it.run, true, flat) : null;
    return s ?? it.run.els.join('');
  }).join('');
  const lead = childrenOf(t1[2]).filter(el => !SHAPES.test(nameOf(el))).join('');
  const at = fresh.indexOf(t1[0]);
  /* a background not changed here stays as the file says it: its own (a theme colour), or the layout's or master's when
     the slide has none (it was read as a plain colour, and would no longer follow the design) */
  const BG = /<p:bg>[\s\S]*?<\/p:bg>/, now = BG.exec(fresh)?.[0], own0 = BG.exec(base)?.[0];
  const head = now && now === BG.exec(look!)?.[0] && (own0 || !/<(?:[\w-]+:)?bg>/.test(base)) ? fresh.slice(0, at).replace(now, () => own0 ?? '') : fresh.slice(0, at);
  return `${head}<${t1[1]}spTree>${lead}${out(nodes(t1[2]))}</${t1[1]}spTree>${fresh.slice(at + t1[0].length)}`;
}
