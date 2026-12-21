// The Terminal's deeper text tools, AdeeboShell's second batch brought over: strings, bc, numfmt, xxd and hexdump, od,
// jq and file. The byte tools (strings, xxd, hexdump, od, file) read a file's own bytes: an open PDF's under /files, a
// file's in a mounted folder under /mnt; anything else (~, piped text) is read as its text in UTF-8. All of it only reads: bc and jq are small parsers of their own, never eval.
import { builtin, ShError, type Io, type Shell } from './sh';

const noInput = 'give a file, or pipe something in (for example: cat notes.txt | sort)';
/** The words that are not flags; a lone - is the pipe. */
const words = (a: string[]) => a.filter(z => z === '-' || !z.startsWith('-'));
/** A flag's value, taken out of the arguments: -c 8 and -c8 for a short flag, --to si and --to=si for a long one. */
function optVal(a: string[], opt: string, def: string | null): string | null {
  const long = opt.startsWith('--');
  for (let i = 0; i < a.length; i++) {
    if (a[i] === opt) { if (i + 1 >= a.length) throw new ShError(`${opt} needs a value`); const v = a[i + 1]; a.splice(i, 2); return v; }
    if (!long && a[i].startsWith(opt) && a[i].length > opt.length) { const v = a[i].slice(opt.length); a.splice(i, 1); return v; }
    if (long && a[i].startsWith(opt + '=')) { const v = a[i].slice(opt.length + 1); a.splice(i, 1); return v; }
  }
  return def;
}
/** Takes the flags out of the arguments; true when any of them was there. */
const drop = (a: string[], ...flags: string[]) => { let hit = false; for (const f of flags) { const i = a.indexOf(f); if (i >= 0) { a.splice(i, 1); hit = true; } } return hit; };
/** A whole number as typed (spaces and a sign allowed), or null. */
const toInt = (s: string | null) => (s !== null && /^\s*[-+]?\d+\s*$/.test(s) ? parseInt(s, 10) : null);
const lines = (t: string) => { const l = t.split(/\r?\n/); if (l[l.length - 1] === '') l.pop(); return l; };
const utf8 = (t: string) => new TextEncoder().encode(t);
const rawBytes = async (sh: Shell, p: string) => (await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p)) ?? null;
const HEX = Array.from({ length: 256 }, (_, k) => k.toString(16).padStart(2, '0'));
const stopped = (sh: Shell) => { if (sh.stop) throw new ShError('^C'); };

/** A file's text, or what was piped in when no file is named. Null (said on err) when the file is not there. */
async function readText(sh: Shell, f: string | undefined, io: Io): Promise<string | null> {
  if (f === undefined || f === '-') { if (io.stdin === null) throw new ShError(noInput); return io.stdin; }
  const p = sh.path(f);
  if (await sh.fs.isDir(p)) { io.err(`${f}: is a folder\n`); return null; }
  const t = await sh.fs.read(p);
  if (t === null) io.err(`${f}: no such file\n`);
  return t;
}
/** The places whose files have their own bytes: the open documents (/files) and mounted folders (/mnt). */
const ownBytes = (p: string) => /^\/(files|mnt)\//.test(p);
/** A file's bytes: its own bytes in /files and /mnt, only those (a file there whose bytes cannot be read is never read
 *  as text instead: a binary file decoded as text and encoded again is not the file); the Terminal's own files (~),
 *  which are text, as UTF-8. Null, with the reason said, when there are none. */
export async function fileBytes(sh: Shell, f: string, io: Io): Promise<Uint8Array | null> {
  const p = sh.path(f);
  const b = await rawBytes(sh, p); if (b) return b;
  if (ownBytes(p)) { io.err(await sh.fs.info(p) ? `${f}: its bytes could not be read\n` : `${f}: no such file\n`); return null; }
  const t = await sh.fs.read(p); if (t === null) { io.err(`${f}: no such file\n`); return null; }
  return utf8(t);
}
/** Past this a dump is no use on a screen, and the whole file would sit in memory twice. */
const MAX_BYTES = 20 * 1024 * 1024;
/** A file's bytes: its own bytes when /files or /mnt has them (never its text read and written back, which changes a
 *  binary file), else its text as UTF-8; piped text as UTF-8. */
async function readBytes(sh: Shell, f: string | undefined, io: Io): Promise<Uint8Array | null> {
  if (f === undefined || f === '-') { if (io.stdin === null) throw new ShError(noInput); return utf8(io.stdin); }
  const p = sh.path(f);
  if (await sh.fs.isDir(p)) { io.err(`${f}: is a folder\n`); return null; }
  const b = await fileBytes(sh, f, io); if (!b) return null;
  if (b.length > MAX_BYTES) { io.err(`${f}: over 20 MB\n`); return null; }
  return b;
}

// ---------------------------------------------------------------- strings
builtin('strings', 'strings [-n N] [file]', 'The runs of readable characters in a file, 4 or more (or -n N): what a PDF says inside.', async (a, io, sh) => {
  a = [...a];
  const n = toInt(optVal(a, '-n', '4')), min = n !== null && n >= 1 ? n : 4;
  const b = await readBytes(sh, words(a)[0], io); if (!b) return 1;
  let run = '', out = '';
  for (const x of b) {
    if ((x >= 32 && x < 127) || x === 9) run += String.fromCharCode(x);
    else { if (run.length >= min) out += run + '\n'; run = ''; }
    if (out.length > 65536) { stopped(sh); io.out(out); out = ''; }
  }
  if (run.length >= min) out += run + '\n';
  io.out(out); return 0;
});

// ---------------------------------------------------------------- bc
// A number as bc keeps it: n / 10^s in a BigInt, so 0.1 + 0.2 is .3 exactly and nothing is lost to binary fractions.
type Dec = { n: bigint; s: number };
class BcError extends Error {}
const p10 = (k: number) => 10n ** BigInt(k);
const ONE: Dec = { n: 1n, s: 0 };
/** Digits kept after the point between steps: more than scale can ask for (28), so what is printed is exact. */
const KEEP = 50;
/** Digits before the point past which a number is too big: 2^1000 fits, a power of a power does not. */
const MAX_DIGITS = 2000;
/** bc cuts, it does not round: 2/3 with scale=2 is .66. */
const cut = (v: Dec, scale: number): Dec => (v.s <= scale ? v : { n: v.n / p10(v.s - scale), s: scale });
const fit = (v: Dec): Dec => { v = cut(v, KEEP); if ((v.n < 0n ? -v.n : v.n).toString().length > MAX_DIGITS + v.s) throw new BcError('number too big'); return v; };
const plus = (a: Dec, b: Dec): Dec => { const s = Math.max(a.s, b.s); return fit({ n: a.n * p10(s - a.s) + b.n * p10(s - b.s), s }); };
const neg = (a: Dec): Dec => ({ n: -a.n, s: a.s });
const times = (a: Dec, b: Dec): Dec => fit({ n: a.n * b.n, s: a.s + b.s });
const div = (a: Dec, b: Dec, scale: number): Dec => { if (b.n === 0n) throw new BcError('divide by zero'); return { n: (a.n * p10(b.s + scale)) / (b.n * p10(a.s)), s: scale }; };
const whole = (v: Dec) => v.n % p10(v.s) === 0n;
/** As written, with every digit kept after the point (1.50 stays 1.50: length( ) counts them). */
function decStr(v: Dec): string {
  const minus = v.n < 0n; let d = (minus ? -v.n : v.n).toString();
  if (v.s > 0) { d = d.padStart(v.s + 1, '0'); d = `${d.slice(0, -v.s)}.${d.slice(-v.s)}`; }
  return (minus ? '-' : '') + d;
}
function parseDec(t: string): Dec | null {
  const m = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(t);
  if (!m || (!m[2] && !m[3])) return null;
  let n = BigInt((m[2] || '0') + (m[3] ?? '')), s = (m[3] ?? '').length;
  const e = Number(m[4] ?? 0);
  // past this the number is too big for MAX_DIGITS (or all its digits are past KEEP): a billion-digit power is never built
  if (Math.abs(e) > MAX_DIGITS + KEEP) throw new BcError('number too big');
  if (e > 0 && e >= s) { n *= p10(e - s); s = 0; } else s -= e;
  return { n: m[1] ? -n : n, s };
}
/** sqrt and bc -l's functions go through a double (15 digits, as AdeeboShell's decimal took them), then cut to scale. */
const fromDouble = (x: number): Dec => { if (!Number.isFinite(x)) throw new BcError('number too big'); return parseDec(x.toPrecision(15))!; };
/** What bc prints: cut to scale, no trailing zeros, and no 0 before the point (.5, -.25). */
function bcFmt(v: Dec, scale: number): string {
  let t = decStr(cut(v, scale));
  if (t.includes('.')) t = t.replace(/0+$/, '').replace(/\.$/, '');
  if (t.startsWith('0.')) t = t.slice(1); else if (t.startsWith('-0.')) t = '-' + t.slice(2);
  return t === '-0' ? '0' : t;
}
function bcEval(s: string, vars: Map<string, Dec>, scale: number, math: boolean): Dec {
  let i = 0, depth = 0;
  // ( - and ^ each go one call deeper: a line of 10 000 of them must end with a message, not a stack overflow
  const deeper = () => { if (++depth > 200) throw new BcError('( - or ^ nested more than 200 deep'); };
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++; };
  const sc = (v: Dec) => cut(v, scale);
  const closed = () => { ws(); if (s[i] !== ')') throw new BcError("a ( isn't closed"); i++; };
  const add = (): Dec => {
    let v = mul(); ws();
    while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = mul(); v = o === '+' ? plus(v, r) : plus(v, neg(r)); ws(); }
    return v;
  };
  const mul = (): Dec => {
    let v = pow(); ws();
    while (s[i] === '*' || s[i] === '/' || s[i] === '%') {
      const o = s[i++]; const r = pow();
      if (o === '*') v = times(v, r);
      else if (o === '/') v = sc(div(v, r, scale));
      else v = plus(v, neg(times(r, div(v, r, 0))));
      ws();
    }
    return v;
  };
  const pow = (): Dec => {
    const v = un(); ws();
    if (s[i] !== '^') return v;
    i++; deeper(); const e = pow(); depth--;
    if (!whole(e)) throw new BcError('the power must be a whole number');
    let k = e.n / p10(e.s); if (k < 0n) k = -k;
    if (k > 1000n) throw new BcError('number too big');
    let r = ONE; for (let j = 0; j < Number(k); j++) r = times(r, v);
    return e.n < 0n ? sc(div(ONE, r, scale)) : r;
  };
  const un = (): Dec => {
    ws();
    if (s[i] === '-' || s[i] === '+') { const minus = s[i++] === '-'; deeper(); const u = un(); depth--; return minus ? neg(u) : u; }
    return at();
  };
  const at = (): Dec => {
    ws(); if (i >= s.length) throw new BcError('an expression is missing');
    if (s[i] === '(') { i++; deeper(); const v = add(); depth--; closed(); return v; }
    if (/[\d.]/.test(s[i])) {
      const st = i; while (i < s.length && /[\d.]/.test(s[i])) i++;
      const v = parseDec(s.slice(st, i)); if (!v) throw new BcError(`can't read '${s.slice(st, i)}'`);
      return v;
    }
    if (/[A-Za-z]/.test(s[i])) {
      const st = i; while (i < s.length && /\w/.test(s[i])) i++;
      const name = s.slice(st, i); ws();
      if (s[i] !== '(') return vars.get(name) ?? { n: 0n, s: 0 };
      i++; deeper(); const arg = add(); depth--; closed();
      const d = Number(decStr(arg));
      if (name === 'sqrt') { if (arg.n < 0n) throw new BcError('square root of a negative number'); return sc(fromDouble(Math.sqrt(d))); }
      // length(0) is 1, as in GNU bc: zero has one digit
      if (name === 'length') return { n: BigInt(decStr(arg).replace(/[-.]/g, '').replace(/^0+/, '').length || 1), s: 0 };
      if (math) {
        if (name === 's') return sc(fromDouble(Math.sin(d)));
        if (name === 'c') return sc(fromDouble(Math.cos(d)));
        if (name === 'a') return sc(fromDouble(Math.atan(d)));
        if (name === 'e') return sc(fromDouble(Math.exp(d)));
        if (name === 'l') { if (arg.n <= 0n) throw new BcError("log of a number that isn't positive"); return sc(fromDouble(Math.log(d))); }
      }
      throw new BcError(`${name}(): not a bc function${math ? '' : ' (s c a l e need bc -l)'}`);
    }
    throw new BcError(`can't read '${s.slice(i)}'`);
  };
  const res = add(); ws();
  if (i < s.length) throw new BcError(`can't read '${s.slice(i)}'`);
  return res;
}
builtin('bc', 'bc [-l] [file]', 'A calculator: + - * / % ^ ( ), variables, scale=N digits after the point (0, or 20 with -l), sqrt( ); -l adds s c a l e.', async (a, io, sh) => {
  const math = a.includes('-l') || a.includes('--mathlib');
  const text = await readText(sh, words(a)[0], io); if (text === null) return 1;
  const vars = new Map<string, Dec>();
  let scale = math ? 20 : 0, ex = 0;
  // a /* comment */ may run over several lines, so comments go before the text is cut into lines
  for (const raw of text.replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n|;/)) {
    sh.tick();
    const line = raw.replace(/#.*$/, '').trim();
    // quit ends bc there: nothing after it runs
    if (line === 'quit') break;
    if (!line) continue;
    try {
      const sm = /^scale\s*=\s*(\d+)$/.exec(line);
      if (sm) { scale = Math.min(28, Number(sm[1])); if (Number(sm[1]) > 28) io.err('bc: scale goes up to 28 here; 28 is used\n'); continue; }
      const am = /^([a-z][a-z0-9_]*)\s*=\s*(.+)$/.exec(line);
      if (am) { vars.set(am[1], bcEval(am[2], vars, scale, math)); continue; }
      const v = bcEval(line, vars, scale, math); vars.set('last', v);
      io.out(bcFmt(v, scale) + '\n');
    } catch (e) {
      if (!(e instanceof BcError)) throw e;
      io.err(`bc: ${e.message}\n`); ex = 1;
    }
  }
  return ex;
});

// ---------------------------------------------------------------- numfmt
/** A number with at most `places` digits after the point, rounded half away from zero, without trailing zeros. */
const roundTo = (d: number, places: number) => {
  let t = (Math.sign(d) * Math.round(Math.abs(d) * 10 ** places) / 10 ** places).toFixed(places);
  if (t.includes('.')) t = t.replace(/0+$/, '').replace(/\.$/, '');
  return t === '-0' ? '0' : t;
};
builtin('numfmt', 'numfmt [--to=si|iec|iec-i] [--from=si|iec|auto] [--suffix=X] [numbers]', 'Numbers as 1.5K, 2.0M… (--to), or back from them (--from); the numbers given, or one a line piped in.', async (a, io) => {
  a = [...a];
  const to0 = optVal(a, '--to', null), from0 = optVal(a, '--from', null), suffix = optVal(a, '--suffix', '') ?? '';
  // a unit numfmt does not know is an error, not iec (--to=is was read as iec)
  if (to0 !== null && !['si', 'iec', 'iec-i', 'none'].includes(to0)) throw new ShError(`--to=${to0}: use si, iec, iec-i or none`);
  if (from0 !== null && !['si', 'iec', 'iec-i', 'auto', 'none'].includes(from0)) throw new ShError(`--from=${from0}: use si, iec, iec-i, auto or none`);
  const to = to0 === 'none' ? null : to0, from = from0 === 'none' ? null : from0;
  // a negative number is a value, not a flag
  let vals = a.filter(z => !z.startsWith('-') || /^-\.?\d/.test(z));
  if (!vals.length) { if (io.stdin === null) throw new ShError(noInput); vals = lines(io.stdin).filter(z => z.trim()); }
  let ex = 0;
  for (const v0 of vals) {
    const v = v0.trim();
    const m = /^(-?\d+(?:\.\d+)?)([KMGTPE]?)(i?)$/i.exec(v);
    if (!m) { io.err(`numfmt: invalid number: ${v}\n`); ex = 2; continue; }
    let d = Number(m[1]); const p = m[2] ? 'KMGTPE'.indexOf(m[2].toUpperCase()) + 1 : 0;
    if (p > 0) {
      if (from === null) { io.err(`numfmt: ${v}: a suffix needs --from=si, iec or auto\n`); ex = 2; continue; }
      // si counts in 1000s and iec in 1024s; auto reads it from the suffix, as GNU does: 1K is 1000, 1Ki is 1024
      d *= (from === 'si' || (from === 'auto' && !m[3]) ? 1000 : 1024) ** p;
    }
    if (to === null) { io.out(roundTo(d, 2) + suffix + '\n'); continue; }
    const base = to === 'si' ? 1000 : 1024, minus = d < 0;
    let mag = Math.abs(d), k = 0;
    while (mag >= base && k < 6) { mag /= base; k++; }
    // like GNU numfmt, a shortened number goes up (away from zero), never down: 1001 bytes is 1.1K and -1001 is -1.1K;
    // a number that goes up to the next unit takes that unit (999999 is 1.0M, not 1000K). The small amount taken off
    // keeps 1.1 * 10 (11.000000000000002 in binary) from going up to 1.2.
    const shown = (x: number, unit: number) => (unit === 0 ? Number(roundTo(x, 0)) : x < 10 && Math.ceil(x * 10 - 1e-9) < 100 ? Math.ceil(x * 10 - 1e-9) / 10 : Math.ceil(x - 1e-9));
    let w = shown(mag, k);
    if (w >= base && k < 6) { mag /= base; k++; w = shown(mag, k); }
    const unit = k === 0 ? '' : 'KMGTPE'[k - 1] + (to === 'iec-i' ? 'i' : '');
    const num = k === 0 ? String(w) : w < 10 ? w.toFixed(1) : w.toFixed(0);
    io.out((minus && w ? '-' : '') + num + unit + suffix + '\n');
  }
  return ex;
});

// ---------------------------------------------------------------- xxd, hexdump, od
async function dump(a: string[], io: Io, sh: Shell, hexdump: boolean): Promise<number> {
  a = [...a];
  const plain = drop(a, '-p', '-ps');
  const c = toInt(optVal(a, '-c', plain ? '30' : '16')), cols = c !== null && c >= 1 ? c : 16;
  const len = toInt(optVal(a, '-l', '-1')) ?? -1;
  let b = await readBytes(sh, words(a)[0], io); if (!b) return 1;
  if (len >= 0 && len < b.length) b = b.subarray(0, len);
  for (let i = 0; i < b.length; i += cols) {
    stopped(sh);
    const row = b.subarray(i, i + cols);
    if (plain) { io.out(Array.from(row, x => HEX[x]).join('') + '\n'); continue; }
    let hex = '';
    for (let k = 0; k < cols; k++) { hex += k < row.length ? HEX[row[k]] : '  '; if (hexdump || k % 2 === 1) hex += ' '; }
    const text = Array.from(row, x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
    const at = i.toString(16).padStart(8, '0');
    io.out(hexdump ? `${at}  ${hex} |${text}|\n` : `${at}: ${hex} ${text}\n`);
  }
  return 0;
}
builtin('xxd', 'xxd [-p] [-c N] [-l N] [file]', 'A hex dump: offset, bytes, and the text beside them; -p the hex alone, -c bytes a row, -l only the first N.', (a, io, sh) => dump(a, io, sh, false));
builtin('hexdump', 'hexdump [-c N] [-l N] [file]', 'A hex dump laid out as hexdump -C: offset, bytes, |text|.', (a, io, sh) => dump(a, io, sh, true));
builtin('od', 'od [-c -x -d] [-t c|x1|x2|d2] [-A o|x|d|n] [file]', 'Bytes as octal words with offsets; -c characters, -x hex, -d decimal, -A the offset\'s base (n: none).', async (a, io, sh) => {
  a = [...a];
  const t = optVal(a, '-t', null), addr = optVal(a, '-A', 'o');
  const chars = drop(a, '-c') || t === 'c', hex1 = t === 'x1', hex2 = drop(a, '-x') || t === 'x2', dec = drop(a, '-d') || t === 'd2' || t === 'u2';
  const b = await readBytes(sh, words(a)[0], io); if (!b) return 1;
  const ad = (n: number) => (addr === 'n' ? '' : addr === 'x' ? n.toString(16) : addr === 'd' ? String(n) : n.toString(8)).padStart(addr === 'n' ? 0 : 7, '0');
  const esc: Record<number, string> = { 10: '  \\n', 13: '  \\r', 9: '  \\t', 0: '  \\0', 7: '  \\a', 8: '  \\b', 11: '  \\v', 12: '  \\f' };
  for (let i = 0; i < b.length; i += 16) {
    stopped(sh);
    const row = b.subarray(i, i + 16); let line = ad(i);
    if (chars) for (const x of row) line += esc[x] ?? (x >= 32 && x < 127 ? '   ' + String.fromCharCode(x) : ' ' + x.toString(8).padStart(3, '0'));
    else if (hex1) for (const x of row) line += ' ' + HEX[x];
    else for (let k = 0; k < row.length; k += 2) {
      // two bytes a word, the first the low one (as od on a PC)
      const w = row[k] | (k + 1 < row.length ? row[k + 1] << 8 : 0);
      line += ' ' + (hex2 ? w.toString(16).padStart(4, '0') : dec ? String(w).padStart(5) : w.toString(8).padStart(6, '0'));
    }
    io.out(line + '\n');
  }
  if (addr !== 'n') io.out(ad(b.length) + '\n');
  return 0;
});

// ---------------------------------------------------------------- jq
// A small, honest jq: paths (.a.b[0] .[] .["k"] .a?), pipes, keys length type values not tostring, select( ) map( )
// has( ), "strings" and numbers; -r writes strings bare, -c on one line. Objects keep their keys in the file's order.
type J = null | boolean | number | string | J[] | Map<string, J>;
class JqError extends Error {}
/** JSON read by hand (not JSON.parse) so objects keep their keys in order, numbers-as-keys too; null if it is not JSON.
 *  64 levels at most, as AdeeboShell's reader. */
function parseJson(t: string): { v: J[] } | null {
  let i = 0;
  const bad = (): never => { throw new SyntaxError('not JSON'); };
  const ws = () => { while (i < t.length && ' \t\r\n'.includes(t[i])) i++; };
  const STR = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y, NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const str = (): string => { STR.lastIndex = i; const m = STR.exec(t); if (!m) bad(); i += m![0].length; return JSON.parse(m![0]) as string; };
  const val = (depth: number): J => {
    if (depth > 64) bad();
    ws(); const c = t[i];
    if (c === '"') return str();
    if (c === '{' || c === '[') {
      i++; const obj = c === '{', end = obj ? '}' : ']', m = new Map<string, J>(), l: J[] = [];
      ws(); if (t[i] === end) { i++; return obj ? m : l; }
      for (;;) {
        if (obj) { ws(); if (t[i] !== '"') bad(); const k = str(); ws(); if (t[i++] !== ':') bad(); m.set(k, val(depth + 1)); }
        else l.push(val(depth + 1));
        ws();
        if (t[i] === ',') { i++; continue; }
        if (t[i] === end) { i++; return obj ? m : l; }
        bad();
      }
    }
    for (const [w, v] of [['true', true], ['false', false], ['null', null]] as const) if (t.startsWith(w, i)) { i += w.length; return v; }
    NUM.lastIndex = i; const m = NUM.exec(t); if (!m) bad();
    i += m![0].length; return Number(m![0]);
  };
  // one value after another, as jq reads a stream: one JSON object a line (info --json, pages --json) included
  try { const vs: J[] = []; ws(); while (i < t.length) { vs.push(val(0)); ws(); } return vs.length ? { v: vs } : null; } catch (e) { if (e instanceof SyntaxError) return null; throw e; }
}
const jqType = (v: J) => (v === null ? 'null' : typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : Array.isArray(v) ? 'array' : 'object');
const jqTrue = (v: J | undefined) => v !== null && v !== undefined && v !== false;
/** The values inside an array or object, or null for anything else. */
const inside = (v: J): J[] | null => (Array.isArray(v) ? v : v instanceof Map ? [...v.values()] : null);
/** JSON as jq writes it: indented two spaces a level (ind 0), or on one line (ind -1). */
function jqWrite(v: J, ind: number): string {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  // too big for a double: jq writes the largest one there is (Infinity is not JSON)
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : Number.isNaN(v) ? 'null' : `${v < 0 ? '-' : ''}1.7976931348623157e+308`;
  // every control character escaped, so what is written is JSON that reads back
  if (typeof v === 'string') return JSON.stringify(v);
  const one = ind < 0, pad = one ? '' : ' '.repeat((ind + 1) * 2), end = one ? '' : ' '.repeat(ind * 2), nl = one ? '' : '\n', sep = one ? ':' : ': ', next = one ? -1 : ind + 1;
  if (Array.isArray(v)) return v.length ? `[${nl}${v.map(x => pad + jqWrite(x, next)).join(',' + nl)}${nl}${end}]` : '[]';
  return v.size ? `{${nl}${[...v].map(([k, x]) => pad + jqWrite(k, -1) + sep + jqWrite(x, next)).join(',' + nl)}${nl}${end}}` : '{}';
}
/** Splits a filter at `sep` where it is not inside quotes or brackets. */
function jqSplit(f: string, sep: string): string[] {
  const l: string[] = []; let depth = 0, from = 0, q = false;
  for (let i = 0; i < f.length; i++) {
    const ch = f[i];
    if (ch === '"' && (i === 0 || f[i - 1] !== '\\')) q = !q;
    if (q) continue;
    if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === sep && depth === 0) { l.push(f.slice(from, i)); from = i + 1; }
  }
  l.push(f.slice(from)); return l;
}
// map(map(…)) and select( ) go one call deeper each: 64 at most, so a long filter ends with a message, not an overflow
let jqDepth = 0;
function jqRun(f: string, input: J[]): J[] {
  if (jqDepth >= 64) throw new JqError('filters nested more than 64 deep');
  jqDepth++;
  try {
    let cur = input;
    for (const st of jqSplit(f, '|')) { const nx: J[] = []; for (const v of cur) for (const r of jqOne(st.trim(), v)) nx.push(r); cur = nx; }
    return cur;
  } finally { jqDepth--; }
}
/** A string with \(filter) in it, as jq builds it: each filter's value put in (a string as it is, anything else as
 *  JSON), once for each value the filters give. Without this the \( \) were written out as they were typed. */
function jqInterp(body: string, v: J): J[] {
  let outs = [''], lit = '';
  const flush = () => {
    if (!lit) return;
    let s: string; try { s = JSON.parse(`"${lit}"`) as string; } catch { throw new JqError(`"${lit}" is not a string jq reads`); }
    outs = outs.map(o => o + s); lit = '';
  };
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && body[i + 1] === '(') {
      flush();
      let depth = 1, k = i + 2, q = false;
      for (; k < body.length; k++) {
        const c = body[k];
        if (c === '\\') { k++; continue; }
        if (c === '"') q = !q;
        if (q) continue;
        if (c === '(') depth++; else if (c === ')' && --depth === 0) break;
      }
      if (k >= body.length) throw new JqError('a \\( in a string is not closed');
      const vals = jqRun(body.slice(i + 2, k), [v]).map(x => (typeof x === 'string' ? x : jqWrite(x, -1)));
      outs = outs.flatMap(o => vals.map(x => o + x));
      i = k; continue;
    }
    if (body[i] === '\\') { lit += body.slice(i, i + 2); i++; continue; }
    lit += body[i];
  }
  flush();
  return outs;
}
/** jq's a + b: numbers added, strings and arrays joined, objects merged (the right one wins), null leaves the other. */
function jqAdd(a: J, b: J): J {
  if (a === null) return b;
  if (b === null) return a;
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (a instanceof Map && b instanceof Map) return new Map([...a, ...b]);
  throw new JqError(`a ${jqType(a)} and a ${jqType(b)} cannot be added`);
}
function jqOne(f: string, v: J): J[] {
  if (f === '' || f === '.') return [v];
  /* (a + b + c, outside strings and brackets; a number such as 1e+5 is one value) */
  const sum = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(f) ? [f] : jqSplit(f, '+');
  if (sum.length > 1 && sum.every(x => x.trim())) {
    let acc: J[] = jqRun(sum[0].trim(), [v]);
    for (const part of sum.slice(1)) { const r = jqRun(part.trim(), [v]); acc = acc.flatMap(x => r.map(y => jqAdd(x, y))); }
    return acc;
  }
  const d = v instanceof Map ? v : null, l = Array.isArray(v) ? v : null;
  switch (f) {
    case 'keys': if (d) return [[...d.keys()].sort()]; if (l) return [l.map((_, k) => k)]; throw new JqError(`keys of a ${jqType(v)}`);
    // as jq: a number's length is its size, null's is 0, a boolean has none
    case 'length': if (typeof v === 'boolean') throw new JqError('boolean has no length'); return [d ? d.size : l ? l.length : typeof v === 'string' ? v.length : typeof v === 'number' ? Math.abs(v) : 0];
    case 'type': return [jqType(v)];
    case '.[]': { const x = inside(v); if (!x) throw new JqError(`can't iterate over a ${jqType(v)}`); return x; }
    // values is jq's select(. != null): the input itself unless it is null (.[] | values drops the nulls inside)
    case 'values': return v === null ? [] : [v];
    // .. is the value and everything inside it, at every depth
    case '..': { const all: J[] = []; const walk = (x: J) => { all.push(x); for (const y of inside(x) ?? []) walk(y); }; walk(v); return all; }
    case 'not': return [!jqTrue(v)];
    case 'tostring': return [typeof v === 'string' ? v : jqWrite(v, -1)];
  }
  const fm = /^(select|map|has)\((.*)\)$/s.exec(f);
  if (fm) {
    const arg = fm[2].trim();
    if (fm[1] === 'select') return jqCond(arg, v) ? [v] : [];
    if (fm[1] === 'has') {
      // as jq: an object takes a "key", an array a number; anything else (or the wrong kind of key) is an error
      const quoted = arg.startsWith('"'), k = quoted ? jqKey(arg) : arg;
      if (d && quoted) return [d.has(k)];
      if (l && !quoted && /^\d+$/.test(k)) return [Number(k) < l.length];
      if (v === null) return [false];
      throw new JqError(`cannot check whether a ${jqType(v)} has a ${quoted ? 'string' : 'number'} key`);
    }
    const items = inside(v); if (!items) throw new JqError(`map over a ${jqType(v)}`);
    const out: J[] = []; for (const x of items) for (const r of jqRun(arg, [x])) out.push(r);
    return [out];
  }
  if (f.length >= 2 && f.startsWith('"') && f.endsWith('"') && f.includes('\\(')) return jqInterp(f.slice(1, -1), v);
  if (f.length >= 2 && f.startsWith('"') && f.endsWith('"')) { const s = parseJson(f); return [s && s.v.length === 1 && typeof s.v[0] === 'string' ? s.v[0] : f.slice(1, -1)]; }
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(f)) return [Number(f)];
  if (!f.startsWith('.')) throw new JqError(`this jq knows paths (.a.b[0] .[]), | , +, keys, length, type, values, select(), map(), has() - not '${f}'`);
  // a path: .a .a.b .[0] .a[1] .["k"] .[] .a[]; a ? after a name makes that step quiet on something that has no names
  let cur: J[] = [v], i = 1;
  while (i < f.length) {
    const next: J[] = [], ch = f[i];
    if (ch === '.') { i++; continue; }
    if (ch === '[') {
      const e = f.indexOf(']', i); if (e < 0) throw new JqError("a [ isn't closed");
      const sel = f.slice(i + 1, e).trim(); i = e + 1;
      // a ? after ] makes this step quiet too, as after a name
      const opt = f[i] === '?'; if (opt) i++;
      for (const x of cur) {
        try {
          if (sel === '') { const xs = inside(x); if (!xs) throw new JqError(`can't iterate over a ${jqType(x)}`); for (const y of xs) next.push(y); continue; }
          if (sel.startsWith('"')) { const k = jqKey(sel); if (!(x instanceof Map) && x !== null) throw new JqError(`can't index a ${jqType(x)} with "${k}"`); next.push(x instanceof Map && x.has(k) ? x.get(k)! : null); continue; }
          let n = toInt(sel); if (n === null) throw new JqError(`[${sel}]: a number or a "key"`);
          if (!Array.isArray(x)) { if (x === null) { next.push(null); continue; } throw new JqError(`can't index a ${jqType(x)} with a number`); }
          if (n < 0) n += x.length;
          next.push(n >= 0 && n < x.length ? x[n] : null);
        } catch (err) { if (!(opt && err instanceof JqError)) throw err; }
      }
    } else {
      const st = i; while (i < f.length && /[\p{L}\p{N}_$-]/u.test(f[i])) i++;
      const key = f.slice(st, i); if (!key) throw new JqError(`can't read '${f}'`);
      const opt = f[i] === '?'; if (opt) i++;
      for (const x of cur) {
        if (x instanceof Map) next.push(x.has(key) ? x.get(key)! : null);
        else if (x === null) next.push(null);
        else if (!opt) throw new JqError(`can't index a ${jqType(x)} with "${key}"`);
      }
    }
    cur = next;
  }
  return cur;
}
/** A key written as a JSON string ("a", "say \"hi\""): its text, read as JSON reads it. */
function jqKey(sel: string): string {
  const s = parseJson(sel);
  if (!s || s.v.length !== 1 || typeof s.v[0] !== 'string') throw new JqError(`${sel}: a key is written in quotes, like "name"`);
  return s.v[0];
}
/** Where op is in e outside quotes (a lone < or > is not the start of <= or >=): the two sides, or null. */
function splitOp(e: string, op: string): [string, string] | null {
  let q = false;
  for (let i = 0; i + op.length <= e.length; i++) {
    if (e[i] === '"') q = !q;
    if (!q && e.startsWith(op, i) && !(op.length === 1 && e[i + 1] === '=')) return [e.slice(0, i), e.slice(i + op.length)];
  }
  return null;
}
/** jq's order: null < false < true < numbers < strings < arrays < objects; within a kind, by value. */
function jqCmp(l: J, r: J): number {
  const rank = (x: J) => (x === null ? 0 : x === false ? 1 : x === true ? 2 : typeof x === 'number' ? 3 : typeof x === 'string' ? 4 : Array.isArray(x) ? 5 : 6);
  const a = rank(l), b = rank(r);
  if (a !== b) return a < b ? -1 : 1;
  if (typeof l === 'number' && typeof r === 'number') return l < r ? -1 : l > r ? 1 : 0;
  if (typeof l === 'string' && typeof r === 'string') return l < r ? -1 : l > r ? 1 : 0;
  const x = jqWrite(l, -1), y = jqWrite(r, -1); return x < y ? -1 : x > y ? 1 : 0;
}
/** select's test: a == != >= <= > < b in jq's order (jqCmp), or the truth of one filter. */
function jqCond(e: string, v: J): boolean {
  for (const op of ['==', '!=', '>=', '<=', '>', '<']) {
    const parts = splitOp(e, op); if (!parts) continue;
    const l = jqRun(parts[0].trim(), [v])[0] ?? null, r = jqRun(parts[1].trim(), [v])[0] ?? null;
    const cmp = jqCmp(l, r);
    return op === '==' ? cmp === 0 : op === '!=' ? cmp !== 0 : op === '>=' ? cmp >= 0 : op === '<=' ? cmp <= 0 : op === '>' ? cmp > 0 : cmp < 0;
  }
  return jqTrue(jqRun(e, [v])[0]);
}
builtin('jq', "jq [-r] [-c] 'filter' [file]", 'Picks from JSON: .a.b[0] .[] | a + b, keys length type values select( ) map( ) has( ); -r strings bare, -c on one line.', async (a, io, sh) => {
  // -rc is -r and -c
  a = a.flatMap(x => (/^-[rc]{2,}$/.test(x) ? [...x.slice(1)].map(c => `-${c}`) : [x]));
  const raw = drop(a, '-r', '--raw-output'), compact = drop(a, '-c', '--compact-output');
  const files = words(a);
  if (!files.length) { io.err("usage: jq [-r -c] '<filter>' [file]   e.g.  cat data.json | jq '.items[0].name'\n"); return 2; }
  const text = await readText(sh, files[1], io); if (text === null) return 1;
  const doc = parseJson(text.trim());
  if (!doc) { io.err("jq: the input isn't JSON\n"); return 2; }
  try {
    for (const v of jqRun(files[0].trim(), doc.v)) io.out((raw && typeof v === 'string' ? v : jqWrite(v, compact ? -1 : 0)) + '\n');
    return 0;
  } catch (e) {
    if (!(e instanceof JqError)) throw e;
    io.err(`jq: ${e.message}\n`); return 3;
  }
});

// ---------------------------------------------------------------- file
const crlf = (h: Uint8Array) => { for (let k = 1; k < h.length; k++) if (h[k] === 10 && h[k - 1] === 13) return ', with CRLF line terminators'; return ''; };
/** What a file is from its first bytes, as file(1) does with its magic numbers. `h` is the first 600 bytes. */
function magic(h: Uint8Array, size: number): string {
  const n = h.length;
  if (size === 0) return 'empty';
  const at0 = (s: string) => n >= s.length && [...s].every((ch, k) => h[k] === ch.charCodeAt(0));
  const ascii = (o: number, len: number) => String.fromCharCode(...h.subarray(o, o + len));
  const be = (o: number, len: number) => { let v = 0; for (let k = 0; k < len; k++) v = v * 256 + h[o + k]; return v; };
  const le16 = (o: number) => h[o] | (h[o + 1] << 8);
  const le32 = (o: number) => h[o] | (h[o + 1] << 8) | (h[o + 2] << 16) | (h[o + 3] << 24);
  if (at0('MZ')) {
    const pe = n > 0x40 ? le32(0x3c) : -1;
    if (pe > 0 && pe + 6 < n && h[pe] === 0x50 && h[pe + 1] === 0x45) {
      const mach = le16(pe + 4);
      return `PE32${mach === 0x8664 || mach === 0xaa64 ? '+' : ''} executable (Windows), ${mach === 0x8664 ? 'x86-64' : mach === 0xaa64 ? 'Aarch64' : mach === 0x14c ? 'Intel 80386' : 'machine 0x' + mach.toString(16)}`;
    }
    return 'MS-DOS executable';
  }
  if (at0('\x7fELF')) return `ELF ${h[4] === 2 ? '64' : '32'}-bit executable (Linux)`;
  if (at0('%PDF')) return 'PDF document' + (n > 8 ? ', version ' + ascii(5, 3) : '');
  if (at0('\x89PNG')) return n >= 24 ? `PNG image data, ${be(16, 4)} x ${be(20, 4)}` : 'PNG image data';
  if (n >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'JPEG image data';
  if (at0('GIF8')) return n >= 10 ? `GIF image data, ${le16(6)} x ${le16(8)}` : 'GIF image data';
  if (at0('BM') && n > 26) return `PC bitmap, ${le32(18)} x ${Math.abs(le32(22))}`;
  if (at0('PK\x03\x04')) { const body = ascii(0, n); return body.includes('word/') ? 'Microsoft Word 2007+' : body.includes('xl/') ? 'Microsoft Excel 2007+' : body.includes('ppt/') ? 'Microsoft PowerPoint 2007+' : 'Zip archive data'; }
  if (n >= 2 && h[0] === 0x1f && h[1] === 0x8b) return 'gzip compressed data';
  if (at0('7z\xbc\xaf')) return '7-zip archive data';
  if (at0('Rar!')) return 'RAR archive data';
  if (at0('SQLite format 3')) return 'SQLite 3.x database';
  if (at0('ID3') || (n >= 2 && h[0] === 0xff && (h[1] & 0xe0) === 0xe0)) return 'Audio file (MPEG layer III)';
  if (at0('RIFF') && n >= 12) { const k = ascii(8, 4); return k === 'WAVE' ? 'RIFF (little-endian) data, WAVE audio' : k === 'AVI ' ? 'RIFF (little-endian) data, AVI' : k === 'WEBP' ? 'RIFF (little-endian) data, Web/P image' : 'RIFF (little-endian) data'; }
  if (n >= 12 && ascii(4, 4) === 'ftyp') return 'ISO Media, MP4 / QuickTime';
  if (at0('\xd4\xc3\xb2\xa1') || at0('\xa1\xb2\xc3\xd4')) return 'pcap capture file';
  if (n >= 4 && h[0] === 0x0a && h[1] === 0x0d && h[2] === 0x0d && h[3] === 0x0a) return 'pcapng capture file';
  if (n >= 3 && h[0] === 0xef && h[1] === 0xbb && h[2] === 0xbf) return 'UTF-8 Unicode (with BOM) text' + crlf(h);
  if (n >= 2 && ((h[0] === 0xff && h[1] === 0xfe) || (h[0] === 0xfe && h[1] === 0xff))) return `Unicode text, UTF-16, ${h[0] === 0xff ? 'little' : 'big'}-endian text`;
  if (h.includes(0)) return 'data';
  const txt = new TextDecoder().decode(h).trimStart();
  const kind = txt.startsWith('<?xml') ? 'XML document'
    : /^<(!doctype html|html)/i.test(txt) ? 'HTML document'
    : txt.startsWith('#!') ? `script, ${txt.split('\n')[0].trim()}`
    // a file longer than the bytes looked at is cut off in the middle, so there it only has to start as JSON does
    : (txt.startsWith('{') || txt.startsWith('[')) && (parseJson(txt) || (size > n && /^[[{]\s*(["[{\]}]|-?\d|true\b|false\b|null\b)/.test(txt))) ? 'JSON data' : '';
  return (kind ? kind + ', ' : '') + (h.every(b => b < 128) ? 'ASCII text' : 'UTF-8 Unicode text') + crlf(h);
}
builtin('file', 'file name…', 'What a file is, from its first bytes: PDF document, PNG image, Zip archive, ASCII text…', async (a, io, sh) => {
  const files = words(a);
  if (!files.length) { io.err('usage: file <name>...\n'); return 1; }
  let ex = 0;
  for (const f of files) {
    const p = sh.path(f);
    if (await sh.fs.isDir(p)) { io.out(`${f}: directory\n`); continue; }
    let b = await rawBytes(sh, p);
    if (!b && !ownBytes(p)) { const t = await sh.fs.read(p); b = t === null ? null : utf8(t); }
    if (!b) { io.out(`${f}: cannot open (${ownBytes(p) && await sh.fs.info(p) ? 'its bytes could not be read' : 'No such file or directory'})\n`); ex = 1; continue; }
    io.out(`${f}: ${magic(b.subarray(0, 600), b.length)}\n`);
  }
  return ex;
});
