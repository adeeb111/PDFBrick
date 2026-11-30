// Statistics data files into Sheets: SPSS (.sav) and Stata (.dta). The data goes into one sheet with the variables'
// names; a second sheet lists each variable with its label, type and value labels (1 = Male, 2 = Female ...). Dates
// stored as numbers are shown as dates. Read only, from the published file layouts; no SPSS or Stata needed.

export interface StatVar { name: string; label: string; type: string; values: string }
export interface StatData {
  /** the file ended before the cases its header lists (SPSS) */
  cut?: boolean; rows: string[][]; vars: StatVar[]; total: number; label: string; kind: 'SPSS' | 'Stata' }
export const MAX_ROWS = 20000;

const iso = (ms: number, time: boolean) => { const d = new Date(ms); return Number.isNaN(+d) ? '' : time ? d.toISOString().slice(0, 19).replace('T', ' ') : d.toISOString().slice(0, 10); };
const num = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toPrecision(12)));

// ---------------------------------------------------------------- SPSS
import { unzlibSync } from 'fflate';

export function readSav(b: Uint8Array): StatData {
  const tag = String.fromCharCode(b[0], b[1], b[2], b[3]);
  if (tag !== '$FL2' && tag !== '$FL3') throw new Error('not an SPSS data file');
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = d.getInt32(64, true) === 2 || d.getInt32(64, true) === 3;
  const i32 = (o: number) => d.getInt32(o, le), f64 = (o: number) => d.getFloat64(o, le);
  const compression = i32(72), ncases = i32(80), bias = f64(84);
  const latin = (o: number, n: number) => new TextDecoder('latin1').decode(b.subarray(o, o + n));
  let enc = new TextDecoder('latin1');
  const label = latin(124, 64).trim();
  type V = { short: string; name: string; width: number; label: string; fmt: number; segs: number; idx: number };
  const vars: V[] = [], slots: number[] = [];          /* each 8-byte slot: the variable it belongs to (-1 = continuation) */
  const valueLabels = new Map<number, Map<string, string>>();
  let at = 176;
  const rawLabels: { pairs: [Uint8Array, Uint8Array][]; vars: number[] }[] = [];
  let longNames = '';
  for (;;) {
    if (at + 4 > b.length) throw new Error('the file ends early');
    const rt = i32(at);
    if (rt === 2) {
      const type = i32(at + 4), hasLabel = i32(at + 8), nmiss = i32(at + 12), fmt = i32(at + 16);
      const short = latin(at + 24, 8).trim(); at += 32;
      let lab = '';
      if (hasLabel) { const n = i32(at); lab = latin(at + 4, n); at += 4 + ((n + 3) & ~3); }
      at += Math.abs(nmiss) * 8;
      if (type === -1) { slots.push(-1); continue; }
      vars.push({ short, name: short, width: type, label: lab, fmt, segs: 1, idx: slots.length + 1 });
      slots.push(vars.length - 1);
    } else if (rt === 3) {
      const n = i32(at + 4); at += 8; const pairs: [Uint8Array, Uint8Array][] = [];
      for (let k = 0; k < n; k++) { const v = b.slice(at, at + 8), L = b[at + 8]; pairs.push([v, b.slice(at + 9, at + 9 + L)]); at += 8 + ((L + 1 + 7) & ~7); }
      if (i32(at) !== 4) throw new Error('a value-label list is damaged');
      const nv = i32(at + 4); const vs: number[] = []; for (let k = 0; k < nv; k++) vs.push(i32(at + 8 + k * 4));
      at += 8 + nv * 4; rawLabels.push({ pairs, vars: vs });
    } else if (rt === 6) { const n = i32(at + 4); if (n < 0 || n > 100000) throw new Error('a document record is damaged'); at += 8 + n * 80; }
    else if (rt === 7) {
      const sub = i32(at + 4), size = i32(at + 8), count = i32(at + 12), data = at + 16, L = size * count;
      // a negative or impossible length would move the reader backwards or past the end
      if (size < 0 || count < 0 || data + L > b.length) throw new Error('an extension record is damaged');
      if (sub === 13) longNames = latin(data, L);
      if (sub === 20) { const name = latin(data, L).trim().toLowerCase(); try { enc = new TextDecoder(name === 'windows-1252' ? 'windows-1252' : name); } catch { /* latin1 */ } }
      at = data + L;
    } else if (rt === 999) { at += 8; break; }
    else throw new Error('a part of the file this does not read');
  }
  // long variable names ("SHORT=LongName" separated by tabs)
  for (const pair of longNames.split('\t')) { const [s, l] = pair.split('='); const v = vars.find(x => x.short === s); if (v && l) v.name = l.trim(); }
  // value labels: the value's 8 bytes as a number, or as text for string variables
  for (const r of rawLabels) for (const ix of r.vars) {
    const vi = slots[ix - 1]; if (vi == null || vi < 0) continue;
    const v = vars[vi], m = valueLabels.get(vi) ?? new Map<string, string>();
    for (const [val, lab] of r.pairs) m.set(v.width === 0 ? num(new DataView(val.buffer).getFloat64(0, le)) : enc.decode(val).trim(), enc.decode(lab));
    valueLabels.set(vi, m);
  }
  for (const v of vars) { v.label = enc.decode(Uint8Array.from(v.label, c => c.charCodeAt(0))); v.segs = v.width > 0 ? Math.ceil(v.width / 8) : 1; }
  // dates: SPSS counts seconds from 14 October 1582
  const EPOCH = Date.UTC(1582, 9, 14), fmtType = (f: number) => (f >> 16) & 0xff;
  const DATE = new Set([20, 23, 24, 28, 29, 30, 38, 39]), DATETIME = new Set([22, 41]);
  const show = (v: V, x: number) => (Number.isNaN(x) ? '' : DATE.has(fmtType(v.fmt)) ? iso(EPOCH + x * 1000, false) : DATETIME.has(fmtType(v.fmt)) ? iso(EPOCH + x * 1000, true) : num(x));
  const SYSMIS = -Number.MAX_VALUE;
  // a .zsav keeps the same packed cases in zlib blocks: unpack them all into one stream first
  if (compression === 2) {
    const ztrail = Number(d.getBigInt64(at + 8, le)), nblocks = i32(ztrail + 20);
    if (!(nblocks > 0 && nblocks < 100000)) throw new Error('its packed data is damaged');
    const parts: Uint8Array[] = []; let total = 0;
    for (let k = 0; k < nblocks; k++) {
      const e = ztrail + 24 + k * 24, cofs = Number(d.getBigInt64(e + 8, le)), usize = i32(e + 16), clen = i32(e + 20);
      // each block says how big it unpacks to: checked first, and the block is unpacked into exactly that much room,
      // so one small block cannot balloon before the total is looked at
      if (!(usize >= 0 && clen >= 0)) throw new Error('its packed data is damaged');
      if (total + usize > 512 * 1024 * 1024) throw new Error('it unpacks to more than 512 MB');
      const part = unzlibSync(b.subarray(cofs, cofs + clen), { out: new Uint8Array(usize) }); parts.push(part); total += part.length;
    }
    const all = new Uint8Array(total); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
    b = all; at = 0;
  }
  // the cases: 8-byte slots, packed by "bytecode" when compressed
  const rows: string[][] = [vars.map(v => v.name)], nslots = slots.length;
  let cmd: number[] = [], ci = 8;
  const next = (): Uint8Array | number | null => {
    if (compression === 0) { if (at + 8 > b.length) return null; const s = b.subarray(at, at + 8); at += 8; return s; }   /* 1 and 2 are both bytecode */
    for (;;) {
      if (ci >= 8) { if (at + 8 > b.length) return null; cmd = Array.from(b.subarray(at, at + 8)); at += 8; ci = 0; }
      const c = cmd[ci++];
      if (c === 0) continue;
      if (c === 252) return null;
      if (c === 253) { const s = b.subarray(at, at + 8); at += 8; return s; }
      if (c === 254) return new Uint8Array(8).fill(32);
      if (c === 255) return NaN;
      return c - bias;
    }
  };
  const limit = ncases >= 0 ? Math.min(ncases, MAX_ROWS) : MAX_ROWS;
  let count = 0, cut = false;
  outer: while (rows.length - 1 < limit) {
    const row: string[] = []; let vi = 0, slot = 0;
    while (slot < nslots) {
      const v = vars[vi];
      if (v.width === 0) {
        const s = next(); if (s === null) { cut = true; break outer; }
        const x = typeof s === 'number' ? s : new DataView(s.buffer, s.byteOffset, 8).getFloat64(0, le);
        row.push(x === SYSMIS ? '' : show(v, x)); slot++;
      } else {
        const parts: Uint8Array[] = [];
        for (let k = 0; k < v.segs; k++) { const s = next(); if (s === null) { cut = true; break outer; } parts.push(typeof s === 'number' ? new Uint8Array(8).fill(32) : s); }
        const all = new Uint8Array(parts.length * 8); parts.forEach((p, k) => all.set(p, k * 8));
        row.push(enc.decode(all.subarray(0, v.width)).replace(/\s+$/, '')); slot += v.segs;
      }
      vi++;
    }
    rows.push(row); count++;
  }
  const typeOf = (v: V) => (v.width > 0 ? `text (${v.width})` : DATE.has(fmtType(v.fmt)) ? 'date' : DATETIME.has(fmtType(v.fmt)) ? 'date and time' : 'number');
  return { rows, total: ncases >= 0 ? ncases : count, cut: cut && ncases >= 0 && count < Math.min(ncases, MAX_ROWS), label, kind: 'SPSS',
    vars: vars.map((v, i) => ({ name: v.name, label: v.label, type: typeOf(v), values: [...(valueLabels.get(i) ?? new Map())].map(([k, l]) => `${k} = ${l}`).join('; ') })) };
}

// ---------------------------------------------------------------- Stata
export function readDta(b: Uint8Array): StatData {
  const head = new TextDecoder('latin1').decode(b.subarray(0, 11));
  return head === '<stata_dta>' ? dtaNew(b) : dtaOld(b);
}

const STATA_EPOCH = Date.UTC(1960, 0, 1);
function stataShow(fmt: string, x: number) {
  if (/^%-?t?d/.test(fmt)) return iso(STATA_EPOCH + x * 86400000, false);
  if (/^%-?tc/i.test(fmt)) return iso(STATA_EPOCH + x, true);
  // months, quarters, half-years and weeks counted from 1960, and plain years
  if (Number.isInteger(x)) {
    const ym = (m: number) => `${1960 + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}`;
    if (/^%-?tm/.test(fmt)) return ym(x);
    if (/^%-?tq/.test(fmt)) return `${1960 + Math.floor(x / 4)} Q${((x % 4) + 4) % 4 + 1}`;
    if (/^%-?th/.test(fmt)) return `${1960 + Math.floor(x / 2)} H${((x % 2) + 2) % 2 + 1}`;
    if (/^%-?tw/.test(fmt)) return `${1960 + Math.floor(x / 52)} week ${((x % 52) + 52) % 52 + 1}`;
    if (/^%-?ty/.test(fmt)) return String(x);
  }
  return num(x);
}

// releases 117, 118 and 119 (Stata 13 and later): tagged sections
function dtaNew(b: Uint8Array): StatData {
  const t = new TextDecoder('latin1'), u = new TextDecoder();
  const find = (tag: string, from = 0) => { const s = `<${tag}>`; for (let i = from; i < b.length - s.length; i++) { let ok = true; for (let k = 0; k < s.length; k++) if (b[i + k] !== s.charCodeAt(k)) { ok = false; break; } if (ok) return i + s.length; } return -1; };
  const rel = parseInt(t.decode(b.subarray(find('release'), find('release') + 3)), 10);
  if (![117, 118, 119].includes(rel)) throw new Error(`Stata release ${rel} is not read here`);
  const le = t.decode(b.subarray(find('byteorder'), find('byteorder') + 3)) === 'LSF';
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kAt = find('K'), K = rel === 119 ? d.getUint32(kAt, le) : d.getUint16(kAt, le);
  const nAt = find('N'), N = rel === 117 ? d.getUint32(nAt, le) : Number(d.getBigUint64(nAt, le));
  const lAt = find('label'), lLen = rel === 117 ? b[lAt] : d.getUint16(lAt, le), label = u.decode(b.subarray(lAt + (rel === 117 ? 1 : 2), lAt + (rel === 117 ? 1 : 2) + lLen));
  const nameLen = rel === 117 ? 33 : 129, fmtLen = rel === 117 ? 49 : 57, labLen = rel === 117 ? 81 : 321;
  const cstr = (o: number, n: number) => { const s = b.subarray(o, o + n); const z = s.indexOf(0); return u.decode(z >= 0 ? s.subarray(0, z) : s); };
  const vt = find('variable_types'), types: number[] = []; for (let k = 0; k < K; k++) types.push(d.getUint16(vt + k * 2, le));
  const vn = find('varnames'), names = Array.from({ length: K }, (_, k) => cstr(vn + k * nameLen, nameLen));
  const fm = find('formats'), fmts = Array.from({ length: K }, (_, k) => cstr(fm + k * fmtLen, fmtLen));
  const vl = find('value_label_names'), vlab = Array.from({ length: K }, (_, k) => cstr(vl + k * nameLen, nameLen));
  const vb = find('variable_labels'), labels = Array.from({ length: K }, (_, k) => cstr(vb + k * labLen, labLen));
  const width = (ty: number) => (ty <= 2045 ? ty : ty === 32768 ? 8 : ({ 65526: 8, 65527: 4, 65528: 4, 65529: 2, 65530: 1 } as Record<number, number>)[ty]);
  const unknown = types.find(ty => !width(ty));
  if (unknown !== undefined) throw new Error(`a variable has a type this does not read (${unknown}); the file may be from a newer Stata or damaged`);
  const rowLen = types.reduce((a, ty) => a + width(ty), 0);
  // long strings (strL) live in their own section, found by (variable, observation)
  const strls = new Map<string, string>(), sAt = find('strls');
  if (sAt > 0) for (let p = sAt; b[p] === 0x47 && b[p + 1] === 0x53 && b[p + 2] === 0x4F;) {
    const v = d.getUint32(p + 3, le), o = rel === 117 ? d.getUint32(p + 7, le) : Number(d.getBigUint64(p + 7, le)), q = p + (rel === 117 ? 11 : 15);
    const ty = b[q], len = d.getUint32(q + 1, le); strls.set(`${v},${o}`, ty === 130 ? cstr(q + 5, len) : `${len} bytes`); p = q + 5 + len;
  }
  const da = find('data'), limit = Math.min(N, MAX_ROWS), rows: string[][] = [names];
  for (let r = 0; r < limit; r++) {
    let o = da + r * rowLen; const row: string[] = [];
    for (let k = 0; k < K; k++) {
      const ty = types[k];
      if (ty <= 2045) row.push(cstr(o, ty));
      else if (ty === 32768) { const v = rel === 117 ? d.getUint32(o, le) : d.getUint16(o, le), ob = rel === 117 ? d.getUint32(o + 4, le) : Number(BigInt(d.getUint32(o + 2, le)) + (BigInt(d.getUint16(o + 6, le)) << 32n)); row.push(strls.get(`${v},${ob}`) ?? ''); }
      else row.push(stataNum(d, o, ty, le, fmts[k]));
      o += width(ty);
    }
    rows.push(row);
  }
  // value labels: tables named in value_label_names
  const tables = new Map<string, string>(); let p = find('value_labels');
  while (p > 0) {
    const q = find('lbl', p); if (q < 0) break;
    const len = d.getUint32(q, le), name = cstr(q + 4, nameLen), base = q + 4 + nameLen + 3, n = d.getUint32(base, le), txtlen = d.getUint32(base + 4, le);
    const offs = base + 8, vals = offs + 4 * n, txt = vals + 4 * n, pairs: string[] = [];
    for (let k = 0; k < Math.min(n, 500); k++) pairs.push(`${d.getInt32(vals + 4 * k, le)} = ${cstr(txt + d.getUint32(offs + 4 * k, le), txtlen)}`);
    tables.set(name, pairs.join('; ')); p = q + 4 + len;
  }
  return { rows, total: N, label, kind: 'Stata', vars: names.map((nm, k) => ({ name: nm, label: labels[k], type: types[k] <= 2045 || types[k] === 32768 ? 'text' : /^%-?t/.test(fmts[k]) ? 'date' : 'number', values: tables.get(vlab[k]) ?? '' })) };
}

function stataNum(d: DataView, o: number, ty: number, le: boolean, fmt: string): string {
  // Stata's missing values sit at the top of each type's range
  if (ty === 65530 || ty === 251) { const v = d.getInt8(o); return v > 100 ? '' : stataShow(fmt, v); }
  if (ty === 65529 || ty === 252) { const v = d.getInt16(o, le); return v > 32740 ? '' : stataShow(fmt, v); }
  if (ty === 65528 || ty === 253) { const v = d.getInt32(o, le); return v > 2147483620 ? '' : stataShow(fmt, v); }
  if (ty === 65527 || ty === 254) { const v = d.getFloat32(o, le); return v >= 1.7014118e38 ? '' : stataShow(fmt, v); }
  const v = d.getFloat64(o, le); return v >= 8.988465674311579e307 ? '' : stataShow(fmt, v);
}

// releases 114 and 115 (Stata 10 to 12): fixed binary header
function dtaOld(b: Uint8Array): StatData {
  const rel = b[0];
  if (rel !== 114 && rel !== 115 && rel !== 113) throw new Error('not a Stata data file (or a release this does not read)');
  const le = b[1] === 2, d = new DataView(b.buffer, b.byteOffset, b.byteLength), u = new TextDecoder('latin1');
  const K = d.getUint16(4, le), N = d.getUint32(6, le);
  const cstr = (o: number, n: number) => { const s = b.subarray(o, o + n); const z = s.indexOf(0); return u.decode(z >= 0 ? s.subarray(0, z) : s); };
  const label = cstr(10, 81);
  let at = 109;
  const types = Array.from(b.subarray(at, at + K)); at += K;
  const names = Array.from({ length: K }, (_, k) => cstr(at + k * 33, 33)); at += 33 * K;
  at += 2 * (K + 1);
  const fmtLen = rel === 113 ? 12 : 49, fmts = Array.from({ length: K }, (_, k) => cstr(at + k * fmtLen, fmtLen)); at += fmtLen * K;
  at += 33 * K;                                                      /* value label names (tables not read in old files) */
  const labels = Array.from({ length: K }, (_, k) => cstr(at + k * 81, 81)); at += 81 * K;
  for (;;) { const ty = b[at], len = d.getInt32(at + 1, le); at += 5; if (!ty && !len) break; at += len; if (at > b.length) throw new Error('the file ends early'); }
  const width = (ty: number) => (ty <= 244 ? ty : ({ 251: 1, 252: 2, 253: 4, 254: 4, 255: 8 } as Record<number, number>)[ty]);
  // a variable type this does not know would make every row land in the wrong place: refuse rather than show garbage
  const unknown = types.find(ty => !width(ty));
  if (unknown !== undefined) throw new Error(`a variable has a type this does not read (${unknown}); the file may be from a newer Stata or damaged`);
  const rowLen = types.reduce((a, ty) => a + width(ty), 0), rows: string[][] = [names];
  for (let r = 0; r < Math.min(N, MAX_ROWS); r++) {
    let o = at + r * rowLen; const row: string[] = [];
    for (let k = 0; k < K; k++) { const ty = types[k]; row.push(ty <= 244 ? cstr(o, ty) : stataNum(d, o, ty, le, fmts[k])); o += width(ty); }
    rows.push(row);
  }
  return { rows, total: N, label, kind: 'Stata', vars: names.map((nm, k) => ({ name: nm, label: labels[k], type: types[k] <= 244 ? 'text' : /^%-?t?d/.test(fmts[k]) ? 'date' : 'number', values: '' })) };
}
