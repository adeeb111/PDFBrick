// A PowerPoint 97-2003 file as its records ([MS-PPT]): where each slide stands, and the words in it with their look.
// old-ppt.ts makes a .pptx of them; pptWords gives only the words, slide by slide, and needs no window.
import { rootStreams } from '../tools/convert/office-doc';
import { Locked } from './old-locked';

export interface Rec { type: number; inst: number; at: number; end: number; box: boolean }
export interface Chars { size?: number; color?: number; bold?: boolean; italic?: boolean; under?: boolean; font?: number }
export interface Para { bullet?: boolean; align?: number; level: number }
export interface Said { kind: number; text: string; paras: { n: number; p: Para }[]; runs: { n: number; c: Chars }[]; /** where a `*` stands for the slide's number, a date, the header or the footer */ marks: { at: number; is: 'number' | 'date' | 'day' | 'head' | 'foot' }[] }
const MARK: Record<number, Said['marks'][number]['is']> = { 0x0fd8: 'number', 0x0ff7: 'date', 0x1015: 'date', 0x0ff8: 'day', 0x0ff9: 'head', 0x0ffa: 'foot' };

export function openPpt(bytes: Uint8Array) {
  const st = rootStreams(bytes, ['PowerPoint Document', 'Current User', 'Pictures']), s = st.get('PowerPoint Document'), cur = st.get('Current User'), pics = st.get('Pictures') ?? new Uint8Array(0);
  if (!s || !cur) throw new Error('it holds no presentation PDFBrick can read (PowerPoint 95 or older?)');
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength), cu = new DataView(cur.buffer, cur.byteOffset, cur.byteLength);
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
  /* the words at the foot of a slide (or, from the presentation itself, of every slide that has none of its own) */
  const footOf = (r: Rec | undefined, inst?: number) => { const h = r && kids(r).find(k => k.type === 0x0fd9 && (inst === undefined || k.inst === inst)), a = find(h, 0x0fda); if (!h || !a) return undefined; const f = v.getUint16(a.at + 2, true), say = (i: number) => { const c = find(h, 0x0fba, i); return c ? wide(c.at, c.end) : ''; }; return { date: !!(f & 1), today: !!(f & 2), number: !!(f & 8), foot: !!(f & 32), day: say(0), words: say(2) }; };
  return { s, v, pics, piece, kids, find, D, da, size, fonts, wide, pf, cf, words, list, footOf };
}

/** Each slide's words in order: its outline's, then those of its boxes, its footer, its speaker notes. `master`: what the
 *  slide masters write on every slide (not the "Click to edit" of an empty place). */
export function pptWords(bytes: Uint8Array): { slides: string[]; master: string } {
  const { D, v, piece, kids, find, words, list, footOf } = openPpt(bytes), notes = new Map(list(2).map(n => [n.id, n])), seen = new Set<number>(), slides: string[] = [];
  const boxes = (r: Rec, texts: Said[], to: string[], own: boolean, deep = 0) => {
    if (deep > 40) return; const l = kids(r);
    /* (a place for a title or text, on a master) */
    if (own && r.type === 0xf004 && find(l.find(k => k.type === 0xf011), 0x0bc3)) return;
    /* (a text box: its own words, or the number of one of the outline's) */
    if (r.type === 0xf00d) { const n = l.find(k => k.type === 0x0f9e), w = n ? texts[v.getUint32(n.at, true)] : words(l); if (w) to.push(w.text); return; }
    for (const k of l) if (k.box) boxes(k, texts, to, own, deep + 1);
  };
  const said = (at: number, texts: Said[], own = false) => { const r = piece(at), to: string[] = []; if (r) boxes(r, texts, to, own); return [...new Set([...(own ? [] : texts.map(t => t.text)), ...to])].map(t => t.replace(/[\r\u000b]/g, '\n').trim()).filter(t => t && t !== '*'); };
  for (const sl of list(0)) {
    if (seen.has(sl.ref)) continue; seen.add(sl.ref);
    const r = piece(sl.ref), atom = r && kids(r).find(k => k.type === 0x03ef), note = atom ? notes.get(v.getUint32(atom.at + 16, true)) : undefined, F = footOf(r) ?? footOf(D, 3), foot = F ? [F.foot ? F.words : '', F.date && !F.today ? F.day : ''].map(x => x.trim()) : [], own = said(sl.ref, sl.texts);
    slides.push([...own, ...foot.filter(f => f && !own.includes(f)), ...(note ? said(note.ref, note.texts) : [])].join('\n'));
  }
  return { slides, master: [...new Set(list(1).flatMap(m => said(m.ref, m.texts, true)))].join(' ') };
}
