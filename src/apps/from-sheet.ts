/* An app from cells of a sheet: each number typed in becomes an input, each formula a result, named after the words
   beside them ("Price" left of B4 makes B4 price). Cell references in the formulas become those names; a range
   (B2:B6) becomes the list of its cells' names, so SUM(B2:B6) still adds them up. A formula the app's calculator does
   not know is kept and said, so it can be changed in App Builder. */
import type { App, Block } from './runtime.js';
import { FUNCTIONS, parse, readNumber } from './runtime.js';

export interface SheetCells { raw: (r: number, c: number) => string; range: { r1: number; c1: number; r2: number; c2: number }; title: string }
const col = (c: number) => { let s = ''; c++; while (c) { s = String.fromCharCode(65 + ((c - 1) % 26)) + s; c = Math.floor((c - 1) / 26); } return s; };
const colNum = (s: string) => [...s.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
/* a number as the app reads one typed: 1,234.5, 1,5 (a decimal comma), (5) and 5- for minus five, 12% */
const isNum = (s: string) => /^[-+(]?\s?[$€£]?\s?[\d.,]/.test(s.trim()) && /\d/.test(s) && Number.isFinite(readNumber(s.trim(), false));
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);

/** The app, and the formulas it could not take over as they are (with the function names it does not know). */
export function appFromCells(s: SheetCells, newId: () => string): { app: App; unknown: string[] } {
  const { r1, c1, r2, c2 } = s.range, names = new Map<string, string>(), used = new Set<string>(), labelOf = new Map<string, string>(), labelCells = new Set<string>();
  const key = (r: number, c: number) => `${r},${c}`;
  const unique = (base: string) => { let b = base && /^[a-z_]/.test(base) ? base : `v_${base || 'x'}`, n = 2; const root = b; while (used.has(b) || FUNCTIONS.includes(b.toUpperCase()) || b === 'true' || b === 'false') b = `${root}_${n++}`; used.add(b); return b; };
  /* the words for a cell: the text to its left in the same row, else the text above it */
  const words = (r: number, c: number) => {
    for (let x = c - 1; x >= Math.max(0, c1 - 1); x--) { const v = s.raw(r, x).trim(); if (v && !isNum(v) && !v.startsWith('=')) { labelCells.add(key(r, x)); return v; } if (v) break; }
    for (let y = r - 1; y >= Math.max(0, r1 - 1); y--) { const v = s.raw(y, c).trim(); if (v && !isNum(v) && !v.startsWith('=')) { labelCells.add(key(y, c)); return v; } if (v) break; }
    return '';
  };
  const cells: { r: number; c: number; raw: string }[] = [];
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) { const v = s.raw(r, c).trim(); if (v) cells.push({ r, c, raw: v }); }
  for (const x of cells) if (x.raw.startsWith('=') || isNum(x.raw)) { const w = words(x.r, x.c); labelOf.set(key(x.r, x.c), w || `${col(x.c)}${x.r + 1}`); names.set(key(x.r, x.c), unique(slug(w) || `${col(x.c).toLowerCase()}${x.r + 1}`)); }
  /* a formula reading a cell outside the cells chosen: that cell comes in as an input too */
  const outside = new Map<string, { r: number; c: number }>();
  const quoted = (v: string) => `"${v.replace(/"/g, '""')}"`, formulas = new Map<string, string>(), unknown: string[] = [];
  const said = (x: string) => { if (!unknown.includes(x)) unknown.push(x); };
  /* (a formula outside them comes in as a formula, with what it reads in turn; words as words) */
  const nameAt = (r: number, c: number): string => {
    const k = key(r, c), v = s.raw(r, c).trim();
    if (names.has(k)) return names.get(k)!;
    if ((r >= r1 && r <= r2 && c >= c1 && c <= c2) || (v && !isNum(v) && !v.startsWith('='))) return quoted(v);
    names.set(k, unique(`${col(c).toLowerCase()}${r + 1}`)); labelOf.set(k, `${col(c)}${r + 1}`); outside.set(k, { r, c });
    if (v.startsWith('=')) formulas.set(k, translate(v));
    return names.get(k)!;
  };
  const translate = (f: string): string => {
    /* what is on another sheet is not here: it is said, and the formula shows a mistake instead of another cell's number */
    const body = f.replace(/^=/, '').replace(/("[^"]*")|(?:'(?:[^']|'')*'|[\p{L}\p{N}_.]+)!\$?[A-Z]{1,3}\$?\d*(?::\$?[A-Z]{1,3}\$?\d*)?/gu, (m, str) => { if (str) return str; said(m); return 'not_in_this_app'; });
    /* (a range becomes a list of its cells, so what goes through ranges side by side is written out cell by cell; cells
       that are empty or words count as 0 there, as in a sheet) */
    const paired = body.replace(/("[^"]*")|\bSUMPRODUCT\(\s*([^()"]*?)\s*\)/gi, (m, str, args) => {
      if (str) return str;
      const boxes = String(args).split(',').map(x => /^\s*\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?\s*$/i.exec(x)).map(x => x && { r: Math.min(Number(x[2]), Number(x[4] ?? x[2])) - 1, c: Math.min(colNum(x[1]), colNum(x[3] ?? x[1])), h: Math.abs(Number(x[2]) - Number(x[4] ?? x[2])) + 1, w: Math.abs(colNum(x[1]) - colNum(x[3] ?? x[1])) + 1 });
      const b0 = boxes[0];
      if (!b0 || !boxes.every(b => b && b.h === b0.h && b.w === b0.w) || b0.h * b0.w * boxes.length > 5000) return m;
      const terms: string[] = [];
      for (let i = 0; i < b0.h; i++) for (let j = 0; j < b0.w; j++) {
        const raws = boxes.map(b => s.raw(b!.r + i, b!.c + j).trim());
        if (raws.every(v => v.startsWith('=') || isNum(v))) terms.push(boxes.map(b => nameAt(b!.r + i, b!.c + j)).join('*'));
      }
      return terms.length ? `SUM(${terms.join(', ')})` : '0';
    });
    /* (a sum worked cell by cell over whole ranges in another way, (A1:A3>1)*B1:B3, is not one the app has: said, never a wrong number) */
    const bare = paired.replace(/"[^"]*"/g, '""'), R = String.raw`\$?[A-Z]{1,3}\$?\d{1,7}:\$?[A-Z]{1,3}\$?\d{1,7}`;
    if (new RegExp(`SUMPRODUCT\\(.*${R}|[-+*/^&=<>]\\s*${R}|${R}\\s*[-+*/^&=<>%]`, 'i').test(bare)) { said(f); return '=not_in_this_app'; }
    const out = paired.replace(/("[^"]*")|\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?(?![\w(])/g, (_m, str, a, b, c, d) => {
      if (str) return str;
      const ra = Number(b) - 1, ca = colNum(a);
      if (!c) return nameAt(ra, ca);
      const rb = Number(d) - 1, cb = colNum(c), list: string[] = [];
      if ((Math.abs(ra - rb) + 1) * (Math.abs(ca - cb) + 1) > 5000) { said(_m); return 'not_in_this_app'; }
      for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r++) for (let x = Math.min(ca, cb); x <= Math.max(ca, cb); x++) if (s.raw(r, x).trim()) list.push(nameAt(r, x));
      return list.length ? list.join(', ') : '0';
    });
    const fns = (out.replace(/"[^"]*"/g, '""').match(/[A-Za-z_][\w.]*(?=\s*\()/g) ?? []).map(x => x.toUpperCase()).filter(x => !FUNCTIONS.includes(x));
    fns.forEach(said);
    if (!fns.length) try { parse(out); } catch { said(f); }
    return `=${out}`;
  };
  for (const x of cells) if (x.raw.startsWith('=')) formulas.set(key(x.r, x.c), translate(x.raw));
  /* a formula no other formula reads is a result; the last of them is the big one */
  const readByOthers = new Set<string>();
  for (const [k, f] of formulas) for (const [k2, n] of names) if (k2 !== k && new RegExp(`(^|[^\\w.])${n}([^\\w]|$)`).test(f.slice(1))) readByOthers.add(k2);
  const blocks: Block[] = [];
  const typed = (raw: string) => { const n = readNumber(raw, false); return !Number.isFinite(n) ? raw.replace(/[$€£,\s]/g, '') : raw.trim().endsWith('%') ? n : String(n); };
  for (const [k, { r, c }] of outside) { const b = { id: newId(), name: names.get(k), label: labelOf.get(k) }; blocks.push(formulas.has(k) ? { ...b, kind: 'formula', formula: formulas.get(k) } : { ...b, kind: 'number', value: typed(s.raw(r, c).trim()) }); }
  const results: Block[] = [];
  for (const x of cells) {
    const k = key(x.r, x.c);
    if (labelCells.has(k)) continue;
    if (formulas.has(k)) { const b: Block = { id: newId(), kind: readByOthers.has(k) ? 'formula' : 'result', name: names.get(k), label: labelOf.get(k), formula: formulas.get(k), show: true }; blocks.push(b); if (b.kind === 'result') results.push(b); continue; }
    if (isNum(x.raw)) { blocks.push({ id: newId(), kind: 'number', name: names.get(k), label: labelOf.get(k), value: typed(x.raw), ...(/[$€£]/.test(x.raw) ? { fmt: 'money' } : {}) }); continue; }
    blocks.push({ id: newId(), kind: x.r === r1 && x.c === c1 ? 'heading' : 'text', text: x.raw });
  }
  if (results.length) results[results.length - 1].big = true;
  blocks.push({ id: newId(), kind: 'buttons', actions: ['copy', 'print', 'reset'] });
  return { app: { id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: s.title, title: s.title, currency: '$', blocks }, unknown };
}
