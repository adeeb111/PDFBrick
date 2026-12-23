// A PowerPoint 97-2003 presentation (.ppt) as a .pptx: each slide's texts with their look, its shapes, lines and pictures
// where they stood, its background, the speaker notes and what is hidden. Read from the file's own records as Microsoft
// describes them ([MS-PPT], [MS-ODRAW]). What is not carried over (movement, sound, charts and objects, drawings with an
// outline of their own) is said.
import { rootStreams } from '../tools/convert/office-doc';
import { emptyPage, uid, type DFrame, type DPage } from '../draw/model';
import { symChar } from './docx-io';
import { setNotesText } from './speaker-notes';
import { deckFile } from './write-file';
import { Locked, type Old } from './old-office';
import { blipUrl } from './metafile';

interface Rec { type: number; inst: number; at: number; end: number; box: boolean }
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000c-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rgb = (n: number) => `#${[n & 255, (n >> 8) & 255, (n >> 16) & 255].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
interface Chars { size?: number; color?: number; bold?: boolean; italic?: boolean; under?: boolean; font?: number }
interface Para { bullet?: boolean; align?: number; level: number }
interface Said { kind: number; text: string; paras: { n: number; p: Para }[]; runs: { n: number; c: Chars }[]; /** where a `*` stands for the slide's number, a date, the header or the footer */ marks: { at: number; is: 'number' | 'date' | 'day' | 'head' | 'foot' }[] }
const MARK: Record<number, Said['marks'][number]['is']> = { 0x0fd8: 'number', 0x0ff7: 'date', 0x1015: 'date', 0x0ff8: 'day', 0x0ff9: 'head', 0x0ffa: 'foot' };
interface Shape { type: number; flags: number; x: number; y: number; w: number; h: number; opt: Map<number, number>; said?: Said; place?: number; ole?: boolean; group?: boolean }

export async function readPpt(bytes: Uint8Array): Promise<Old> {
  const st = rootStreams(bytes, ['PowerPoint Document', 'Current User', 'Pictures']), s = st.get('PowerPoint Document'), cur = st.get('Current User'), pics = st.get('Pictures') ?? new Uint8Array(0);
  if (!s || !cur) throw new Error('it holds no presentation PDFBrick can read (PowerPoint 95 or older?)');
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength), cu = new DataView(cur.buffer, cur.byteOffset, cur.byteLength), left = new Set<string>();
  if (cu.getUint32(12, true) === 0xf3d1c4df) throw new Locked();
  const rec = (o: number): Rec => { const vi = v.getUint16(o, true), n = v.getUint32(o + 4, true); if (o + 8 + n > s.length) throw new RangeError(); return { type: v.getUint16(o + 2, true), inst: vi >> 4, at: o + 8, end: o + 8 + n, box: (vi & 15) === 15 }; };
  const kids = (r: Rec): Rec[] => { const out: Rec[] = []; for (let o = r.at; o + 8 <= r.end;) { let k: Rec; try { k = rec(o); } catch { break; } if (k.end > r.end) break; out.push(k); o = k.end; } return out; };
  const find = (r: Rec | undefined, type: number, inst?: number) => (r ? kids(r).find(k => k.type === type && (inst === undefined || k.inst === inst)) : undefined);
  /* where each piece of the file stands now: the last edit's list wins */
  const where = new Map<number, number>(); let doc = 0; const seen = new Set<number>();
  for (let e = cu.getUint32(16, true); e + 36 <= s.length && !seen.has(e);) {
    seen.add(e); const u = rec(e); if (u.type !== 0x0ff5) throw new RangeError(); doc ||= v.getUint32(u.at + 16, true);
    const d = rec(v.getUint32(u.at + 12, true)); for (let o = d.at; o + 4 <= d.end;) { const q = v.getUint32(o, true), n = q >>> 20; o += 4; for (let i = 0; i < n && o + 4 <= d.end; i++, o += 4) if (!where.has((q & 0xfffff) + i)) where.set((q & 0xfffff) + i, v.getUint32(o, true)); }
    const last = v.getUint32(u.at + 8, true); if (!last) break; e = last;
  }
  const piece = (id: number) => { const o = where.get(id); if (o === undefined) return undefined; try { return rec(o); } catch { return undefined; } }, D = piece(doc); if (!D || D.type !== 0x03e8) throw new RangeError();
  const da = find(D, 0x03e9), size = { w: da ? v.getInt32(da.at, true) / 8 : 720, h: da ? v.getInt32(da.at + 4, true) / 8 : 540 };
  const wide = (a: number, b: number) => new TextDecoder('utf-16le').decode(s.subarray(a, b)), fonts = kids(find(find(D, 0x03f2), 0x07d5) ?? { type: 0, inst: 0, at: 0, end: 0, box: true }).filter(f => f.type === 0x0fb7).map(f => wide(f.at, f.at + 64).split('\0')[0]);

  // ---- words and their look
  const pf = (o: number): { p: Omit<Para, 'level'>; o: number } => {
    const m = v.getUint32(o, true), p: Omit<Para, 'level'> = {}; o += 4; const u16 = () => { const x = v.getUint16(o, true); o += 2; return x; }, on = (b: number) => (m >>> b) & 1;
    if (m & 15) { const f = u16(); if (m & 1) p.bullet = !!(f & 1); } if (on(7)) u16(); if (on(4)) u16(); if (on(6)) u16(); if (on(5)) o += 4; if (on(11)) p.align = u16();
    for (const b of [12, 13, 14, 8, 10, 15]) if (on(b)) o += 2; if (on(20)) { const n = u16(); o += 4 * n; } if (on(16)) o += 2; if ((m >>> 17) & 7) o += 2; if (on(21)) o += 2; return { p, o };
  };
  const cf = (o: number): { c: Chars; o: number } => {
    const m = v.getUint32(o, true), c: Chars = {}; o += 4; const u16 = () => { const x = v.getUint16(o, true); o += 2; return x; }, on = (b: number) => (m >>> b) & 1;
    if (m & 0x3fff) { const f = u16(); if (m & 1) c.bold = !!(f & 1); if (m & 2) c.italic = !!(f & 2); if (m & 4) c.under = !!(f & 4); } if (on(16)) c.font = u16(); if (on(21)) o += 2; if (on(22)) o += 2; if (on(23)) o += 2; if (on(17)) c.size = u16(); if (on(18)) { c.color = v.getUint32(o, true); o += 4; } if (on(19)) o += 2; return { c, o };
  };
  const words = (l: Rec[]): Said | undefined => {
    const head = l.find(r => r.type === 0x0f9f), t = l.find(r => r.type === 0x0fa0 || r.type === 0x0fa8); if (!t) return undefined;
    const text = t.type === 0x0fa0 ? wide(t.at, t.end) : [...s.subarray(t.at, t.end)].map(b => String.fromCharCode(b)).join(''), out: Said = { kind: head ? v.getUint32(head.at, true) : 4, text, paras: [], runs: [], marks: l.filter(r => MARK[r.type] && r.end - r.at >= 4).map(r => ({ at: v.getUint32(r.at, true), is: MARK[r.type] })).filter(m => text[m.at] === '*').sort((p, q) => q.at - p.at) }, a = l.find(r => r.type === 0x0fa1);
    if (a) try { let o = a.at; for (let n = 0; n < text.length + 1 && o + 10 <= a.end;) { const k = v.getUint32(o, true), level = v.getUint16(o + 4, true), r = pf(o + 6); if (!k) break; o = r.o; n += k; out.paras.push({ n: k, p: { ...r.p, level } }); } for (let n = 0; n < text.length + 1 && o + 8 <= a.end;) { const k = v.getUint32(o, true), r = cf(o + 4); if (!k) break; o = r.o; n += k; out.runs.push({ n: k, c: r.c }); } } catch { /* (a look that is cut off: the words stay) */ }
    return out;
  };
  /* the outline: texts of a slide's title and body, kept apart from its shapes */
  const list = (inst: number) => { const out: { ref: number; id: number; texts: Said[] }[] = [], r = kids(D).find(k => k.type === 0x0ff0 && k.inst === inst); let now: Rec[] = []; const end = () => { const w = now.length ? words(now) ?? { kind: v.getUint32(now[0].at, true), text: '', paras: [], runs: [], marks: [] } : undefined; if (w && out.length) out[out.length - 1].texts.push(w); now = []; };
    for (const k of r ? kids(r) : []) { if (k.type === 0x03f3) { end(); out.push({ ref: v.getUint32(k.at, true), id: v.getUint32(k.at + 12, true), texts: [] }); } else if (k.type === 0x0f9f) { end(); now = [k]; } else if (now.length) now.push(k); } end(); return out; };

  // ---- pictures
  const store = find(find(find(D, 0x040b), 0xf000), 0xf001), blips = store ? kids(store).map(b => (b.type === 0xf007 && b.end - b.at >= 36 ? v.getUint32(b.at + 28, true) : -1)) : [], pv = new DataView(pics.buffer, pics.byteOffset, pics.byteLength);
  /* (a picture shown on many slides is made once) */
  const made = new Map<number, string | null>(), picture = (n: number) => { let p = made.get(n); if (p === undefined) made.set(n, (p = pictureAt(n))); return p; };
  const pictureAt = (n: number): string | null => { const o = blips[n - 1]; if (o === undefined || o < 0 || o + 8 > pics.length) return null; const vi = pv.getUint16(o, true), type = pv.getUint16(o + 2, true), end = o + 8 + pv.getUint32(o + 4, true), none = end > pics.length; return none ? null : blipUrl(type, vi >> 4, pics.subarray(o + 8, end)); };

  // ---- shapes
  type Map2 = (x: number, y: number) => [number, number]; const flat: Map2 = (x, y) => [x / 8, y / 8];
  const shapeOf = (r: Rec, to: Map2, texts: Said[]): Shape | null => {
    const l = kids(r), fsp = l.find(k => k.type === 0xf00a); if (!fsp) return null; const flags = v.getUint32(fsp.at + 4, true); if (flags & 8) return null;
    const opt = new Map<number, number>(); for (const o of l.filter(k => k.type === 0xf00b || k.type === 0xf122)) for (let i = 0; i < o.inst && o.at + i * 6 + 6 <= o.end; i++) opt.set(v.getUint16(o.at + i * 6, true) & 0x3fff, v.getUint32(o.at + i * 6 + 2, true));
    const ca = l.find(k => k.type === 0xf010), ch = l.find(k => k.type === 0xf00f); let q: [number, number, number, number] = [0, 0, 0, 0];
    if (ch) q = [0, 4, 8, 12].map(d => v.getInt32(ch.at + d, true)) as typeof q; else if (ca) { const f = ca.end - ca.at >= 16 ? [4, 0, 8, 12].map(d => v.getInt32(ca.at + d, true)) : [2, 0, 4, 6].map(d => v.getInt16(ca.at + d, true)); q = f as typeof q; }
    const [x1, y1] = (ch ? to : flat)(q[0], q[1]), [x2, y2] = (ch ? to : flat)(q[2], q[3]), tb = l.find(k => k.type === 0xf00d), cd = l.find(k => k.type === 0xf011), ph = find(cd, 0x0bc3); let said: Said | undefined;
    if (tb) { const c = kids(tb), i = c.find(k => k.type === 0x0f9e); said = i ? texts[v.getUint32(i.at, true)] : words(c); }
    const turn = ((opt.get(4) ?? 0) >> 16) % 360, side = (Math.abs(turn) > 45 && Math.abs(turn) < 135) || (Math.abs(turn) > 225 && Math.abs(turn) < 315); let [x, y, w, h] = [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)]; if (side) { [x, y, w, h] = [x + w / 2 - h / 2, y + h / 2 - w / 2, h, w]; } if (turn) left.add('turned shapes (they stand upright)');
    return { type: fsp.inst, flags, x, y, w, h, opt, said, ...(ph ? { place: s[ph.at + 4] } : {}), ole: !!(flags & 0x10) };
  };
  const all = (r: Rec, to: Map2, texts: Said[], out: Shape[], deep = 0) => {
    if (deep > 30) return; const l = kids(r), g = l[0]?.type === 0xf004 ? shapeOf(l[0], to, texts) : null, co = l[0] ? kids(l[0]).find(k => k.type === 0xf009) : undefined; let inner = to;
    if (g && co && !(g.flags & 4)) { const [a, b, c, d] = [0, 4, 8, 12].map(k => v.getInt32(co.at + k, true)), kx = c - a ? g.w / (c - a) : 0, ky = d - b ? g.h / (d - b) : 0; inner = (x, y) => [g.x + (x - a) * kx, g.y + (y - b) * ky]; }
    for (const k of l.slice(1)) if (k.type === 0xf003) all(k, inner, texts, out, deep + 1); else if (k.type === 0xf004) { const q = shapeOf(k, inner, texts); if (q) out.push(q); }
  };
  const drawing = (r: Rec | undefined, texts: Said[]) => { const dg = find(find(r, 0x040c), 0xf002), shapes: Shape[] = []; if (!dg) return { shapes, back: undefined as Map<number, number> | undefined }; const l = kids(dg), g = l.find(k => k.type === 0xf003); if (g) all(g, flat, texts, shapes); const b = l.find(k => k.type === 0xf004); return { shapes, back: b ? shapeOf(b, flat, texts)?.opt : undefined }; };
  const scheme = (r: Rec | undefined) => { const c = r && kids(r).find(k => k.type === 0x07f0 && k.inst === 1); return c ? Array.from({ length: 8 }, (_, i) => rgb(v.getUint32(c.at + i * 4, true))) : undefined; };

  const masters = list(1), notesOf = new Map(list(2).map(n => [n.id, n])), pages: DPage[] = [];
  const look = (id: number) => { const m = masters.find(q => q.id === id) ?? masters[0], r = m && piece(m.ref), def = new Map<number, Chars & Para>();
    /* (a text box looks as the presentation says, not as this master does: the last one read wins) */
    for (const a of [...(r ? kids(r) : []), ...kids(find(D, 0x03f2) ?? { type: 0, inst: 0, at: 0, end: 0, box: true })].filter(k => k.type === 0x0fa3)) try { let o = a.at + 2; if (a.inst >= 5) o += 2; const p = pf(o), c = cf(p.o); def.set(a.inst, { ...p.p, ...c.c, level: 0 }); } catch { /* (the usual look then) */ }
    return { r, def, d: drawing(r, m?.texts ?? []) }; };
  const looks = new Map<number, ReturnType<typeof look>>(), SIZE: Record<number, number> = { 0: 44, 1: 32, 2: 12, 4: 18, 5: 32, 6: 44, 7: 28, 8: 24 };

  /* the words at the foot of a slide: its own, or else those of the whole presentation */
  const footOf = (r: Rec | undefined, inst?: number) => { const h = r && kids(r).find(k => k.type === 0x0fd9 && (inst === undefined || k.inst === inst)), a = find(h, 0x0fda); if (!h || !a) return undefined; const f = v.getUint16(a.at + 2, true), say = (i: number) => { const c = find(h, 0x0fba, i); return c ? wide(c.at, c.end) : ''; }; return { date: !!(f & 1), today: !!(f & 2), number: !!(f & 8), foot: !!(f & 32), day: say(0), words: say(2) }; };
  const first = da && da.end - da.at >= 34 ? v.getUint16(da.at + 32, true) : 1, plainTitle = !!(da && s[da.at + 37]), read = new Set<number>();
  for (const sl of list(0)) {
    if (read.has(sl.ref)) continue; read.add(sl.ref);
    const r = piece(sl.ref); if (!r || r.type !== 0x03ee) { left.add('a slide that could not be read'); continue; }
    const atom = find(r, 0x03ef), mid = atom ? v.getUint32(atom.at + 12, true) : 0, flags = atom ? v.getUint16(atom.at + 20, true) : 7; if (!looks.has(mid)) looks.set(mid, look(mid)); const M = looks.get(mid)!;
    const col = (flags & 2 ? scheme(M.r) : scheme(r)) ?? scheme(M.r) ?? ['#FFFFFF', '#000000', '#808080', '#000000', '#BBE0E3', '#333399', '#009999', '#99CC00'], p = emptyPage(), { shapes, back } = drawing(r, sl.texts);
    const colour = (n: number | undefined, or?: string) => { if (n === undefined) return or; const k = n >>> 24; if (k & 0x08) return col[n & 7] ?? or; if (k & 0x10) return or; return rgb(n); }, word = (n: number | undefined, or: string) => (n === undefined ? or : n >>> 24 === 0xfe ? rgb(n) : col[n >>> 24] ?? or);
    const bg = flags & 4 ? M.d.back : back; { const pib = bg?.get(0x186), src = pib && (bg?.get(0x180) ?? 0) >= 2 && (bg?.get(0x180) ?? 0) <= 3 ? picture(pib) : null, c = colour(bg?.get(0x181), col[0])!; if (src) p.pics.push({ id: uid('DP:'), x: 0, y: 0, w: size.w, h: size.h, src }); else if (c.toUpperCase() !== '#FFFFFF') p.covers.push({ id: `CV:bg${pages.length}`, x: 0, y: 0, w: size.w, h: size.h, fill: c }); }
    const F = footOf(r) ?? footOf(D, 3), at = first + pages.length, today = () => { left.add('automatic dates and numbers (they stay as they are now)'); return new Date().toLocaleDateString(); };
    /** The words with their number, date and footer in place of each `*`. */
    const inPlace = (t: Said): Said => { if (!t.marks.length) return t; const n: Said = { ...t, paras: t.paras.map(x => ({ ...x })), runs: t.runs.map(x => ({ ...x })) }; for (const m of t.marks) { const w = m.is === 'number' ? String(at) : m.is === 'date' ? today() : m.is === 'day' ? (F?.today ? today() : F?.day ?? '') : m.is === 'foot' ? F?.words ?? '' : ''; n.text = n.text.slice(0, m.at) + w + n.text.slice(m.at + 1); for (const l of [n.paras, n.runs]) { let k = 0; for (const x of l) { k += x.n; if (m.at < k) { x.n += w.length - 1; break; } } } } return n; };
    const put = (q: Shape) => {
      const o = q.opt, fills = o.get(0x1bf), lines = o.get(0x1ff), plain = q.type === 202 || q.type === 75 || q.place !== undefined, filled = fills !== undefined && fills & 0x100000 ? !!(fills & 0x10) : !plain, lined = lines !== undefined && lines & 0x80000 ? !!(lines & 8) : !plain;
      const fill = filled ? colour(o.get(0x181), col[4]) : undefined, line = lined ? colour(o.get(0x1c0), col[1]) : undefined, lw = (o.get(0x1cb) ?? 9525) / 12700, pib = o.get(0x104), op = o.get(0x182) !== undefined && o.get(0x182)! < 0x10000 ? Math.round((o.get(0x182)! / 0x10000) * 100) / 100 : undefined;
      if (pib) { const src = picture(pib); if (src) p.pics.push({ id: uid('DP:'), x: q.x, y: q.y, w: Math.max(1, q.w), h: Math.max(1, q.h), src }); else left.add('pictures of a kind that is not read'); if (q.ole) left.add('charts and other objects (their picture stays when it has one)'); }
      else if (q.type === 20 || (q.type >= 32 && q.type <= 40)) { const fh = q.flags & 0x40, fv = q.flags & 0x80, a: [number, number, number] = [fh ? q.x + q.w : q.x, fv ? q.y + q.h : q.y, lw], b: [number, number, number] = [fh ? q.x : q.x + q.w, fv ? q.y : q.y + q.h, lw], arrow = (o.get(0x1d1) ?? 0) > 0, start = (o.get(0x1d0) ?? 0) > 0, dash = o.get(0x1ce) ?? 0; p.ink.push({ id: uid('K:'), col: line ?? colour(o.get(0x1c0), col[1])!, kind: arrow || start ? 'arrow' : 'pen', straight: true, ...(dash ? { dash: dash === 2 || dash === 5 ? 'dot' as const : 'dash' as const } : {}), pts: start && !arrow ? [b, a] : [a, b] }); }
      else if ((fill || line) && q.w > 0 && q.h > 0) {
        /* (an outline of its own is drawn as the box it stands in, only when nothing else says what is there) */
        const own = q.type === 0; if (own) left.add('drawings with an outline of their own'); const round = q.type === 3 || q.type === 120, dia = q.type === 4 || q.type === 110, usual = [1, 2, 3, 4, 7, 109, 110, 111, 116, 120, 176, 202].includes(q.type) || q.place !== undefined; if (!usual && !own) left.add('some shapes (drawn as plain boxes)');
        if (!own) { if (q.type === 1 || q.type === 109 || q.type === 202 || q.place !== undefined) { if (fill && !line) p.covers.push({ id: uid('CV:'), x: q.x, y: q.y, w: q.w, h: q.h, fill, ...(op !== undefined ? { op } : {}) }); else { const c = [[q.x, q.y], [q.x + q.w, q.y], [q.x + q.w, q.y + q.h], [q.x, q.y + q.h], [q.x, q.y]].map(z => [z[0], z[1], lw] as [number, number, number]); p.ink.push({ id: uid('K:'), col: line!, kind: 'pen', straight: true, ...(fill ? { fill } : {}), pts: c }); } } else p.boxes.push({ id: uid('DB:'), text: '', shape: round ? 'circle' : dia ? 'diamond' : q.type === 7 || q.type === 111 ? 'slant' : 'box', x: q.x + q.w / 2, y: q.y + q.h / 2, w: q.w, h: q.h, color: line ?? fill, fill: fill ?? 'none', ...(op !== undefined ? { op } : {}) }); }
      }
      if (q.said?.text.trim()) { const f = textBox(q, inPlace(q.said), M.def); if (f) p.frames.push(f); }
    };
    const textBox = (q: Shape, t: Said, def: Map<number, Chars & Para>): DFrame | null => {
      const base = def.get(t.kind) ?? def.get(t.kind === 6 ? 0 : t.kind === 5 || t.kind >= 7 ? 1 : 4), body = [1, 5, 7, 8].includes(t.kind), title = t.kind === 0 || t.kind === 6; let at = 0, high = 0; const w = Math.max(24, q.w - 14.4);
      const pAt = (i: number) => { let n = 0; for (const x of t.paras) { n += x.n; if (i < n) return x.p; } return t.paras[t.paras.length - 1]?.p ?? { level: 0 }; };
      const parts = t.text.replace(/\r$/, '').split('\r').map(line => {
        const p0 = pAt(at), align = p0.align ?? base?.align ?? (t.kind === 6 || t.kind === 5 ? 1 : 0), bullet = p0.bullet ?? (body && t.kind !== 5 ? base?.bullet ?? true : false), lvl = Math.min(4, p0.level); let html = '', big = 0;
        /* the runs of this line */
        for (let i = 0; i < line.length;) {
          let n = 0, c: Chars = {}, end = Infinity; for (const x of t.runs) { n += x.n; if (at + i < n) { c = x.c; end = n - at; break; } } const f = fonts[c.font ?? base?.font ?? -1], stop = Math.min(line.length, end), z = c.size ?? (base?.size ? Math.max(10, base.size - (body ? lvl * 4 : 0)) : SIZE[t.kind] ?? 18), css = [`font-size:${z}px`, `color:${word(c.color ?? base?.color, title ? col[3] : col[1])}`]; big = Math.max(big, z);
          if (f && !/^symbol$/i.test(f) && /^[\w .-]+$/.test(f)) css.push(`font-family:'${f}'`); if (c.bold ?? base?.bold) css.push('font-weight:700'); if (c.italic ?? base?.italic) css.push('font-style:italic'); if (c.under) css.push('text-decoration:underline');
          html += `<span style="${css.join(';')}">${esc(f && /^symbol$/i.test(f) ? [...line.slice(i, stop)].map(x => (x > ' ' ? symChar(f, x.charCodeAt(0).toString(16)) : x)).join('') : line.slice(i, stop)).replace(/\u000b/g, '<br>')}</span>`; i = stop;
        }
        at += line.length + 1; if (!big) big = pAtSize(t, at - 1) ?? base?.size ?? 18; high += Math.max(1, Math.ceil((line.length * big * 0.5) / w)) * big * 1.2; return { html: html || '<br>', align, bullet: bullet && !!line.trim(), lvl, big };
      });
      let html = '', open = -1; for (const x of parts) { const to = x.bullet ? x.lvl : -1; while (open > to) { html += '</ul>'; open--; } while (open < to) { html += '<ul style="margin:0;padding-left:22px">'; open++; } const css = `margin:0;line-height:1.1;font-size:${x.big}px${x.align ? `;text-align:${['left', 'center', 'right', 'justify'][x.align] ?? 'left'}` : ''}`; html += x.bullet ? `<li style="${css}">${x.html}</li>` : `<p style="${css}">${x.html}</p>`; } while (open-- >= 0) html += '</ul>';
      /* (words in the middle or at the foot of their shape are put there) */
      const anchor = q.opt.get(0x87) ?? (q.type !== 202 && q.place === undefined ? 1 : t.kind === 0 || t.kind === 6 ? 1 : 0), free = Math.max(0, q.h - 7.2 - high), y = q.y + 3.6 + (anchor === 1 || anchor === 4 ? free / 2 : anchor === 2 || anchor === 5 ? free : 0);
      return { id: uid('TF:'), x: q.x + 7.2, y, w, h: Math.max(20, Math.min(q.h || high, high + 6)), html, ...(title ? { ph: t.kind === 6 ? 'ctrTitle' : 'title' } : {}) };
    };
    /* the master's own drawings stand behind (its placeholders only show where things go) */
    const own = new Set(shapes.map(q => q.place)), bare = plainTitle && !!atom && v.getUint32(atom.at, true) === 0;
    if (flags & 1) for (const q of M.d.shapes) if (q.place === undefined || (F && !bare && !own.has(q.place) && ((q.place === 7 && F.date) || (q.place === 8 && F.number) || (q.place === 9 && F.foot && F.words)))) put(q);
    for (const q of shapes) { if (q.place !== undefined && [7, 8, 9, 10].includes(q.place) && !q.said?.text.trim()) continue; put(q); }
    const nid = atom ? v.getUint32(atom.at + 16, true) : 0, note = nid ? notesOf.get(nid) : undefined, nr = note && piece(note.ref); if (nr) { const w = drawing(nr, note!.texts).shapes.map(q => q.said).filter(q => q && q.kind === 2).map(q => q!.text.replace(/[\r\u000b]/g, '\n').trim()).join('\n').trim(); if (w) setNotesText(p, w); }
    const info = find(r, 0x03f9); if (info && v.getUint16(info.at + 10, true) & 4) p.hidden = true; if (info && s[info.at + 9]) left.add('transitions'); if (kids(r).some(k => k.type === 0x1388 && JSON.stringify(kids(k).flatMap(z => kids(z)).flatMap(z => kids(z)).map(z => z.type)).includes('61764'))) left.add('animations');
    pages.push(p);
  }
  if (!pages.length) throw new Error('it holds no slide');
  if (find(D, 0x0409)) for (const k of kids(find(D, 0x0409)!)) if (k.type === 0x1006 || k.type === 0x1005 || k.type === 0x100e || k.type === 0x100d || k.type === 0x100f) left.add('sound and video');
  /* (Windows drawings become plain pictures; without a page to draw on, as in tests, they stay as they are) */
  if (typeof document !== 'undefined' && document.createElement('canvas').getContext?.('2d')) { const { picturesToPng } = await import('./pptx-io'), n = await picturesToPng(pages, new Map(), new Map(), true); if (n) left.add('pictures of a kind that is not read'); }
  return { bytes: (await deckFile('deck', size, pages, pages, pages.map(() => null))).bytes, left: [...left] };
}
/** The size of an empty line. */
function pAtSize(t: Said, i: number): number | undefined { let n = 0; for (const x of t.runs) { n += x.n; if (i < n) return x.c.size; } return undefined; }
