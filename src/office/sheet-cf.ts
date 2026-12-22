// Excel's conditional formatting in Sheets (1.1 Part 4d): the rules people use (a value above, below or between,
// text it contains, duplicates, the top or bottom ones, above average, a formula), colour scales and data bars. Read
// from the file, drawn on the grid, made from the Data menu, and written back.
import type { El } from '../formats/xmlite';
import { kids, all } from '../formats/xmlite';
import { colIndex, colName, Err, type Val } from './formula';
import { x } from '../rebuild/ooxml';

export type CfOp = 'greaterThan' | 'lessThan' | 'between' | 'notBetween' | 'equal' | 'notEqual' | 'greaterThanOrEqual' | 'lessThanOrEqual';
export type CfType = 'cellIs' | 'containsText' | 'notContainsText' | 'beginsWith' | 'endsWith' | 'duplicateValues' | 'uniqueValues' | 'top10' | 'aboveAverage' | 'expression' | 'colorScale' | 'dataBar' | 'containsBlanks' | 'notContainsBlanks';
/** What a rule does to a cell it holds for (Excel's "differential" format). */
export interface CfLook { fill?: string; color?: string; b?: boolean; i?: boolean }
export interface CfRule {
  /** the cells it is on: one or more ranges, space apart (A1:A10 C1:C10) */
  ref: string;
  type: CfType;
  op?: CfOp;
  /** the values or formula it compares with (formulas without =), as Excel writes them */
  f?: string[];
  text?: string;
  /** top10: how many (or what percent), from the bottom; aboveAverage: below it, or equal counts */
  rank?: number; percent?: boolean; bottom?: boolean; below?: boolean; equal?: boolean;
  look?: CfLook;
  /** a colour scale's points (2 or 3), lowest first */
  scale?: { t: 'min' | 'max' | 'num' | 'percent' | 'percentile'; v?: string; color: string }[];
  /** a data bar's colour, and where it is empty and full when that is not the lowest and highest value */
  bar?: string;
  barEnds?: { t: 'min' | 'max' | 'num' | 'percent' | 'percentile'; v?: string }[];
  stop?: boolean;
}

const KNOWN = new Set<CfType>(['cellIs', 'containsText', 'notContainsText', 'beginsWith', 'endsWith', 'duplicateValues', 'uniqueValues', 'top10', 'aboveAverage', 'expression', 'colorScale', 'dataBar', 'containsBlanks', 'notContainsBlanks']);
const OPS = new Set<CfOp>(['greaterThan', 'lessThan', 'between', 'notBetween', 'equal', 'notEqual', 'greaterThanOrEqual', 'lessThanOrEqual']);
const POINTS = ['min', 'max', 'num', 'percent', 'percentile'];
const SQREF = /^[A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?( [A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?)*$/;

/** The looks of the workbook's differential formats (styles.xml <dxfs>), by their place. */
export function readDxfs(styles: El, colorOf: (c: El | undefined) => string | undefined): CfLook[] {
  const box = all(styles, 'dxfs')[0];
  return kids(box, 'dxf').map(d => {
    const font = kids(d, 'font')[0], fill = kids(d, 'fill')[0], pf = kids(fill, 'patternFill')[0];
    const look: CfLook = {};
    const bg = colorOf(kids(pf, 'bgColor')[0]) ?? colorOf(kids(pf, 'fgColor')[0]);
    if (bg) look.fill = `#${bg}`;
    const fc = colorOf(kids(font, 'color')[0]); if (fc) look.color = `#${fc}`;
    const on = (n: string) => { const e = kids(font, n)[0]; return !!e && e.attrs.val !== '0' && e.attrs.val !== 'false'; };
    if (on('b')) look.b = true; if (on('i')) look.i = true;
    return look;
  });
}

/** A sheet's rules as Excel listed them (highest priority first); kinds not drawn here are left out (they stay in the
 *  file when it is saved back, as long as the sheet's rules are not changed here). */
export function readRules(sheet: El, dxfs: CfLook[], colorOf: (c: El | undefined) => string | undefined): { rules: CfRule[]; other: number } {
  const out: { p: number; r: CfRule }[] = []; let other = 0;
  for (const cf of kids(sheet, 'conditionalFormatting')) {
    const ref = (cf.attrs.sqref ?? '').trim().replace(/\$/g, '');
    if (!SQREF.test(ref)) continue;
    for (const r of kids(cf, 'cfRule')) {
      const type = r.attrs.type as CfType;
      /* (an average with so many standard deviations, and a point given by a formula, are not worked out here: left to the
         file and counted, never drawn as another rule) */
      if (!KNOWN.has(type) || Number(r.attrs.stdDev) > 0 || [...kids(kids(r, 'colorScale')[0], 'cfvo'), ...kids(kids(r, 'dataBar')[0], 'cfvo')].some(p => p.attrs.type === 'formula' || (p.attrs.type === 'num' && !Number.isFinite(Number(p.attrs.val))))) { other++; continue; }
      const rule: CfRule = { ref, type };
      const op = r.attrs.operator as CfOp; if (op && OPS.has(op)) rule.op = op;
      const f = kids(r, 'formula').map(e => e.text.trim()).filter(Boolean).slice(0, 2); if (f.length) rule.f = f;
      if (r.attrs.text !== undefined) rule.text = r.attrs.text.slice(0, 255);
      if (r.attrs.rank !== undefined) rule.rank = Math.max(1, Math.min(1000, Number(r.attrs.rank) || 10));
      if (/^(1|true)$/.test(r.attrs.percent ?? '')) rule.percent = true;
      if (/^(1|true)$/.test(r.attrs.bottom ?? '')) rule.bottom = true;
      if (/^(0|false)$/.test(r.attrs.aboveAverage ?? '')) rule.below = true;
      if (/^(1|true)$/.test(r.attrs.equalAverage ?? '')) rule.equal = true;
      if (/^(1|true)$/.test(r.attrs.stopIfTrue ?? '')) rule.stop = true;
      if (r.attrs.dxfId !== undefined && dxfs[Number(r.attrs.dxfId)]) rule.look = dxfs[Number(r.attrs.dxfId)];
      const cs = kids(r, 'colorScale')[0];
      if (cs) {
        const pts = kids(cs, 'cfvo'), cols = kids(cs, 'color');
        rule.scale = pts.slice(0, 3).map((p, i) => ({ t: (['min', 'max', 'num', 'percent', 'percentile'].includes(p.attrs.type ?? '') ? p.attrs.type : 'min') as 'min', ...(p.attrs.val !== undefined ? { v: p.attrs.val } : {}), color: `#${colorOf(cols[i]) ?? 'FFFFFF'}` }));
        if (rule.scale.length < 2) { other++; continue; }
      }
      const db = kids(r, 'dataBar')[0];
      if (db) rule.bar = `#${colorOf(kids(db, 'color')[0]) ?? '638EC6'}`;
      const ends = kids(db, 'cfvo').slice(0, 2).map(p => ({ t: (POINTS.includes(p.attrs.type ?? '') ? p.attrs.type : 'min') as 'min', ...(p.attrs.val !== undefined ? { v: p.attrs.val } : {}) }));
      if (ends.length === 2 && !(ends[0].t === 'min' && (ends[1].t as string) === 'max')) rule.barEnds = ends;
      if ((type === 'colorScale' && !cs) || (type === 'dataBar' && !db)) { other++; continue; }
      out.push({ p: Number(r.attrs.priority) || 0, r: rule });
    }
  }
  return { rules: out.sort((a, b) => a.p - b.p).map(o => o.r), other };
}

/** The rules as Excel writes them, with the looks they use added to `dxfs` (each look once). */
export function rulesXml(rules: CfRule[], dxfs: CfLook[], fileFormula: (f: string) => string = f => f): string {
  const lookId = (l: CfLook) => { const k = JSON.stringify(l); let i = dxfs.findIndex(d => JSON.stringify(d) === k); if (i < 0) { dxfs.push(l); i = dxfs.length - 1; } return i; };
  const rgb = (c: string) => `FF${c.replace('#', '').toUpperCase()}`;
  return rules.map((r, i) => {
    const attrs = [`type="${r.type}"`, ...(r.look && !r.scale && !r.bar ? [`dxfId="${lookId(r.look)}"`] : []), `priority="${i + 1}"`, ...(r.stop ? ['stopIfTrue="1"'] : []),
      ...(r.op ? [`operator="${r.op}"`] : r.type === 'containsText' ? ['operator="containsText"'] : r.type === 'notContainsText' ? ['operator="notContains"'] : r.type === 'beginsWith' ? ['operator="beginsWith"'] : r.type === 'endsWith' ? ['operator="endsWith"'] : []),
      ...(r.text !== undefined ? [`text="${x(r.text)}"`] : []), ...(r.type === 'top10' ? [`rank="${r.rank ?? 10}"`, ...(r.percent ? ['percent="1"'] : []), ...(r.bottom ? ['bottom="1"'] : [])] : []),
      ...(r.type === 'aboveAverage' ? [...(r.below ? ['aboveAverage="0"'] : []), ...(r.equal ? ['equalAverage="1"'] : [])] : [])].join(' ');
    const first = r.ref.split(' ')[0].split(':')[0];
    // text rules need their formula in Excel's own form, from the first cell
    const f = r.f ?? (r.text !== undefined ? [r.type === 'containsText' ? `NOT(ISERROR(SEARCH("${r.text.replace(/"/g, '""')}",${first})))` : r.type === 'notContainsText' ? `ISERROR(SEARCH("${r.text.replace(/"/g, '""')}",${first}))` : r.type === 'beginsWith' ? `LEFT(${first},LEN("${r.text.replace(/"/g, '""')}"))="${r.text.replace(/"/g, '""')}"` : `RIGHT(${first},LEN("${r.text.replace(/"/g, '""')}"))="${r.text.replace(/"/g, '""')}"`]
      : r.type === 'containsBlanks' ? [`LEN(TRIM(${first}))=0`] : r.type === 'notContainsBlanks' ? [`LEN(TRIM(${first}))>0`] : []);
    const inner = r.scale ? `<colorScale>${r.scale.map(p => `<cfvo type="${p.t}"${p.v !== undefined ? ` val="${x(p.v)}"` : ''}/>`).join('')}${r.scale.map(p => `<color rgb="${rgb(p.color)}"/>`).join('')}</colorScale>`
      : r.bar ? `<dataBar>${(r.barEnds ?? [{ t: 'min' }, { t: 'max' }] as NonNullable<CfRule['barEnds']>).map(p => `<cfvo type="${p.t}"${p.v !== undefined ? ` val="${x(p.v)}"` : ''}/>`).join('')}<color rgb="${rgb(r.bar)}"/></dataBar>`
      : f.map(v => `<formula>${x(fileFormula(v))}</formula>`).join('');
    return `<conditionalFormatting sqref="${r.ref}"><cfRule ${attrs}>${inner}</cfRule></conditionalFormatting>`;
  }).join('');
}

/** A differential format as styles.xml writes it. */
export const dxfXml = (l: CfLook) => `<dxf>${l.b || l.i || l.color ? `<font>${l.b ? '<b/>' : ''}${l.i ? '<i/>' : ''}${l.color ? `<color rgb="FF${l.color.slice(1).toUpperCase()}"/>` : ''}</font>` : ''}${l.fill ? `<fill><patternFill><bgColor rgb="FF${l.fill.slice(1).toUpperCase()}"/></patternFill></fill>` : ''}</dxf>`;

// ---------------------------------------------------------------- drawing
type Box = { r1: number; c1: number; r2: number; c2: number };
export const boxesOf = (ref: string): Box[] => ref.split(' ').map(p => { const m = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(p); if (!m) return null; const a = { r: Number(m[2]) - 1, c: colIndex(m[1]) }, z = m[3] ? { r: Number(m[4]) - 1, c: colIndex(m[3]) } : a; return { r1: Math.min(a.r, z.r), c1: Math.min(a.c, z.c), r2: Math.max(a.r, z.r), c2: Math.max(a.c, z.c) }; }).filter((b): b is Box => !!b);
export const refOf = (b: Box) => (b.r1 === b.r2 && b.c1 === b.c2 ? `${colName(b.c1)}${b.r1 + 1}` : `${colName(b.c1)}${b.r1 + 1}:${colName(b.c2)}${b.r2 + 1}`);
/** What a cell shows because of the rules: a look, a colour from a scale, a data bar's length (0 to 1). */
/** bar: a data bar's length, and barAt where it starts, as parts of the cell's width */
export interface CfShown extends CfLook { bar?: number; barAt?: number; barColor?: string }

/** Equal to 15 digits, as Excel compares: 0.1 + 0.2 is 0.3. */
const near = (a: number, b: number) => a === b || Number(a.toPrecision(15)) === Number(b.toPrecision(15));
/** Works the rules out over the sheet's cells, ready to draw: one look per cell that a rule holds for. `cells`: the
 *  keys of the cells that have something ("r,c"); value: a cell's worked-out value; formula: a rule's formula worked
 *  out at a cell (its relative references moved there from the rule's first cell). */
export function cfLooks(rules: CfRule[], cells: Iterable<string>, value: (r: number, c: number) => Val, formula: (f: string, r: number, c: number, r0: number, c0: number) => Val, limit = 200_000): Map<string, CfShown> {
  const out = new Map<string, CfShown>(), stopped = new Set<string>();
  const keys = [...cells].slice(0, 2_000_000).map(k => k.split(',').map(Number) as [number, number]);
  const num = (v: Val) => (typeof v === 'number' ? v : typeof v === 'boolean' ? null : null);
  const text = (v: Val) => (v === null || v === undefined ? '' : v instanceof Err ? '' : String(v));
  for (const rule of rules) {
    const boxes = boxesOf(rule.ref); if (!boxes.length) continue;
    const r0 = boxes[0].r1, c0 = boxes[0].c1;
    const inRule = (r: number, c: number) => boxes.some(b => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2);
    // the cells of the rule that have something, at most `limit` of them
    const mine = keys.filter(([r, c]) => inRule(r, c)).slice(0, limit);
    // a comparison holds for an empty cell too (Excel counts it as 0): the rule's empty cells, when it is not huge
    /* (and a rule about blanks, or a formula such as =A1="", is for empty cells as much) */
    if (['cellIs', 'containsBlanks', 'expression', 'notContainsText'].includes(rule.type) && boxes.reduce((a, b) => a + (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1), 0) <= 50_000) {
      const have = new Set(mine.map(([r, c]) => `${r},${c}`));
      for (const b of boxes) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) if (!have.has(`${r},${c}`)) mine.push([r, c]);
    }
    const vals = mine.map(([r, c]) => value(r, c));
    const nums = vals.map(num).filter((v): v is number => v !== null);
    // (by a loop: spreading a long column into Math.min overflows the stack)
    let lo = nums.length ? nums[0] : 0, hi = lo; for (const v of nums) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const at = (t: string, v: string | undefined) => {
      const n = Number(v);
      if (t === 'min') return lo; if (t === 'max') return hi;
      if (t === 'percent') return lo + ((hi - lo) * (Number.isFinite(n) ? n : 0)) / 100;
      if (t === 'percentile') { const s = [...nums].sort((a, b) => a - b); if (!s.length) return 0; const p = Math.max(0, Math.min(1, (Number.isFinite(n) ? n : 50) / 100)) * (s.length - 1), i = Math.floor(p); return s[i] + (s[Math.min(s.length - 1, i + 1)] - s[i]) * (p - i); }
      return Number.isFinite(n) ? n : 0;
    };
    let test: (v: Val, r: number, c: number) => boolean = () => false;
    const cmp = (f: string, r: number, c: number) => formula(f, r, c, r0, c0);
    if (rule.type === 'cellIs' && rule.f?.length) {
      test = (v, r, c) => {
        if (v === null || v === '') v = 0;
        const a = cmp(rule.f![0], r, c), b = rule.f![1] !== undefined ? cmp(rule.f![1], r, c) : null;
        const same = (p: Val, q: Val) => (typeof p === 'string' && typeof q === 'string' ? p.toLowerCase() === q.toLowerCase() : typeof p === 'number' && typeof q === 'number' ? near(p, q) : p === q);
        const order = (p: Val, q: Val) => (typeof p === 'number' && typeof q === 'number' ? (near(p, q) ? 0 : p - q) : typeof p === 'string' && typeof q === 'string' ? p.localeCompare(q, undefined, { sensitivity: 'base' }) : typeof p === 'string' ? 1 : -1);
        if (a instanceof Err || b instanceof Err) return false;
        switch (rule.op) {
          case 'greaterThan': return order(v, a) > 0; case 'lessThan': return order(v, a) < 0;
          case 'greaterThanOrEqual': return order(v, a) >= 0; case 'lessThanOrEqual': return order(v, a) <= 0;
          case 'equal': return same(v, a); case 'notEqual': return !same(v, a);
          case 'between': { const [p, q] = order(a, b) <= 0 ? [a, b] : [b, a]; return order(v, p) >= 0 && order(v, q) <= 0; }
          case 'notBetween': { const [p, q] = order(a, b) <= 0 ? [a, b] : [b, a]; return order(v, p) < 0 || order(v, q) > 0; }
          default: return false;
        }
      };
    } else if (rule.type === 'containsText' || rule.type === 'notContainsText' || rule.type === 'beginsWith' || rule.type === 'endsWith') {
      const want = (rule.text ?? '').toLowerCase();
      test = v => { const s = text(v).toLowerCase(); return rule.type === 'containsText' ? s.includes(want) : rule.type === 'notContainsText' ? !s.includes(want) : rule.type === 'beginsWith' ? s.startsWith(want) : s.endsWith(want); };
    } else if (rule.type === 'containsBlanks' || rule.type === 'notContainsBlanks') {
      test = v => !(v instanceof Err) && (text(v).trim() === '') === (rule.type === 'containsBlanks');
    } else if (rule.type === 'duplicateValues' || rule.type === 'uniqueValues') {
      const count = new Map<string, number>(); for (const v of vals) { const k = text(v).toLowerCase(); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
      test = v => { const k = text(v).toLowerCase(); return !!k && ((count.get(k) ?? 0) > 1) === (rule.type === 'duplicateValues'); };
    } else if (rule.type === 'top10') {
      const sorted = [...nums].sort((a, b) => (rule.bottom ? a - b : b - a)), n = rule.percent ? Math.max(1, Math.floor((sorted.length * (rule.rank ?? 10)) / 100)) : rule.rank ?? 10;
      const edge = sorted[Math.min(sorted.length, n) - 1];
      test = v => typeof v === 'number' && edge !== undefined && (rule.bottom ? v <= edge : v >= edge);
    } else if (rule.type === 'aboveAverage') {
      const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
      test = v => typeof v === 'number' && (rule.below ? (rule.equal ? v <= avg : v < avg) : rule.equal ? v >= avg : v > avg);
    } else if (rule.type === 'expression' && rule.f?.[0]) {
      test = (_v, r, c) => { const v = formula(rule.f![0], r, c, r0, c0); return v === true || (typeof v === 'number' && v !== 0); };
    }
    mine.forEach(([r, c], i) => {
      const k = `${r},${c}`; if (stopped.has(k)) return;
      const v = vals[i], got = out.get(k) ?? {};
      if (rule.scale) {
        if (typeof v !== 'number') return;
        const pts = rule.scale.map(p => ({ v: at(p.t, p.v), color: p.color }));
        if (got.fill === undefined) got.fill = scaleColor(v, pts);
      } else if (rule.bar) {
        if (typeof v !== 'number') return;
        /* (ends of its own: empty at one, full at the other, whatever the lowest and highest values are) */
        if (rule.barEnds && got.bar === undefined) {
          const a = at(rule.barEnds[0].t, rule.barEnds[0].v), z = at(rule.barEnds[1].t, rule.barEnds[1].v), part = (q: number) => (z > a ? Math.max(0, Math.min(1, (q - a) / (z - a))) : q >= z ? 1 : 0), axis = a < 0 ? part(0) : 0;
          got.bar = Math.abs(part(v) - axis); got.barAt = Math.min(axis, part(v)); got.barColor = v < 0 ? '#FF0000' : rule.bar;
        }
        /* with numbers under 0 the bars start from a line at 0: those go back from it, in red, as Excel draws them */
        if (got.bar === undefined && lo < 0) {
          const top = Math.max(0, hi), axis = -lo / (top - lo), at = (v - lo) / (top - lo);
          got.bar = Math.abs(at - axis); got.barAt = Math.min(axis, at); got.barColor = v < 0 ? '#FF0000' : rule.bar;
        } else if (got.bar === undefined) { got.bar = hi === lo ? 1 : Math.max(0.1, Math.min(1, 0.1 + (0.9 * (v - lo)) / (hi - lo))); got.barColor = rule.bar; }
      } else {
        if (!test(v, r, c)) return;
        // an earlier rule (a higher priority) wins where both set the same thing
        const l = rule.look ?? {};
        for (const p of ['fill', 'color', 'b', 'i'] as const) if (l[p] !== undefined && got[p] === undefined) (got as Record<string, unknown>)[p] = l[p];
        if (rule.stop) stopped.add(k);
      }
      out.set(k, got);
    });
  }
  return out;
}
/** A colour between the scale's points. */
function scaleColor(v: number, pts: { v: number; color: string }[]): string {
  const rgbOf = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) || 0);
  if (v <= pts[0].v) return pts[0].color;
  for (let i = 1; i < pts.length; i++) {
    if (v <= pts[i].v) {
      const t = pts[i].v === pts[i - 1].v ? 1 : (v - pts[i - 1].v) / (pts[i].v - pts[i - 1].v), a = rgbOf(pts[i - 1].color), b = rgbOf(pts[i].color);
      return `#${a.map((x, k) => Math.round(x + (b[k] - x) * t).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    }
  }
  return pts[pts.length - 1].color;
}

/** The rules after a row or column was inserted (d 1) or removed (d -1) at `at`: ranges move and grow or shrink; a
 *  rule left on no cells goes. */
export function moveRules<T extends { ref: string }>(rules: T[], row: boolean, at: number, d: 1 | -1): T[] {
  return rules.map(r => {
    const boxes = boxesOf(r.ref).map(b => {
      const lo = row ? b.r1 : b.c1, hi = row ? b.r2 : b.c2;
      let a = lo, z = hi;
      if (d > 0) { if (lo >= at) a += 1; if (hi >= at) z += 1; }
      else { if (at < lo) a -= 1; if (at <= hi) z -= 1; if (z < a) return null; }
      return row ? { ...b, r1: a, r2: z } : { ...b, c1: a, c2: z };
    }).filter((b): b is Box => !!b);
    return boxes.length ? { ...r, ref: boxes.map(refOf).join(' ') } : null;
  }).filter((r): r is T => !!r);
}

/** A rule from a project file, every field checked (null when it is not one). */
export function cleanRule(raw: unknown): CfRule | null {
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== 'object' || typeof r.ref !== 'string' || !SQREF.test(r.ref) || !KNOWN.has(r.type as CfType)) return null;
  const out: CfRule = { ref: r.ref, type: r.type as CfType };
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : undefined);
  if (OPS.has(r.op as CfOp)) out.op = r.op as CfOp;
  if (Array.isArray(r.f)) { const f = r.f.filter((v): v is string => typeof v === 'string').slice(0, 2).map(v => v.slice(0, 1000)); if (f.length) out.f = f; }
  if (typeof r.text === 'string') out.text = r.text.slice(0, 255);
  if (Number.isInteger(r.rank)) out.rank = Math.max(1, Math.min(1000, r.rank as number));
  for (const k of ['percent', 'bottom', 'below', 'equal', 'stop'] as const) if (r[k] === true) out[k] = true;
  const l = r.look as Record<string, unknown> | undefined;
  if (l && typeof l === 'object') { const look: CfLook = {}; if (color(l.fill)) look.fill = color(l.fill); if (color(l.color)) look.color = color(l.color); if (l.b === true) look.b = true; if (l.i === true) look.i = true; out.look = look; }
  if (Array.isArray(r.scale)) { const sc = (r.scale as Record<string, unknown>[]).slice(0, 3).filter(p => p && ['min', 'max', 'num', 'percent', 'percentile'].includes(p.t as string) && color(p.color)).map(p => ({ t: p.t as 'min', ...(typeof p.v === 'string' ? { v: p.v.slice(0, 50) } : {}), color: color(p.color)! })); if (sc.length >= 2) out.scale = sc; else if (out.type === 'colorScale') return null; }
  if (Array.isArray(r.barEnds) && r.barEnds.length === 2 && r.barEnds.every(p => p && POINTS.includes(p.t))) out.barEnds = (r.barEnds as { t: 'min'; v?: unknown }[]).map(p => ({ t: p.t, ...(typeof p.v === 'string' ? { v: p.v.slice(0, 50) } : {}) }));
  if (color(r.bar)) out.bar = color(r.bar); else if (out.type === 'dataBar') return null;
  return out;
}
