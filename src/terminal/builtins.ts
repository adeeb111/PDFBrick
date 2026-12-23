// The Terminal's commands, AdeeboShell's text tools brought over: files and folders (ls cd pwd cat mkdir touch rm cp mv
// find tree stat du), text (echo printf head tail sort uniq cut tr rev nl wc grep sed awk paste column fold diff comm
// join tee xargs seq shuf), checks (test [ ] true false), the shell's own (export set unset env alias type which
// history source read exit return break continue sleep date time) and hashes (sha256sum sha1sum md5sum base64).
// Each reads its files, or what is piped in, and writes to its output; nothing touches a page or the app.
import { builtin, HELP, BUILTINS, CHECKS, Exit, Flow, ShError, arith, intOf, globRe, timeTaken, type Io, type Shell } from './sh';
import { runAwk, parseAwk, sprintf } from './awk';
import { fileBytes } from './more';
import { posixRe } from './parse';

// Windows line ends (\r\n) are line ends: no tool sees a stray \r at the end of a line
const lines = (t: string) => { const a = t.split(/\r?\n/); if (a[a.length - 1] === '') a.pop(); return a; };
/** A basic (grep, sed) pattern as a JavaScript one: in a basic pattern ( ) { } | + ? are plain characters and \( \) …
 *  are the operators, the other way round from JavaScript. Bracket lists are left as they are. */
export function bre(p: string): string {
  let out = '', inBr = false;
  // where a ^ is the start of the line (and a * a plain star): at the start, after \( and after \|; a $ is the end only
  // at the end, before \) and before \|. Anywhere else they are plain characters (grep 'a^b', grep 'cost$5')
  const opening = (i: number) => i === 0 || /\\[(|]$/.test(p.slice(0, i)) || (i === 1 && p[0] === '^');
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (!inBr && ch === '^' && !(i === 0 || /\\[(|]$/.test(p.slice(0, i)))) { out += '\\^'; continue; }
    if (!inBr && ch === '$' && !(i === p.length - 1 || /^\\[)|]/.test(p.slice(i + 1)))) { out += '\\$'; continue; }
    if (!inBr && ch === '*' && opening(i)) { out += '\\*'; continue; }
    if (inBr) { out += ch; if (ch === ']' && p[i - 1] !== '[' && !(p[i - 1] === '^' && p[i - 2] === '[')) inBr = false; continue; }
    if (ch === '[') { inBr = true; out += ch; continue; }
    if (ch === '\\' && i + 1 < p.length) { const n = p[++i]; out += '(){}|+?'.includes(n) ? n : `\\${n}`; continue; }
    out += '(){}|+?'.includes(ch) ? `\\${ch}` : ch;
  }
  return out;
}
const join = (a: string[]) => (a.length ? a.join('\n') + '\n' : '');
/** Options a command was given and does not have here are said, and nothing is done: passed over quietly, the answer
 *  would look right and be another one (grep --exclude, uniq -D). */
const only = (cmd: string, f: Map<string, string>, known: string) => { const k = known.split(' '); for (const o of f.keys()) if (!(o.length === 1 ? k[0].includes(o) : k.includes(o, 1))) throw new ShError(`${cmd}: ${o.length === 1 ? '-' : '--'}${o} is not an option it has here (help ${cmd} lists them)`); };
/** Which of -f, -i and -n was given last (the last one counts): what to do with a file that is already there. */
const clobber = (a: string[]) => { const end = a.indexOf('--'), w = (end < 0 ? a : a.slice(0, end)).map(x => ({ '--force': '-f', '--interactive': '-i', '--no-clobber': '-n' }[x] ?? x)).filter(x => /^-[a-zA-Z]+$/.test(x)).join('').replace(/[^finI]/g, ''); return w.slice(-1); };
const isThere = async (sh: Shell, p: string) => (await sh.fs.isDir(p)) || (await sh.fs.read(p)) !== null;

/** Flags and the words left: -abc is a, b and c; -n 5 and -n5 take a value when the flag is in `withValue`. */
// long flags that take the next word as their value (--output-delimiter , as well as --output-delimiter=,)
const LONG_VALUE = new Set(['output-delimiter']);
function opts(args: string[], withValue = '', long: Record<string, string> = {}, many = ''): { f: Map<string, string>; rest: string[] } {
  const f = new Map<string, string>(), rest: string[] = [];
  /* a one-letter flag in `many` given again adds its value on a line of its own (sed -e 1d -e 2d, grep -e a -e b);
     any other flag given again takes the last value */
  const put = (k: string, v: string) => { f.set(k, k.length === 1 && many.includes(k) && f.has(k) ? `${f.get(k)}\n${v}` : v); };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    /* (--name=value: the value is everything after the first =, so --expression=s/a=b/c/ keeps its own =) */
    if (a.startsWith('--') && a.length > 2) { const eq = a.indexOf('='), k = eq < 0 ? a.slice(2) : a.slice(2, eq), v = eq < 0 ? undefined : a.slice(eq + 1); const key = long[k] ?? k; put(key, v ?? ((withValue.includes(key) && key.length === 1) || LONG_VALUE.has(key) ? args[++i] ?? '' : '1')); continue; }
    if (a.startsWith('-') && a.length > 1 && !/^-\d/.test(a)) {
      for (let k = 1; k < a.length; k++) {
        const c = a[k];
        // a flag that takes a value and is given none (grep -e at the end) is an error, not an empty value
        if (withValue.includes(c)) { if (k + 1 >= a.length && i + 1 >= args.length) throw new ShError(`-${c} needs a value`); put(c, a.slice(k + 1) || args[++i] || ''); break; }
        put(c, '1');
      }
      continue;
    }
    if (/^-\d+$/.test(a) && withValue.includes('n')) { put('n', a.slice(1)); continue; }
    rest.push(a);
  }
  return { f, rest };
}
/** The options each command has: those that take a value (v), all of them (known: the letters, then the long ones that
 *  have none), the long names, and those that may be given again. An option not listed is refused, before a line runs. */
const SPEC: Record<string, { v?: string; known: string; long?: Record<string, string>; many?: string }> = {
  mkdir: { known: 'pv', long: { parents: 'p', verbose: 'v' } },
  touch: { known: 'c', long: { 'no-create': 'c' } },
  rm: { known: 'rRfiIv', long: { recursive: 'r', force: 'f', interactive: 'i', verbose: 'v' } },
  rmdir: { known: 'v', long: { verbose: 'v' } },
  cp: { known: 'nifrRapv', long: { 'no-clobber': 'n', interactive: 'i', force: 'f', recursive: 'r', archive: 'a', preserve: 'p', verbose: 'v' } },
  mv: { known: 'nifv', long: { 'no-clobber': 'n', interactive: 'i', force: 'f', verbose: 'v' } },
  cat: { v: 'p', known: 'npu', long: { number: 'n' } },
  wc: { known: 'lwcm', long: { lines: 'l', words: 'w', bytes: 'c', chars: 'm' } },
  grep: { v: 'ABCefm', known: 'ivnclowxEFrRhHLPemABCqsyaIG color colour line-buffered', many: 'e', long: { 'ignore-case': 'i', 'invert-match': 'v', 'line-number': 'n', count: 'c', 'files-with-matches': 'l', 'only-matching': 'o', 'word-regexp': 'w', 'line-regexp': 'x', 'extended-regexp': 'E', 'fixed-strings': 'F', recursive: 'r', 'no-filename': 'h', 'with-filename': 'H', 'files-without-match': 'L', 'perl-regexp': 'P', regexp: 'e', 'max-count': 'm', quiet: 'q', silent: 'q', 'no-messages': 's', text: 'a', 'basic-regexp': 'G' } },
  sed: { v: 'e', known: 'nErieus', many: 'e', long: { quiet: 'n', silent: 'n', 'regexp-extended': 'E', 'in-place': 'i', expression: 'e', separate: 's' } },
  awk: { v: 'Fvf', known: 'Fvf', many: 'f', long: { 'field-separator': 'F', assign: 'v', file: 'f' } },
  sort: { v: 'kto', known: 'ktogbcCfnrusmhV', many: 'k', long: { key: 'k', 'field-separator': 't', 'general-numeric-sort': 'g', 'ignore-leading-blanks': 'b', check: 'c', 'ignore-case': 'f', 'numeric-sort': 'n', reverse: 'r', unique: 'u', stable: 's', 'human-numeric-sort': 'h', 'version-sort': 'V', output: 'o', merge: 'm' } },
  uniq: { v: 'fsw', known: 'cduifsw', long: { count: 'c', repeated: 'd', unique: 'u', 'ignore-case': 'i', 'skip-fields': 'f', 'skip-chars': 's', 'check-chars': 'w' } },
  cut: { v: 'dfcb', known: 'dfcbsn complement output-delimiter', long: { delimiter: 'd', fields: 'f', characters: 'c', bytes: 'b', 'only-delimited': 's' } },
  tr: { known: 'dscC', long: { delete: 'd', 'squeeze-repeats': 's', complement: 'c' } },
  tee: { known: 'ai', long: { append: 'a', 'ignore-interrupts': 'i' } },
  shuf: { v: 'no', known: 'no', long: { 'head-count': 'n', output: 'o' } },
  paste: { v: 'd', known: 'ds', long: { delimiters: 'd', serial: 's' } },
  column: { v: 's', known: 'ts', long: { table: 't', separator: 's' } },
  fold: { v: 'w', known: 'wsb', long: { width: 'w', spaces: 's', bytes: 'b' } },
  diff: { known: 'u', long: { unified: 'u' } },
  base64: { v: 'w', known: 'dw', long: { decode: 'd', wrap: 'w' } },
  ...Object.fromEntries(['sha256sum', 'sha1sum', 'sha512sum', 'md5sum'].map(n => [n, { known: 'bt', long: { binary: 'b', text: 't' } }])),
};
SPEC.gawk = SPEC.awk;
const take = (cmd: string, a: string[]) => { const s = SPEC[cmd], r = opts(a, s.v, s.long, s.many); only(cmd, r.f, s.known); return r; };
/** Stands for a word that only running the line can tell ($x), when a line is looked through first. */
const UNKNOWN = '\uE000';
for (const cmd of Object.keys(SPEC)) CHECKS[cmd] = words => { take(cmd, words.map(w => w ?? UNKNOWN)); };
CHECKS.sed = words => { sedArgs(words.map(w => w ?? UNKNOWN)); };
CHECKS.awk = CHECKS.gawk = words => { const { f, rest } = take('awk', words.map(w => w ?? UNKNOWN)); if (!f.has('f') && rest[0] && !rest[0].includes(UNKNOWN)) parseAwk(rest[0]); };
CHECKS.set = words => { setFlags(words.map(w => w ?? UNKNOWN)); };
/** The options of set (and of sh): -e, -u, -C, -o NAME and + for off. Throws on one that is not known here: a script that
 *  asks for it counts on it. */
function setFlags(a: string[]): { on: Partial<Shell['on']>; rest: string[]; args?: string[] } {
  const NAMES: Record<string, keyof Shell['on']> = { e: 'e', u: 'u', C: 'C', errexit: 'e', nounset: 'u', noclobber: 'C', pipefail: 'pipefail' }, on: Partial<Shell['on']> = {}, rest: string[] = [];
  const put = (n: string, shown: string, v: boolean) => { const k = NAMES[n]; if (!k) throw new ShError(`stopped: ${shown} is not known here, only -e, -u, -C and -o pipefail are: leave it out`); on[k] = v; };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--') return { on, rest, args: a.slice(i + 1) };
    if (!/^[-+]./.test(a[i])) { rest.push(a[i]); continue; }
    for (const c of a[i].slice(1)) if (c === 'o') { const n = a[++i] ?? ''; put(n.length > 1 ? n : '', `set -o ${n}`, a[i - 1][0] === '-'); break; } else put(c, `set ${a[i][0]}${c}`, a[i][0] === '-');
  }
  return { on, rest };
}
const UNARY = 'aefdsrwxznvLh', PAIRS = ['=', '==', '!=', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '-nt', '-ot', '-ef', '<', '>', '=~'];
const noTest = (x: string) => new ShError(`stopped: ${x} is not a test known here (help test lists them)`);
/* a test that is not known was a no, and what stands after || ran */
for (const cmd of ['test', '[', '[[']) CHECKS[cmd] = words => {
  const a = cmd === 'test' ? words : words.slice(0, -1), end = words[words.length - 1];
  if (cmd !== 'test' && end !== null && end !== (cmd === '[' ? ']' : ']]')) throw new ShError(`a ${cmd} is not closed with ${cmd === '[' ? ']' : ']]'}`);
  a.forEach((x, i) => {
    if (x === null || (i && !['!', '(', '-a', '-o', '&&', '||'].includes(a[i - 1] ?? '')) || a[i + 1] === undefined) return;
    const y = a[i + 1];
    if (y !== null && PAIRS.includes(y)) return;
    if (/^-[a-zA-Z]$/.test(x) && !UNARY.includes(x[1]) && y !== null) throw noTest(x);
    if (!/^-|^[!(]$/.test(x) && y !== null && /^-[a-zA-Z]{2,}$/.test(y) && a[i + 2] !== undefined) throw noTest(y);
  });
};
/** The text of the named files, or what was piped in (or an error per missing file: sh.faults counts them, and the
 *  command then ends with 1, even if it read the others). */
async function inputs(sh: Shell, files: string[], io: Io): Promise<{ name: string; text: string }[] | null> {
  if (!files.length || (files.length === 1 && files[0] === '-')) {
    if (io.stdin === null) return null;
    return [{ name: '(standard input)', text: io.stdin }];
  }
  const out: { name: string; text: string }[] = [];
  for (const f of files) {
    if (f === '-') { out.push({ name: '(standard input)', text: io.stdin ?? '' }); continue; }
    const p = await sh.at(f);
    if (await sh.fs.isDir(p)) { io.err(`${f}: is a folder\n`); sh.faults++; continue; }
    const t = await sh.fs.read(p);
    if (t === null) { io.err(`${f || "''"}: ${p || /No such/.test(sh.wrong) ? 'no such file' : sh.wrong}\n`); sh.faults++; continue; }
    out.push({ name: f, text: t });
  }
  return out;
}
/** A write that was not made, said with its reason (read-only, ~ full, the computer would not keep it). */
const notWritten = (sh: Shell, shown: string, p: string) => `${shown || "''"}: not written: ${!p ? sh.wrong : sh.fs.whyNot?.(p) ?? 'read-only here (your own folder is ~)'}\n`;
/** A file's time in the local time zone, as ls -l and stat show it (date shows local time too). */
const localTime = (t: number, secs = false) => { const d = new Date(t), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}${secs ? `:${p(d.getSeconds())}` : ''}`; };
const need = (x: unknown, what: string) => { if (!x) throw new ShError(what); };
/** A whole number given with an option; anything else is a mistake, said. */
const whole = (v: string, opt: string) => { if (!/^[+-]?\d+$/.test(v)) throw new ShError(`-${opt} takes a whole number, not "${v}"`); return Number(v); };
const noInput = 'give a file, or pipe something in (for example: cat notes.txt | sort)';

// ---------------------------------------------------------------- shell's own
builtin('echo', 'echo [-n] [-e] words', 'Writes the words.', (a, io) => {
  // -E (the default) turns -e off again
  let n = false, e = false; while (/^-[neE]+$/.test(a[0] ?? '')) { for (const ch of a[0].slice(1)) { if (ch === 'n') n = true; else e = ch === 'e'; } a = a.slice(1); }
  let s = a.join(' ');
  if (e) s = unescape(s);
  io.out(s + (n ? '' : '\n')); return 0;
});
const unescape = (s: string, octal = false) => s.replace(octal ? /\\(n|t|r|\\|e|a|b|f|v|0[0-7]{0,3}|[1-7][0-7]{0,2}|x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8})/g : /\\(n|t|r|\\|e|a|b|f|v|0[0-7]{0,3}|x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8})/g, (_m, c: string) => /^u|^U/.test(c) ? (parseInt(c.slice(1), 16) <= 0x10ffff ? String.fromCodePoint(parseInt(c.slice(1), 16)) : '\uFFFD') : c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c === '\\' ? '\\' : c === 'e' ? '\x1b' : c === 'a' ? '\x07' : c === 'b' ? '\b' : c === 'f' ? '\f' : c === 'v' ? '\v' : c[0] === 'x' ? String.fromCharCode(parseInt(c.slice(1), 16)) : String.fromCharCode(parseInt(c, 8)));
builtin('printf', 'printf format [args]', 'Writes formatted text: %s %d %5.2f %x, \\n for a new line. -v NAME puts it in a variable.', (a, io, sh) => {
  /* -v NAME: into the variable, nothing written */
  let into: string | undefined, kept = '';
  if (/^-v/.test(a[0] ?? '')) { into = a[0].slice(2) || a[1]; a = a.slice(a[0].length > 2 ? 1 : 2); need(/^[A-Za-z_]\w*$/.test(into ?? ''), 'printf -v takes a variable\'s name'); }
  if (a[0] === '--') a = a.slice(1);
  need(a.length, 'give a format, for example printf "%s=%d\\n" a 1');
  /* (each turn of the format takes the arguments its parts ask for, a width given as * among them; %% asks for none) */
  const fmt = unescape(a[0], true), rest = a.slice(1), per = (fmt.replace(/%%/g, '').match(/%[-+ 0#]*(?:\*|\d+)?(?:\.(?:\*|\d+))?[a-zA-Z]/g) ?? []).reduce((n, x) => n + 1 + (x.match(/\*/g) ?? []).length, 0);
  let k = 0;
  do { const s = sprintf(fmt, rest.slice(k, k + per), true); if (into) kept += s; else io.out(s); k += per; } while (per && k < rest.length);
  if (into) sh.vars.set(into, kept);
  /* (a word given for a number is written as 0, as in bash, and said) */
  const odd = notNumbers(fmt, rest); for (const x of odd) io.err(`printf: ${x}: a number is needed\n`);
  return odd.length ? 1 : 0;
});
/** The arguments printf was given for a number that are none. */
function notNumbers(fmt: string, rest: string[]): string[] {
  const kinds = [...fmt.matchAll(/%[-+ 0#]*(\*|\d+)?(?:\.(\*|\d+))?([a-zA-Z%])/g)].filter(m => m[3] !== '%').flatMap(m => [...(m[1] === '*' ? ['d'] : []), ...(m[2] === '*' ? ['d'] : []), m[3]]);
  return !kinds.length ? [] : rest.filter((x, k) => { const c = kinds[k % kinds.length]; return x !== '' && !/^['"]/.test(x) && ('diouxX'.includes(c) ? !/^\s*[-+]?(\d+|0[xX][\da-fA-F]+)$/.test(x) : 'eEfFgG'.includes(c) && !Number.isFinite(Number(x)) && !/^[-+]?(inf(inity)?|nan)$/i.test(x)); });
}
builtin('true', 'true', 'Succeeds.', () => 0);
builtin('false', 'false', 'Fails.', () => 1);
builtin(':', ':', 'Does nothing, and succeeds.', () => 0);
builtin('exit', 'exit [n]', 'Ends the script (or this line) with a code.', (a, io, sh) => {
  if (a.length > 1) { io.err('exit: takes one number\n'); return 1; }
  if (a[0] !== undefined && !/^[-+]?\d+$/.test(a[0])) { io.err(`exit: ${a[0]}: a whole number is needed\n`); throw new Exit(2); }
  /* (on its own: the code of the command before it; 0 to 255, as every exit code) */
  throw new Exit((a[0] === undefined ? sh.last : Number(a[0])) & 255);
});
builtin('return', 'return [n]', 'Leaves a function.', (a, _io, sh) => { throw new Flow('return', 1, Number(a[0] ?? sh.last)); });
builtin('break', 'break [n]', 'Leaves a loop.', a => { throw new Flow('break', Number(a[0] ?? 1)); });
builtin('continue', 'continue [n]', 'Goes on to the loop\'s next turn.', a => { throw new Flow('continue', Number(a[0] ?? 1)); });
const setVars = (exp: boolean) => async (a: string[], io: Io, sh: Shell) => {
  if (!exp) {
    const s = setFlags(a); Object.assign(sh.on, s.on);
    // set -- a b c: the arguments ($1 $2 … $# "$@") are these words, as in sh (set -- alone clears them)
    if (s.args) sh.args = s.args;
    if (a.length && !s.rest.length) return 0;
    a = s.rest;
  }
  // bare export (and export -p) lists only what is exported; bare set lists every variable
  if (exp && a.every(x => x === '-p')) { io.out([...sh.vars].filter(([k]) => sh.exported.has(k)).sort().map(([k, v]) => `export ${k}=${quote(v)}`).join('\n') + '\n'); return 0; }
  if (!a.length) { io.out([...sh.vars].sort().map(([k, v]) => `${k}=${quote(v)}`).join('\n') + '\n'); return 0; }
  for (const x of a) {
    if (x.startsWith('-')) continue;
    const m = /^([A-Za-z_]\w*)(=(.*))?$/s.exec(x); if (!m) { io.err(`${x}: not a name\n`); return 1; } if (m[2]) sh.vars.set(m[1], m[3]); sh.exported.add(m[1]);
  }
  return 0;
};
builtin('export', 'export NAME=value', 'Sets a variable and passes it on; with nothing, lists what is passed on.', setVars(true));
builtin('set', 'set [-e] [-u] [-C] [-o pipefail] [NAME=value]', 'Sets a variable; with nothing, lists them all. -e: a command that fails ends the script; -u: so does a variable never set; -C: > does not replace a file.', setVars(false));
builtin(['local', 'declare', 'typeset'], 'local NAME[=value]', 'In a function: a variable of its own, given back as it was when the function ends.', (a, io, sh) => {
  const scope = sh.locals[sh.locals.length - 1];
  for (const x of a) {
    if (x.startsWith('-')) continue;
    const m = /^([A-Za-z_]\w*)(=(.*))?$/s.exec(x); if (!m) { io.err(`${x}: not a name\n`); return 1; }
    if (scope && !scope.has(m[1])) scope.set(m[1], sh.vars.get(m[1]));
    sh.vars.set(m[1], m[2] ? m[3] : scope ? '' : sh.vars.get(m[1]) ?? '');
  }
  return 0;
});
builtin('shift', 'shift [n]', 'Drops the first argument ($1), or the first n: $2 becomes $1.', (a, _io, sh) => {
  const n = a[0] === undefined ? 1 : whole(a[0], 'n');
  // more than there are: nothing is dropped, and it fails (as sh's shift)
  if (n < 0 || n > sh.args.length) return 1;
  sh.args = sh.args.slice(n); return 0;
});
builtin('unset', 'unset NAME', 'Forgets a variable or function.', (a, _io, sh) => { for (const x of a.filter(z => !z.startsWith('-'))) { sh.vars.delete(x); sh.funcs.delete(x); } return 0; });
builtin(['env', 'printenv'], 'env', 'Lists the variables.', (a, io, sh) => { if (a[0]) { const v = sh.vars.get(a[0]); if (v === undefined) return 1; io.out(v + '\n'); return 0; } io.out([...sh.vars].filter(([k]) => sh.exported.has(k)).sort().map(([k, v]) => `${k}=${v}`).join('\n') + '\n'); return 0; });
builtin('alias', 'alias name=\'command\'', 'Makes a short name for a command.', (a, io, sh) => {
  if (!a.length) { io.out([...sh.aliases].map(([k, v]) => `alias ${k}=${quote(v)}`).join('\n') + '\n'); return 0; }
  for (const x of a) { const i = x.indexOf('='); if (i < 0) { const v = sh.aliases.get(x); if (v === undefined) { io.err(`${x}: no such alias\n`); return 1; } io.out(`alias ${x}=${quote(v)}\n`); } else sh.aliases.set(x.slice(0, i), x.slice(i + 1)); }
  return 0;
});
builtin('unalias', 'unalias name', 'Forgets an alias.', (a, _io, sh) => { for (const x of a) sh.aliases.delete(x); return 0; });
builtin(['type', 'which', 'command'], 'type name', 'Says what a name is: a command, function or alias.', (a, io, sh) => {
  let r = 0;
  for (const n of a.filter(x => !x.startsWith('-'))) {
    if (sh.aliases.has(n)) io.out(`${n} is an alias for ${sh.aliases.get(n)}\n`);
    else if (sh.funcs.has(n)) io.out(`${n} is a function\n`);
    else if (BUILTINS[n] || sh.app[n]) io.out(`${n} is a PDFBrick command\n`);
    else { io.err(`${n}: not found\n`); r = 1; }
  }
  return r;
});
builtin('read', 'read [-r] NAME…', 'Reads a line of piped input into variables (a\\ b is one word; -r keeps backslashes as they are).', (a, io, sh) => {
  // each read takes the next line of what is fed in (while read x; do …; done < file), and fails at the end
  const raw = a.includes('-r'), names = a.filter(x => !x.startsWith('-'));
  let src = io.feed ? io.feed.rest : io.stdin ?? '';
  if (!src) return 1;
  const take = () => { const nl = src.indexOf('\n'), l = (nl < 0 ? src : src.slice(0, nl)).replace(/\r$/, ''); src = nl < 0 ? '' : src.slice(nl + 1); return l; };
  let line = take();
  // without -r, as sh's read: a backslash at the end joins the next line, and one before a character keeps that
  // character as it is (an escaped space does not split words)
  while (!raw && /(^|[^\\])(\\\\)*\\$/.test(line) && src) line = line.slice(0, -1) + take();
  if (io.feed) io.feed.rest = src;
  const ch: { c: string; lit: boolean }[] = [];
  for (let k = 0; k < line.length; k++) { if (!raw && line[k] === '\\') { if (k + 1 < line.length) ch.push({ c: line[++k], lit: true }); continue; } ch.push({ c: line[k], lit: false }); }
  /* (parted by IFS: its spaces run together, any other sign of it ends one word, an empty one too) */
  const ifs = sh.vars.get('IFS') ?? ' \t\n', cut = (k: number) => k < ch.length && !ch[k].lit && ifs.includes(ch[k].c), blank = (k: number) => cut(k) && ' \t\n'.includes(ch[k].c);
  const word = (k: number) => { let end = k; while (end < ch.length && !cut(end)) end++; let next = end; while (blank(next)) next++; if (cut(next)) { next++; while (blank(next)) next++; } return { end, next }; };
  const all = names.length ? names : ['REPLY'];
  let k = 0;
  all.forEach((n, i) => {
    while (blank(k)) k++;
    let { end, next } = word(k);
    // the last name takes the rest of the line
    if (i === all.length - 1 && next < ch.length) { end = next = ch.length; while (end > k && blank(end - 1)) end--; }
    sh.vars.set(n, ch.slice(k, end).map(x => x.c).join('')); k = next;
  });
  return 0;
});
builtin(['source', '.'], 'source file', 'Runs the commands in a file.', async (a, io, sh) => {
  need(a[0], 'say which file'); const t = await sh.fs.read(await sh.at(a[0])); if (t === null) throw new ShError(`${a[0]}: no such file`);
  const saved = sh.args; sh.args = a.slice(1);
  try { return await sh.run(t, io, true); } finally { sh.args = saved; }
});
builtin(['sh', 'bash'], 'sh script [args]', 'Runs a script file, or the commands after -c.', async (a, io, sh) => {
  /* sh -eu script: the same options as set */
  const flags: string[] = []; let c = false, k = 0;
  for (; /^[-+]\w+$/.test(a[k] ?? ''); k++) { const x = a[k].replace('c', () => { c = true; return ''; }); if (x.length > 1) flags.push(x); if (x.endsWith('o')) flags.push(a[++k] ?? ''); }
  const { on } = setFlags(flags), rest = a.slice(k);
  if (c) { need(rest[0], 'give the commands after -c'); return sh.child(rest[0], rest.slice(2), rest[1] ?? 'sh', on, io); }   /* (the first word after them is $0, as in bash) */
  need(rest[0], 'say which script'); const t = await sh.fs.read(await sh.at(rest[0])); if (t === null) throw new ShError(`${rest[0]}: no such file`);
  return sh.child(t, rest.slice(1), rest[0], on, io);
});
builtin('history', 'history [n]', 'Commands typed before.', (a, io, sh) => { if (a[0] !== undefined && !/^\d+$/.test(a[0])) throw new ShError('history takes how many to show, a whole number: history 20'); const n = Number(a[0] ?? 50); if (!n) return 0; io.out(sh.history.slice(-n).map((h, i, arr) => `${String(sh.history.length - arr.length + i + 1).padStart(5)}  ${h}`).join('\n') + '\n'); return 0; });
builtin('sleep', 'sleep seconds', 'Waits (up to 30 s; Ctrl+C stops it): sleep 2, sleep 0.5, sleep 1m.', async (a, _io, sh) => {
  const m = /^(\d+(?:\.\d*)?|\.\d+)([smh]?)$/.exec(a[0] ?? '1');
  if (!m) throw new ShError('sleep takes a time, like sleep 2, sleep 0.5 or sleep 1m');
  const ms = Math.min(30, Number(m[1]) * (m[2] === 'm' ? 60 : m[2] === 'h' ? 3600 : 1)) * 1000, end = Date.now() + ms;
  while (Date.now() < end) { sh.tick(); await new Promise(r => setTimeout(r, Math.min(100, end - Date.now()))); }
  return 0;
});
builtin('date', 'date [+format] [-u]', 'Today\'s date and time; +%Y-%m-%d %H:%M:%S picks the parts.', (a, io) => {
  const no = a.find(x => !/^(\+|-u$|--utc$)/.test(x)); if (no !== undefined) throw new ShError(`${no} is not known here: it shows today's date only, with -u and +format`);
  const utc = a.includes('-u') || a.includes('--utc'), f = a.find(x => x.startsWith('+')), d = new Date();
  const g = (k: 'FullYear' | 'Month' | 'Date' | 'Hours' | 'Minutes' | 'Seconds' | 'Day') => (d[`get${utc ? 'UTC' : ''}${k}` as 'getFullYear'])();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = f ? f.slice(1) : '%a %b %d %H:%M:%S %Y';
  io.out(fmt.replace(/%([YmdHMSaAbBjsFTyeZ%])/g, (_m, c: string) => ({ Y: String(g('FullYear')), y: p(g('FullYear') % 100), m: p(g('Month') + 1), d: p(g('Date')), e: String(g('Date')).padStart(2), H: p(g('Hours')), M: p(g('Minutes')), S: p(g('Seconds')), a: days[g('Day')], A: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][g('Day')], b: months[g('Month')], B: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][g('Month')], j: p(Math.floor((Date.UTC(g('FullYear'), g('Month'), g('Date')) - Date.UTC(g('FullYear'), 0, 0)) / 864e5), 3), s: String(Math.floor(d.getTime() / 1000)), F: `${g('FullYear')}-${p(g('Month') + 1)}-${p(g('Date'))}`, T: `${p(g('Hours'))}:${p(g('Minutes'))}:${p(g('Seconds'))}`, Z: utc ? 'UTC' : Intl.DateTimeFormat().resolvedOptions().timeZone, '%': '%' } as Record<string, string>)[c]) + '\n');
  return 0;
});
builtin('time', 'time [-p] command', 'Runs a command (or a pipeline) and says how long it took.', async (a, io, sh) => { const posix = a[0] === '-p'; if (posix) a = a.slice(1); need(a[0], 'say which command to time, for example: time grep -r total'); const t = performance.now(); const r = await sh.call(a[0], a.slice(1), io); io.err(timeTaken(performance.now() - t, posix)); return r; });
builtin(['whoami', 'id'], 'whoami', 'You.', (_a, io, sh) => { io.out((sh.vars.get('USER') ?? 'you') + '\n'); return 0; });
builtin('hostname', 'hostname', 'This computer, as PDFBrick calls it.', (_a, io) => { io.out('pdfbrick\n'); return 0; });
builtin('uname', 'uname [-a]', 'What this is.', (a, io) => { io.out(a.includes('-a') ? `PDFBrick ${typeof navigator !== 'undefined' ? navigator.platform : ''} shell\n` : 'PDFBrick\n'); return 0; });
builtin('test', 'test expression  (or [ expression ])', 'Checks: -f file, -d folder, -e there, -s not empty, -z and -n text, a = b, n -lt m, a -nt b (newer), a -ot b, a -ef b (the same file) … ; use with if and &&.', (a, io, sh) => testCode('test', a, io, sh));
builtin('[', '[ expression ]', 'Same as test.', (a, io, sh) => { if (a[a.length - 1] !== ']') throw new ShError('a [ is not closed with ]'); return testCode('[', a.slice(0, -1), io, sh); });
builtin('[[', '[[ expression ]]', 'Same as test, with && and || inside, and == with patterns.', (a, io, sh) => { if (a[a.length - 1] !== ']]') throw new ShError('a [[ is not closed with ]]'); return testCode('[[', a.slice(0, -1), io, sh, true); });
/** 0 for yes, 1 for no, 2 (and why) for a test that cannot be made. */
async function testCode(name: string, a: string[], io: Io, sh: Shell, ext = false): Promise<number> {
  try { return await testExpr(a, sh, ext); }
  catch (e) { if (/^stopped/.test((e as Error).message)) throw e; io.err(`${name}: ${(e as Error).message}\n`); return 2; }
}
async function testExpr(a: string[], sh: Shell, ext = false): Promise<number> {
  let i = 0;
  const prim = async (): Promise<boolean> => {
    if (a[i] === '!') { i++; return !(await prim()); }
    if (a[i] === '(' && a.length > 1) { i++; const v = await or(); if (a[i++] !== ')') throw new ShError('a ( is not closed'); return v; }
    const x = a[i], y = a[i + 1], z = a[i + 2];
    if (y !== undefined && PAIRS.includes(y) && z !== undefined) {
      i += 3;
      const n = (s: string) => { if (!/^\s*-?\d+\s*$/.test(s)) throw new ShError(`${s}: a whole number is needed`); return Number(s); };
      switch (y) {
        case '=': case '==': return ext ? globRe(z).test(x) : x === z;
        case '!=': return ext ? !globRe(z).test(x) : x !== z;
        case '-eq': return n(x) === n(z); case '-ne': return n(x) !== n(z); case '-lt': return n(x) < n(z); case '-le': return n(x) <= n(z); case '-gt': return n(x) > n(z); case '-ge': return n(x) >= n(z);
        case '<': return x < z; case '>': return x > z;
        case '-nt': case '-ot': case '-ef': {
          /* (a file that is there is newer than one that is not, as in bash) */
          const p = await sh.at(x), q = await sh.at(z), f = p ? await sh.fs.info(p) : null, g = q ? await sh.fs.info(q) : null;
          return y === '-ef' ? !!f && p === q : y === '-nt' ? !!f && (!g || f.time > g.time) : !!g && (!f || f.time < g.time);
        }
        case '=~': { const m = new RegExp(posixRe(z)).exec(x); return !!m; }
      }
    }
    if (/^-[a-zA-Z]$/.test(x ?? '') && y !== undefined) {
      i += 2; const p = await sh.at(y), dir = !!p && await sh.fs.isDir(p), file = !!p && !dir && (await sh.fs.info(p)) !== null;
      switch (x) {
        case '-z': return y === ''; case '-n': return y !== '';
        case '-e': case '-a': return dir || file;
        case '-f': return file;
        case '-d': return dir;
        case '-s': return dir || (file && (await sh.fs.info(p))!.size > 0);
        case '-r': return dir || file;
        case '-w': return (dir || file) && /^\/home(\/|$)/.test(p);
        /* (folders can be gone into; no file here is a program, and there are no links) */
        case '-x': return dir;
        case '-L': case '-h': return false;
        case '-v': return sh.vars.has(y);
      }
      throw noTest(x);
    }
    if (y !== undefined && z !== undefined && /^-[a-zA-Z]{2,}$/.test(y)) throw noTest(y);
    i++; return (x ?? '') !== '';
  };
  const and = async (): Promise<boolean> => { let v = await prim(); while (a[i] === '-a' || (ext && a[i] === '&&')) { i++; const w = await prim(); v = v && w; } return v; };
  const or = async (): Promise<boolean> => { let v = await and(); while (a[i] === '-o' || (ext && a[i] === '||')) { i++; const w = await and(); v = v || w; } return v; };
  if (!a.length) return 1;
  const v = await or();
  // a word left over (test a = b extra) is a mistake, not a pass
  if (i < a.length) throw new ShError(`too many arguments ("${a[i]}" is left over)`);
  return v ? 0 : 1;
}
builtin('let', 'let "x = x + 1"', 'Works out arithmetic and sets variables.', async (a, _io, sh) => { let v = 0n; for (const e of a) v = await sh.arith(e); return v ? 0 : 1; });
builtin('expr', 'expr 1 + 2', 'Works out a sum (spaces between the parts).', (a, io, sh) => {
  const v = arith(a.map(x => (x === '\\*' ? '*' : x)).join(' '), n => intOf(sh.vars.get(n)), () => undefined);
  io.out(`${v}\n`); return v ? 0 : 1;
});

// ---------------------------------------------------------------- files and folders
builtin('pwd', 'pwd', 'The folder you are in.', (_a, io, sh) => { io.out(sh.cwd + '\n'); return 0; });
builtin('cd', 'cd folder', 'Goes into a folder (cd alone: home; cd -: back; /files holds the open files).', async (a, io, sh) => {
  while (/^-[LP]$/.test(a[0] ?? '') || a[0] === '--') a = a.slice(1);
  if (a.length > 1) { io.err('cd: more than one folder was given: a name with blanks goes in quotes\n'); return 1; }
  if (a[0] === '') return 0;   /* (cd "$unset" stays where it is, as in bash) */
  const to = a[0] === undefined ? '/home' : a[0] === '-' ? sh.oldpwd : await sh.at(a[0]);
  if (!(await sh.fs.isDir(to))) { io.err(`${a[0]}: no such folder\n`); return 1; }
  sh.oldpwd = sh.cwd; sh.cwd = to; sh.vars.set('PWD', to); if (a[0] === '-') io.out(to + '\n'); return 0;
});
builtin(['ls', 'dir'], 'ls [-l] [-a] [-1] [-h] [-t] [-S] [-r] [folder…]', 'Lists a folder: -t newest first, -S largest first, -r the other way. /files holds the open files, ~ your own.', async (a, io, sh) => {
  // -1 (one per line) looks like a number to the flag reader, so it is taken here
  const one = a.some(x => /^-[a-zA-Z]*1[a-zA-Z]*$/.test(x)), { f, rest } = opts(a.map(x => (/^-[a-zA-Z]*1[a-zA-Z]*$/.test(x) ? x.replace('1', '') : x)).filter(x => x !== '-'), '', { all: 'a', 'almost-all': 'A', reverse: 'r', 'human-readable': 'h', classify: 'F' });
  only('ls', f, 'laA1htSrF color');
  /* read by another command or kept in a file: one name a line, and a folder's without its / (ls | wc -l, ls | xargs) */
  if (one || io.piped) f.set('1', '1');
  /* in the order of the letters' codes (f1 f10 f2, capitals first), the same as a * gives and as sort does */
  const bare = (n: string) => n.replace(/\/$/, '');
  const plain = (n: string) => (io.piped && !f.has('F') ? n.replace(/\/$/, '') : n);
  const targets = rest.length ? rest : ['.'];
  let r = 0;
  for (const t of targets) {
    const p = await sh.at(t), names = await sh.fs.list(p);
    if (!names) { if ((await sh.fs.read(p)) !== null) { io.out(t + '\n'); continue; } io.err(`${t || "''"}: no such file or folder\n`); sh.faults++; r = 1; continue; }
    if (targets.length > 1) io.out(`${t}:\n`);
    const shown = names.filter(n => f.has('a') || f.has('A') || !n.startsWith('.')).sort((x, y) => (bare(x) < bare(y) ? -1 : 1));
    if (f.has('t') || f.has('S')) { const by = new Map<string, number>(); for (const n of shown) { const i = await sh.fs.info(`${p === '/' ? '' : p}/${n.replace(/\/$/, '')}`); by.set(n, (f.has('S') ? i?.size : i?.time) ?? 0); } shown.sort((x, y) => by.get(y)! - by.get(x)!); }
    if (f.has('r')) shown.reverse();
    const size = (n: number) => { if (!f.has('h') || n < 1024) return String(n); let u = 0; while (n >= 1024 && u < 4) { n /= 1024; u++; } return `${n < 10 ? (Math.ceil(n * 10) / 10).toFixed(1) : Math.ceil(n)}${'KMGT'[u - 1]}`; };
    if (f.has('l')) {
      for (const n of shown) { const full = `${p === '/' ? '' : p}/${n.replace(/\/$/, '')}`, inf = await sh.fs.info(full); const d = n.endsWith('/'); io.out(`${d ? 'd' : '-'}${full.startsWith('/home') ? 'rw-' : 'r--'}  ${size(inf?.size ?? 0).padStart(9)}  ${inf?.time ? localTime(inf.time) : '                '}  ${n}\n`); }
    } else io.out(shown.map(plain).join(f.has('1') ? '\n' : '  ') + (shown.length ? '\n' : ''));
  }
  return r;
});
builtin('mkdir', 'mkdir [-p] folder', 'Makes a folder in ~.', async (a, io, sh) => {
  let r = 0; const { f, rest } = take('mkdir', a); need(rest.length, 'say which folder to make: mkdir notes');
  for (const d of rest) {
    const wrong = f.has('p') && d && !/^~(\/|$)/.test(d) ? '' : await sh.unfit(d, true), p = sh.path(d);
    if (!d || /^Not a directory|^a ~/.test(wrong) || (wrong && dots(d))) { io.err(`${d || "''"}: not made: ${wrong}\n`); r = 1; continue; }
    if (!f.has('p') && await isThere(sh, p)) { io.err(`${d}: not made: it is already there\n`); r = 1; continue; }
    // without -p the folder it goes in must be there already
    const parent = sh.path(d).replace(/\/[^/]+\/?$/, '') || '/';
    if (!f.has('p') && parent.startsWith('/home') && !(await sh.fs.isDir(parent))) { io.err(`${d}: not made: ${parent.replace(/^\/home/, '~')} is not there (mkdir -p makes it too)\n`); r = 1; continue; }
    if (!(await sh.fs.mkdir(sh.path(d)))) { io.err(`${d}: not made: ${sh.path(d).startsWith('/home/') ? sh.fs.whyNot?.(sh.path(d)) ?? 'not here' : 'folders are made in ~, your own folder'}\n`); r = 1; }
  }
  return r;
});
builtin('touch', 'touch file', 'Makes an empty file, or marks one in ~ as changed now.', async (a, io, sh) => {
  let r = 0; const { f, rest } = take('touch', a); need(rest.length, 'say which file: touch notes.txt');
  for (const x of rest) {
    const p = await sh.at(x); if (!p) { if (x && f.has('c') && /^No such/.test(sh.wrong)) continue; io.err(notWritten(sh, x, p)); r = 1; continue; }
    if (await sh.fs.isDir(p)) continue;
    const t = await sh.fs.read(p); if (t === null && f.has('c')) continue;
    // a file in ~ is written again as it is, which gives it the time of now; open files and mounted ones keep theirs
    if (t !== null && !p.startsWith('/home/')) { io.err(`${x}: not changed: only files in ~ can be marked as changed now\n`); r = 1; continue; }
    if (!(await sh.fs.write(p, t ?? ''))) { io.err(notWritten(sh, x, p)); r = 1; }
  }
  return r;
});
/** The last part of a path as written, and whether it is . or .. (rm and mv refuse those, as GNU's do). */
const lastPart = (x: string) => x.replace(/\/+$/, '').split('/').pop() ?? '';
const dots = (x: string) => /^\.\.?$/.test(lastPart(x));
/** The folder one is in, or one that holds it. */
const standsIn = (sh: Shell, p: string) => p === '/' || sh.cwd === p || sh.cwd.startsWith(`${p}/`);
builtin('rm', 'rm [-r] [-f] file…', 'Deletes files in ~ (open documents are never deleted here).', async (a, io, sh) => {
  const { f, rest } = take('rm', a); let r = 0;
  need(rest.length || f.has('f'), 'say what to delete: rm old.txt');
  /* -i asks before each file: with no way to ask, nothing is deleted */
  if (/[iI]/.test(clobber(a))) { io.err('rm: -i asks before deleting, and a command cannot ask here: nothing was deleted (leave -i out to delete)\n'); return 1; }
  for (const x of rest) {
    const wrong = await sh.unfit(x), p = sh.path(x);
    /* (-f passes over a name that is not there; an empty one is a variable that was never set, and is said) */
    if (wrong) { if (!x || !f.has('f')) { io.err(`rm: cannot remove '${x}': ${wrong}\n`); r = 1; } continue; }
    if (dots(x)) { io.err(`rm: refusing to remove '.' or '..' directory: skipping '${x}'\n`); r = 1; continue; }
    if (standsIn(sh, p)) { io.err(`rm: '${x}': not deleted: you are in this folder (cd somewhere else first)\n`); r = 1; continue; }
    // a folder, even an empty one, needs -r (or rmdir)
    if (!f.has('r') && !f.has('R') && (await sh.fs.isDir(p))) { io.err(`${x}: a folder: use rm -r, or rmdir for an empty one\n`); r = 1; continue; }
    const was = await sh.fs.isDir(p) ? 'removed directory' : 'removed';
    if (await sh.fs.remove(p, f.has('r') || f.has('R'))) { if (f.has('v')) io.out(`${was} '${x}'\n`); continue; }
    const there = (await sh.fs.isDir(p)) || (await sh.fs.read(p)) !== null;
    // -f: a file that is not there is not an error (one that cannot be deleted still is)
    if (!there && f.has('f')) continue;
    io.err(`${x}: ${!there ? 'no such file' : !p.startsWith('/home') ? 'read-only here: rm deletes only in ~. pages are removed with the delete command (delete 3-5)' : 'a folder: use rm -r'}\n`);
    r = 1;
  }
  return r;
});
builtin('rmdir', 'rmdir folder', 'Deletes an empty folder in ~.', async (a, io, sh) => { let r = 0; const { rest } = take('rmdir', a); need(rest.length, 'say which empty folder to delete: rmdir old'); for (const x of rest) { const p = await sh.at(x); if (!p || dots(x) || standsIn(sh, p) || ((await sh.fs.list(p)) ?? ['x']).length || !(await sh.fs.remove(p, true))) { io.err(`${x || "''"}: ${!p ? sh.wrong : dots(x) || standsIn(sh, p) ? 'not deleted: you are in this folder, or it is written as . or ..' : 'not an empty folder in ~'}\n`); r = 1; } } return r; });
/** Where cp and mv put things: in `to` when it is a folder, else under that name. Null, and the reason said, when it is
 *  not a fit place: several files need a folder, and a name that ends in / one that is there (one folder alone may be
 *  given a new name ending in /). */
async function goal(sh: Shell, io: Io, from: string[], to: string): Promise<{ at: string; dir: boolean } | null> {
  const alone = from.length === 1 && await sh.fs.isDir(await sh.at(from[0])), wrong = await sh.unfit(to, alone), at = sh.path(to), dir = !wrong && await sh.fs.isDir(at);
  if (!wrong && (dir || from.length === 1)) return { at, dir };
  io.err(`${to || "''"}: ${wrong && !/^No such/.test(wrong) ? 'not a folder' : wrong || 'not a folder (several files need a folder to put them in)'}\n`);
  return null;
}
const NOT_TEXT = /\.(pdf|docx?|pptx?|xlsx?|png|jpe?g)$/i;
/** Bytes as the text they are, to the last one (UTF-8, its mark kept), or null when they are something else. */
const asText = (b: Uint8Array): string | null => { if (b.includes(0)) return null; try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b); } catch { return null; } };
builtin('cp', 'cp [-n] [-r] [-v] from… to', 'Copies files (into ~), and folders with -r; -n leaves a file that is already there, -v says each copy. A PDF copies as its text (from one mounted folder to another, files copy as they are). Several go into a folder.', async (a, io, sh) => {
  const { f, rest } = take('cp', a); need(rest.length >= 2, 'say what to copy and where: cp a.txt b.txt');
  const keep = clobber(a), deep = f.has('r') || f.has('R') || f.has('a'), to = rest.pop()!, place = await goal(sh, io, rest, to);
  if (!place) return 1;
  /* files this command wrote: two of the same name from two folders would leave only the last */
  const made = new Set<string>(); let r = 0;
  const no = (s: string) => { io.err(s); r = 1; };
  const copy = async (src: string, x: string, dest: string, shown: string): Promise<void> => {
    sh.tick();
    const names = await sh.fs.list(src);
    if (names) {
      if (!(await sh.fs.isDir(dest))) {
        if (await isThere(sh, dest)) return no(`${shown}: a file has that name, so the folder ${x} was not copied\n`);
        if (!(await sh.fs.mkdir(dest))) return no(`${shown}: not made: ${dest.startsWith('/home/') ? sh.fs.whyNot?.(dest) ?? 'not here' : 'folders are made in ~, your own folder'}\n`);
        if (f.has('v')) io.out(`'${x}' -> '${shown}'\n`);
      }
      for (const n of names.map(y => y.replace(/\/$/, '')).sort()) await copy(`${src === '/' ? '' : src}/${n}`, `${x.replace(/\/$/, '')}/${n}`, `${dest}/${n}`, `${shown.replace(/\/$/, '')}/${n}`);
      return;
    }
    const fs = sh.fs as typeof sh.fs & { bytes?(p: string): Promise<Uint8Array | null>; writeBytes?(p: string, b: Uint8Array): Promise<boolean> };
    /* a file in a mounted folder: into another one with its own bytes; into ~, which keeps text only, when it is text.
       Read as text and written again, a photo was a broken file under the photo's name */
    const bytes = src.startsWith('/mnt/') ? await fs.bytes?.(src) ?? null : null, whole = !!bytes && dest.startsWith('/mnt/'), pdf = /\.pdf$/i.test(src);
    const t = whole ? '' : bytes && !pdf ? asText(bytes) : await sh.fs.read(src);
    if (t === null) return no(bytes ? `${x}: not copied: it is not text, and ~ keeps text only (it can be copied to a mounted folder)\n` : `${x}: no such file\n`);
    // a PDF's text is copied as a .txt, so it is never mistaken for the PDF
    if (!whole && (pdf || src.startsWith('/files/')) && NOT_TEXT.test(dest)) { dest = dest.replace(NOT_TEXT, '.txt'); shown = shown.replace(NOT_TEXT, '.txt'); }
    if (dest === src) return no(`${x}: it is the same file\n`);
    if (made.has(dest)) return no(`cp: will not overwrite just-created '${shown}' with '${x}'\n`);
    if ((keep === 'n' || keep === 'i') && await isThere(sh, dest)) { if (keep === 'i') no(`cp: ${x}: not copied: ${dest.split('/').pop()} is already there, and -i cannot ask here (leave -i out to replace it)\n`); return; }
    if (!(whole ? await fs.writeBytes?.(dest, bytes!) : await sh.fs.write(dest, t))) return no(notWritten(sh, shown, dest));
    made.add(dest); if (f.has('v')) io.out(`'${x}' -> '${shown}'\n`);
  };
  for (const x of rest) {
    const src = await sh.at(x); if (!src) { no(`${x || "''"}: ${sh.wrong}\n`); continue; }
    const folder = await sh.fs.isDir(src); if (folder && !deep) { no(`${x}: a folder (cp -r copies folders)\n`); continue; }
    /* (cp -r sub/. t copies what is in sub) */
    const base = dots(x) ? '' : lastPart(x), dest = place.dir && base ? `${place.at === '/' ? '' : place.at}/${base}` : place.at, shown = place.dir && base ? `${to.replace(/(.)\/+$/, '$1')}/${base}` : to;
    if (folder && (src === '/' || dest === src || dest.startsWith(`${src}/`))) { no(`${x}: a folder cannot be copied into itself\n`); continue; }
    await copy(src, x, dest, shown);
  }
  return r;
});
builtin('mv', 'mv [-n] [-v] from… to', 'Moves or renames a file or a folder in ~; several go into a folder. -n leaves a file that is already there, -v says each move.', async (a, io, sh) => {
  const { f, rest } = take('mv', a); need(rest.length >= 2, 'say what to move and where: mv a.txt b.txt');
  const keep = clobber(a), dest = rest.pop()!, place = await goal(sh, io, rest, dest);
  if (!place) return 1;
  const made = new Set<string>(), fs = sh.fs as typeof sh.fs & { rename?(from: string, to: string): Promise<boolean> };
  /* one file or folder; false when it was not moved, and why is said */
  const move = async (x: string): Promise<boolean> => {
    const no = (s: string) => { io.err(s); return false; };
    const from = await sh.at(x); if (!from) return no(`${x || "''"}: ${sh.wrong}\n`);
    if (dots(x)) return no(`${x}: . and .. are not moved (give the folder's name)\n`);
    const to = place.dir ? `${place.at === '/' ? '' : place.at}/${lastPart(x)}` : place.at, shown = place.dir ? `${dest.replace(/(.)\/+$/, '$1')}/${lastPart(x)}` : dest;
    /* (written there and then removed, the file was gone) */
    if (to === '/dev/null') return no(`${x}: not moved: /dev/null keeps nothing (rm deletes a file)\n`);
    if (!from.startsWith('/home')) return no(`${x}: read-only here: mv moves only in ~\n`);
    const folder = await sh.fs.isDir(from);
    if (folder && (from === '/home' || to === from || to.startsWith(`${from}/`))) return no(`${x}: a folder cannot be moved into itself\n`);
    if (folder && !to.startsWith('/home/')) return no(`${x}: folders are moved only inside ~\n`);
    const t = folder ? '' : await sh.fs.read(from); if (t === null) return no(`${x}: no such file\n`);
    // onto itself (mv a.txt ./a.txt, mv a.txt .): nothing to do, and the file must not be deleted
    if (to === from) return no(`${x} and ${dest} are the same file\n`);
    if (made.has(to)) return no(`mv: will not overwrite just-created '${shown}' with '${x}'\n`);
    if ((keep === 'n' || keep === 'i') && await isThere(sh, to)) return keep === 'n' || no(`mv: ${x}: not moved: ${to.split('/').pop()} is already there, and -i cannot ask here (leave -i out to replace it)\n`);
    // inside ~ the move is one change: the file is never left in both places, or lost
    if (to.startsWith('/home/') && fs.rename) { if (!(await fs.rename(from, to))) return no(notWritten(sh, shown, to)); if (folder && `${sh.cwd}/`.startsWith(`${from}/`)) sh.cwd = to + sh.cwd.slice(from.length); }
    else {
      if (!(await sh.fs.write(to, t))) return no(notWritten(sh, shown, to));
      if (!(await sh.fs.remove(from))) return no(`${x}: copied to ${dest}, but it could not be removed here (${sh.fs.whyNot?.(from) ?? 'not removed'}), so it is in both places\n`);
    }
    made.add(to); if (f.has('v')) io.out(`renamed '${x}' -> '${shown}'\n`);
    return true;
  };
  let r = 0; for (const x of rest) { sh.tick(); if (!(await move(x))) r = 1; }
  return r;
});
/** Whether a path names a folder or a file that is there (find, tree and du say so when it does not). */
const there = async (sh: Shell, p: string) => (await sh.fs.isDir(p)) || (await sh.fs.info(p)) !== null;
builtin('find', 'find [folder…] [-name pat] [-iname pat] [-type f|d] [-empty] [-maxdepth N] [-not …]', 'Lists files under a folder, by name; -empty: only files and folders with nothing in them.', async (a, io, sh) => {
  let at = a.findIndex(x => /^[-!(]/.test(x)); if (at < 0) at = a.length;
  const starts = at ? a.slice(0, at) : ['.'], tests: ((base: string, isD: boolean, p: string, names: string[] | null) => boolean | Promise<boolean>)[] = [];
  let most = 30, not = false;
  for (let i = at; i < a.length; i++) {
    const o = a[i], value = () => { need(a[i + 1] !== undefined, `${o} needs a value`); return a[++i]; };
    const test = (f: typeof tests[number]) => { const no = not; not = false; tests.push(no ? async (...x) => !(await f(...x)) : f); };
    if (o === '!' || o === '-not') not = !not;
    else if (o === '-name') { const re = globRe(value()); test(b => re.test(b)); }
    else if (o === '-iname') { const re = new RegExp(globRe(value()).source, 'is'); test(b => re.test(b)); }
    else if (o === '-type') { const v = value(); need(v === 'f' || v === 'd', `-type takes f (files) or d (folders), not "${v}"`); test((_b, isD) => (v === 'd') === isD); }
    else if (o === '-empty') test(async (_b, _isD, p, names) => (names ? !names.length : (await sh.fs.info(p))?.size === 0));
    else if (o === '-maxdepth') most = Math.min(30, whole(value(), 'maxdepth'));
    else if (o !== '-print' || not) throw new ShError(`${o} is not known here (-name, -iname, -type, -empty, -maxdepth and -not are), so nothing was looked for`);
  }
  need(!not, '-not needs a test after it');
  let deep = false, r = 0;
  const walk = async (p: string, shown: string, depth: number) => {
    sh.tick(); if (depth > most) { if (most === 30) deep = true; return; }
    const names = await sh.fs.list(p), base = shown.split('/').pop() ?? shown;
    let ok = true; for (const f of tests) if (!(await f(base, !!names, p, names))) { ok = false; break; }
    if (ok) io.out(shown + '\n');
    if (names) for (const n of names.sort()) await walk(`${p === '/' ? '' : p}/${n.replace(/\/$/, '')}`, `${shown === '/' ? '' : shown}/${n.replace(/\/$/, '')}`, depth + 1);
  };
  for (const start of starts) { if (!(await there(sh, await sh.at(start)))) { io.err(`find: ${start || "''"}: no such file or folder\n`); r = 1; continue; } await walk(sh.path(start), start, 0); }
  if (deep) { io.err('find: folders more than 30 deep were not looked in\n'); return 1; }
  return r;
});
builtin('tree', 'tree [folder]', 'Shows the folders and files below as a tree.', async (a, io, sh) => {
  let dirs = 0, files = 0;
  const walk = async (p: string, pre: string) => {
    const names = ((await sh.fs.list(p)) ?? []).sort();
    for (let k = 0; k < names.length; k++) { sh.tick(); const last = k === names.length - 1, n = names[k]; io.out(`${pre}${last ? '└── ' : '├── '}${n.replace(/\/$/, '')}\n`); if (n.endsWith('/')) { dirs++; await walk(`${p === '/' ? '' : p}/${n.slice(0, -1)}`, pre + (last ? '    ' : '│   ')); } else files++; }
  };
  if (!(await there(sh, await sh.at(a[0] ?? '.')))) { io.err(`tree: ${a[0]}: no such folder\n`); return 1; }
  io.out((a[0] ?? '.') + '\n'); await walk(sh.path(a[0] ?? '.'), ''); io.out(`\n${dirs} folder${dirs === 1 ? '' : 's'}, ${files} file${files === 1 ? '' : 's'}\n`); return 0;
});
builtin('stat', 'stat file', 'Size and when it changed.', async (a, io, sh) => { let r = 0; for (const x of a) { const i = await sh.fs.info(await sh.at(x)); if (!i) { io.err(`${x}: no such file\n`); r = 1; continue; } io.out(`  File: ${x}\n  Size: ${i.size}\nChange: ${i.time ? localTime(i.time, true) : '-'}\n`); } return r; });
builtin('du', 'du [-h] [folder]', 'How much space ~ uses.', async (a, io, sh) => {
  const { f, rest } = opts(a); let total = 0;
  const walk = async (p: string) => { const n = await sh.fs.list(p); if (!n) { total += (await sh.fs.info(p))?.size ?? 0; return; } for (const x of n) await walk(`${p === '/' ? '' : p}/${x.replace(/\/$/, '')}`); };
  const t = rest[0] ?? '.';
  if (!(await there(sh, await sh.at(t)))) { io.err(`du: ${t}: no such file or folder\n`); return 1; }
  await walk(sh.path(t));
  io.out(`${f.has('h') ? (total > 1048576 ? `${(total / 1048576).toFixed(1)}M` : total > 1024 ? `${(total / 1024).toFixed(1)}K` : `${total}`) : Math.ceil(total / 1024)}\t${t}\n`); return 0;
});
builtin(['basename'], 'basename path [suffix]', 'The last part of a path.', (a, io) => { need(a[0], 'give a path'); let b = a[0].replace(/\/+$/, '').split('/').pop() ?? ''; if (!b && a[0].startsWith('/')) b = '/'; if (a[1] && b.endsWith(a[1])) b = b.slice(0, -a[1].length); io.out(b + '\n'); return 0; });
builtin(['dirname'], 'dirname path', 'All but the last part of a path.', (a, io) => { need(a[0], 'give a path'); const p = a[0].replace(/\/+$/, ''); const i = p.lastIndexOf('/'); io.out((!p && a[0].startsWith('/') ? '/' : i < 0 ? '.' : i === 0 ? '/' : p.slice(0, i).replace(/\/+$/, '') || '/') + '\n'); return 0; });
builtin(['realpath', 'readlink'], 'realpath path', 'The full path.', (a, io, sh) => { io.out(a.filter(x => !x.startsWith('-')).map(x => sh.path(x)).join('\n') + '\n'); return 0; });

// ---------------------------------------------------------------- reading text
builtin(['cat'], 'cat [-n] file…', 'Shows files (a PDF shows its text, page by page). cat -p 3 shows page 3 of the file in view.', async (a, io, sh) => {
  const { f, rest } = take('cat', a);
  if (f.has('p') && sh.app['page']) return sh.app['page'].cmd([f.get('p')!], io, sh);
  const ins = await inputs(sh, rest, io);
  if (!ins) throw new ShError(noInput);
  /* a photo in a mounted folder read as text and kept in a file is no photo any more */
  if (io.piped) for (const x of rest) { const p = sh.path(x), b = p.startsWith('/mnt/') && !/\.pdf$/i.test(p) ? await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p) : null; if (b?.includes(0)) throw new ShError(`${x}: not text (cp copies it as it is to a mounted folder)`); }
  let k = 0;
  for (const x of ins) io.out(f.has('n') ? join(lines(x.text).map(l => `${String(++k).padStart(6)}\t${l}`)) : x.text);
  return 0;
});
builtin(['tac'], 'tac file', 'Shows the lines last first.', async (a, io, sh) => { const ins = await inputs(sh, a, io); if (!ins) throw new ShError(noInput); for (const x of ins) io.out(join(lines(x.text).reverse())); return 0; });
for (const which of ['head', 'tail'] as const) {
  BUILTINS[which] = async (a, io, sh) => {
    const { f, rest } = opts(a, 'nc', { lines: 'n', bytes: 'c', quiet: 'q', silent: 'q', verbose: 'v' });
    only(which, f, 'ncqv');
    const nRaw = f.get('n') ?? '10', fromStart = which === 'tail' && nRaw.startsWith('+'), n = Math.abs(whole(nRaw, 'n'));
    const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
    /* ({ head -n 1; sort; } < f: the lines head did not take are there for the next command, as with a file in bash) */
    if (which === 'head' && !rest.length && io.feed && !f.has('c') && !nRaw.startsWith('-')) io.feed.rest = ins[0].text.split('\n').slice(n).join('\n');
    for (const x of ins) {
      if ((ins.length > 1 || f.has('v')) && !f.has('q')) io.out(`==> ${x.name} <==\n`);
      if (f.has('c')) { const raw = f.get('c')!, c = whole(raw, 'c'), k = Math.abs(c); io.out(which === 'head' ? x.text.slice(0, c) : raw.startsWith('+') ? x.text.slice(Math.max(0, k - 1)) : k ? x.text.slice(-k) : ''); continue; }
      const ls = lines(x.text);
      io.out(join(which === 'head' ? (nRaw.startsWith('-') ? ls.slice(0, -n) : ls.slice(0, n)) : fromStart ? ls.slice(Math.max(0, n - 1)) : n ? ls.slice(-n) : []));
    }
    return 0;
  };
}
HELP.tail = ['tail [-n N] file…', 'The last lines, 10 unless -n says; -n +5 from line 5 on.'];
HELP.head = ['head [-n N] file…', 'The first lines, 10 unless -n says.'];
builtin(['wc'], 'wc [-l] [-w] [-c] file…', 'Counts lines, words and characters. With nothing given: the file in view.', async (a, io, sh) => {
  const { f, rest } = take('wc', a);
  const ins = await inputs(sh, rest, io);
  if (!ins) { if (sh.app['wcdoc']) return sh.app['wcdoc'].cmd([], io, sh); throw new ShError(noInput); }
  const all = !f.has('l') && !f.has('w') && !f.has('c') && !f.has('m');
  // -c counts bytes (UTF-8, as the file would be saved), -m characters
  const pick = (c: number[]) => [...(all || f.has('l') ? [c[0]] : []), ...(all || f.has('w') ? [c[1]] : []), ...(f.has('m') ? [c[3]] : []), ...(all || f.has('c') ? [c[2]] : [])];
  let T = [0, 0, 0, 0]; const rows: [number[], string][] = [];
  for (const x of ins) {
    // -l counts line ends, as wc does: a last line with no \n after it is not counted
    const c = [(x.text.match(/\n/g) ?? []).length, (x.text.match(/\S+/g) ?? []).length, new TextEncoder().encode(x.text).length, [...x.text].length]; T = T.map((v, i) => v + c[i]);
    rows.push([pick(c), rest.length ? ` ${x.name}` : '']);
  }
  if (ins.length > 1) rows.push([pick(T), ' total']);
  /* one number alone has no blanks before it (n=$(wc -l < f)); files are lined up by their size in bytes, piped text at 7 */
  const wide = rows.length === 1 && rows[0][0].length === 1 ? 1 : rest.some(x => x !== '-') ? String(T[2]).length : 7;
  for (const [c, name] of rows) io.out(`${c.map(v => String(v).padStart(wide)).join(' ')}${name}\n`);
  return 0;
});
// egrep is grep -E and fgrep is grep -F
builtin('egrep', 'egrep pattern [files]', 'grep -E: ( ) | + ? are pattern operators.', (a, io, sh) => sh.call('grep', ['-E', ...a], io));
builtin('fgrep', 'fgrep text [files]', 'grep -F: looks for the text exactly as typed.', (a, io, sh) => sh.call('grep', ['-F', ...a], io));
builtin('grep', 'grep [-i -v -n -c -l -L -o -w -x -E -F -r -h -A n -B n -C n] pattern [files]', 'Finds lines. With no file and nothing piped in, it looks in every open file and says the page.', async (a, io, sh) => {
  const { f, rest } = take('grep', a);
  if (f.has('y')) f.set('i', '1');
  const pat = f.get('e') ?? rest.shift();
  need(pat !== undefined, 'say what to find, for example: grep -i invoice notes.txt');
  // -F plain text; -E (egrep) as JavaScript reads it; otherwise a basic pattern, where (total) is the text (total)
  // each -e (or each line of the pattern) is a pattern of its own: a line matching any of them is found
  const one = (p: string) => (f.has('F') ? p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : posixRe(f.has('E') || f.has('P') ? p : bre(p)));
  const pats = pat!.split('\n');
  let src = pats.length > 1 ? pats.map(p => `(?:${one(p)})`).join('|') : one(pat!);
  if (f.has('w')) src = `\\b(?:${src})\\b`; if (f.has('x')) src = `^(?:${src})$`;
  let re: RegExp; try { re = new RegExp(src, f.has('i') ? 'i' : ''); } catch { sh.faults++; io.err(`${pat} is not a pattern grep reads; grep -F looks for it as plain text\n`); return 2; }
  // no file and nothing piped in: the open documents, page by page, with the same pattern and options
  if (!rest.length && io.stdin === null && !f.has('r') && !f.has('R') && sh.app['grepdocs']) {
    if (f.has('L')) throw new ShError('-L needs files to look in, for example: grep -L total *.txt');
    if (f.has('A') || f.has('B') || f.has('C')) io.err('grep: -A, -B and -C are not used when looking in the open files\n');
    return sh.app['grepdocs'].cmd([re.source, re.flags, [...'vnclo q'].filter(c => f.has(c)).join('')], io, sh);
  }
  // -r: every file under the folders named, 30 folders deep at most (as find)
  let files = rest, deep = false;
  if (f.has('r') || f.has('R')) {
    const out: string[] = [];
    const walk = async (p: string, shown: string, depth: number) => { sh.tick(); if (depth > 30) { deep = true; return; } const n = await sh.fs.list(p); if (!n) { out.push(shown); return; } for (const x of n.sort()) await walk(`${p === '/' ? '' : p}/${x.replace(/\/$/, '')}`, `${shown.replace(/\/$/, '')}/${x.replace(/\/$/, '')}`, depth + 1); };
    for (const r of rest.length ? rest : ['.']) await walk(await sh.at(r), r, 0);
    if (deep) io.err('grep: folders more than 30 deep were not looked in\n');
    // nothing under the folders to look in: no match (not "give a file")
    if (!out.length) return deep ? 2 : 1;
    files = out;
  }
  const ins = await inputs(sh, files, io); if (!ins) throw new ShError(noInput);
  const showName = (f.has('H') || ins.length > 1) && !f.has('h');
  const A = Number(f.get('A') ?? f.get('C') ?? 0), B = Number(f.get('B') ?? f.get('C') ?? 0);
  // -m N: at most N matching lines in each file
  const most = f.has('m') && whole(f.get('m')!, 'm') >= 0 ? Number(f.get('m')) : Infinity;
  let any = false;
  for (const x of ins) {
    const ls = lines(x.text); let count = 0, lastShown = -1;
    for (let k = 0; k < ls.length && count < most; k++) {
      sh.tick();
      const hit = re.test(ls[k]) !== f.has('v');
      if (!hit) continue;
      count++; any = true;
      if (f.has('l') || f.has('L') || f.has('c') || f.has('q')) continue;
      const pre = (n: number, sep: string) => `${showName ? `${x.name}${sep}` : ''}${f.has('n') ? `${n + 1}${sep}` : ''}`;
      // -o prints each match; an empty one (x* on a line with no x) prints nothing, as GNU grep does
      if (f.has('o')) { for (const m of ls[k].matchAll(new RegExp(re.source, re.flags + 'g'))) if (m[0]) io.out(pre(k, ':') + m[0] + '\n'); continue; }
      if ((A || B) && lastShown >= 0 && k - B > lastShown + 1) io.out('--\n');
      for (let b = Math.max(lastShown + 1, k - B); b < k; b++) io.out(pre(b, '-') + ls[b] + '\n');
      io.out(pre(k, ':') + ls[k] + '\n'); lastShown = k;
      for (let b = k + 1; b <= Math.min(ls.length - 1, k + A); b++) { if (re.test(ls[b]) !== f.has('v')) break; io.out(pre(b, '-') + ls[b] + '\n'); lastShown = b; }
    }
    if (f.has('L') ? !count : f.has('l') && count) io.out(x.name + '\n');
    if (f.has('c')) io.out(`${showName ? `${x.name}:` : ''}${count}\n`);
  }
  return deep ? 2 : any ? 0 : 1;
});
builtin('sed', 'sed [-n] [-E] [-i] \'script\' [files]', 'Edits text: s/old/new/g, 3d, /re/d, 2,5p, y/abc/xyz/. With no file and nothing piped: replaces in the document in view.', async (a, io, sh) => {
  const { bak, f, rest, script, prog } = sedArgs(a), before = sh.faults;
  if (!rest.length && io.stdin === null && sh.app['seddoc']) return sh.app['seddoc'].cmd([script], io, sh);
  need(!f.has('i') || rest.length, '-i changes a file: say which, for example sed -i s/old/new/ notes.txt');
  const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  // -i edits each file on its own; otherwise the files are one stream, as sed reads them (2q stops after two lines in
  // all, $ is the last line of the last file)
  let r = 0;
  if (f.has('i')) {
    /* all of them are worked out before the first is written: a file that cannot be read leaves the others as they are */
    if (sh.faults > before) { io.err('sed: nothing was changed\n'); return 2; }
    let done: { x: typeof ins[number]; res: string }[] = [];
    for (const x of ins) {
      /* the file keeps its own line ends (Windows' too; where it has both, each line its own) and a last line without one */
      /* (a file named twice is changed twice, as in sed) */
      const text = done.find(d => sh.path(d.x.name) === sh.path(x.name))?.res ?? x.text;
      const all = !/(^|[^\r])\n/.test(text) && text.includes('\r\n'), ls = all ? lines(text) : text.split('\n'); if (!all && ls[ls.length - 1] === '') ls.pop();
      let res = sedRun(prog, ls, f.has('n'), () => sh.tick());
      if (text && !text.endsWith('\n')) res = res.replace(/\n$/, '');
      if (all) res = res.replace(/\n/g, '\r\n');
      done = [...done.filter(d => sh.path(d.x.name) !== sh.path(x.name)), { x, res }];
    }
    for (const { x, res } of done) {
      if (bak && !(await sh.fs.write(sh.path(x.name + bak), x.text))) { io.err(notWritten(sh, x.name + bak, sh.path(x.name + bak))); r = 1; continue; }
      if (!(await sh.fs.write(sh.path(x.name), res))) { io.err(notWritten(sh, x.name, sh.path(x.name))); r = 1; }
    }
  } else if (f.has('s')) for (const x of ins) io.out(sedRun(prog, lines(x.text), f.has('n'), () => sh.tick()));
  else io.out(sedRun(prog, ins.flatMap(x => lines(x.text)), f.has('n'), () => sh.tick()));
  return r;
});
type SedCmd = { a1?: string | number | '$'; a2?: string | number | '$'; not: boolean; c: string; re?: RegExp; rep?: string; g?: boolean; p?: boolean; nth?: number; text?: string; y?: [string, string] };
/** A sed script, read whole before a file is touched: what is not understood to its last letter is refused. Letters left
 *  over were passed by, and sed -i then wrote something nobody asked for (s/a/home/data/, 1dp, s/one/1/ 2d). */
function parseSedScript(src: string, ext: boolean): SedCmd[] {
  const out: SedCmd[] = []; let i = 0;
  const odd = (what: string): never => { throw new ShError(`sed: ${what}`); };
  if (/^#n(\n|$)/.test(src)) odd('#n at the start is not known here: use sed -n');
  const rx = (s: string) => {
    if (!s) odd('an empty pattern (//) is not known here: write the pattern out');
    try { return new RegExp(posixRe(ext ? s : bre(s))); } catch { return odd(`${s} is not a pattern it can read`); }
  };
  /* up to the next d; in a pattern the d inside [ ] is a plain letter */
  const delim = (d: string, pattern = false) => {
    let s = '';
    for (; i < src.length; i++) {
      if (src[i] === '\\' && src[i + 1] === '\\') { s += '\\\\'; i++; continue; }
      if (src[i] === '\\' && src[i + 1] === d) { s += d; i++; continue; }
      if (src[i] === '\\' && src[i + 1] === 'n') { s += '\n'; i++; continue; }
      if (src[i] === '\\' && i + 1 < src.length) { s += src[i] + src[++i]; continue; }
      if (pattern && src[i] === '[') { const m = /^\[\^?\]?(?:\[:\w+:\]|[^\]])*\]/.exec(src.slice(i)); if (m) { s += m[0]; i += m[0].length - 1; continue; } }
      if (src[i] === d) { i++; return s; }
      s += src[i];
    }
    return odd(`a ${d} is missing at the end of ${src}`);
  };
  const mark = () => { const d = src[i++]; if (d === undefined || d === '\n' || d === '\\') odd(`a / is missing in ${src}`); return d; };
  const blanks = () => { while (src[i] === ' ' || src[i] === '\t') i++; };
  const addr = (): string | number | '$' | undefined => { if (src[i] === '$') { i++; return '$'; } const m = /^\d+/.exec(src.slice(i)); if (m) { i += m[0].length; return Number(m[0]); } if (src[i] === '/') { i++; const s = delim('/', true); rx(s); return s === '$' ? 'x*$' : s; } return undefined; };
  /* after a command: the end, a ; a new line or a comment */
  const ends = (name: string) => { blanks(); if (i >= src.length || src[i] === ';' || src[i] === '\n') return; if (src[i] === '#') { while (i < src.length && src[i] !== '\n') i++; return; } odd(`"${src.slice(i).split('\n')[0]}" is left over after the ${name} command: put a ; between two commands${name === 's' ? ', and a \\ before a / that belongs to the text (or write s|old|new|)' : ''}`); };
  while (i < src.length) {
    while (/[\s;]/.test(src[i] ?? '')) i++; if (i >= src.length) break;
    if (src[i] === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    const c: SedCmd = { not: false, c: '' };
    c.a1 = addr(); blanks();
    if (src[i] === ',') { i++; blanks(); if (c.a1 === undefined) odd('a , needs a line before it, as in 2,5d'); c.a2 = addr(); if (c.a2 === undefined) odd('after the , comes a line number, $ or /pattern/, as in 2,5d'); blanks(); }
    if (c.a1 === 0 && typeof c.a2 !== 'string') throw new ShError('sed: line 0 is only for a range up to a pattern: 0,/re/');
    if (src[i] === '!') { c.not = true; i++; blanks(); }
    c.c = src[i++] ?? '';
    if (!c.c || c.c === '\n' || c.c === ';') odd('a command is missing after the line it is for, as in 3d');
    if (c.c === 's') {
      const d = mark(), find = delim(d, true), rep = delim(d); let once = '', nth = '';
      for (;; i++) {
        const f = src[i] ?? '';
        if (/^\d$/.test(f)) { if (nth && !/\d/.test(src[i - 1])) odd('s takes one number'); nth += f; continue; }
        if (!/^[gpiI]$/.test(f)) break;
        if (once.includes(f.toLowerCase())) odd(`s has the letter ${f} twice`); once += f.toLowerCase();
      }
      if (nth && !Number(nth)) odd('the number after s counts from 1');
      const re = rx(find), groups = new RegExp(`${re.source}|`).exec('')!.length - 1, back = Math.max(0, ...[...rep.matchAll(/\\\\|\\([1-9])/g)].map(m => Number(m[1] ?? 0)));
      if (back > groups) odd(`\\${back} stands for a group the pattern does not have`);
      c.re = new RegExp(re.source, once.includes('i') ? 'i' : ''); c.rep = rep; c.g = once.includes('g'); c.p = once.includes('p'); c.nth = Number(nth) || 0;
      ends('s');
    }
    else if (c.c === 'y') { const d = mark(); const a = delim(d), b = delim(d); if ([...a].length !== [...b].length) throw new ShError('y needs two lists of the same length'); c.y = [a, b]; ends('y'); }
    else if ('aic'.includes(c.c)) {
      /* the text is the rest of the line, a ; in it too; a \ before the end of the line goes on with the next one */
      blanks(); let t = '';
      if (src[i] === '\\') { const nl = /^\\[ \t]*\n/.exec(src.slice(i)); i += nl ? nl[0].length : 1; if (!nl && i < src.length) t += src[i++]; }
      for (; i < src.length && src[i] !== '\n'; i++) { if (src[i] !== '\\') { t += src[i]; continue; } const n = src[++i]; if (n !== undefined) t += n === 'n' ? '\n' : n === 't' ? '\t' : n; }
      if (!t) odd(`${c.c} needs the text to put in, as in 2${c.c} new line`);
      c.text = t;
    }
    else if (!'dpqn=lGhHgx'.includes(c.c)) throw new ShError(`sed: "${c.c}" is not a command this sed knows (s y d p q a i c = n l h H g G x)`);
    else { if (c.c === 'q' && c.a2 !== undefined) odd('q takes one line, not a range'); ends(c.c); }
    if (typeof c.a1 === 'string' && c.a1 !== '$') (c as { r1?: RegExp }).r1 = rx(c.a1);
    if (typeof c.a2 === 'string' && c.a2 !== '$') (c as { r2?: RegExp }).r2 = rx(c.a2);
    out.push(c);
  }
  return out;
}
/** sed's words: its options, its script (read whole) and its files. */
function sedArgs(a: string[]) {
  for (const x of a) if (/^-[nErsu]*i[^._~]/.test(x) || /^--in-place=[^._~]/.test(x)) throw new ShError(`sed: ${x}: write -i on its own (sed -n -i …); the name for a copy of the old file starts with a dot, as in -i.bak`);
  /* -i.bak: the file as it was is kept beside it under that name */
  const bak = a.map(x => /^(?:-i|--in-place=)([._~].*)$/.exec(x)?.[1]).find(Boolean);
  const { f, rest } = take('sed', a.map(x => (/^(?:-i|--in-place=)[._~]/.test(x) ? '-i' : x)));
  // each -e is one more line of the script (sed -e 1d -e 3d)
  const script = f.get('e') ?? rest.shift();
  need(script, 'give a script, for example: sed s/old/new/g notes.txt');
  return { bak, f, rest, script: script!, prog: script!.includes(UNKNOWN) ? [] : parseSedScript(script!, f.has('E') || f.has('r')) };
}
/** What a match is replaced with: & and \\1 put in, and \\U \\L (to \\E) and \\u \\l (the next letter) for capitals. */
function sedPut(rep: string, g: string[]): string {
  let out = '', all = '', one = '';
  const add = (s: string) => { if (!s) return; let x = all === 'U' ? s.toUpperCase() : all === 'L' ? s.toLowerCase() : s; if (one) { const [first] = x; x = (one === 'u' ? first.toUpperCase() : first.toLowerCase()) + x.slice(first.length); one = ''; } out += x; };
  for (const [t, d] of rep.matchAll(/\\([0-9])|\\[^]|&|[^\\&]+|\\$/g)) {
    if (d !== undefined) add(g[Number(d)] ?? '');
    else if (t === '&') add(g[0]);
    else if (t[0] !== '\\') add(t);
    else if (t[1] === 'U' || t[1] === 'L') { all = t[1]; one = ''; }
    else if (t[1] === 'E') { all = ''; one = ''; }
    else if (t[1] === 'u' || t[1] === 'l') one = t[1];
    else add(t === '\\n' ? '\n' : t === '\\t' ? '\t' : t[1]);
  }
  return out;
}
function sedRun(prog: SedCmd[], ls: string[], quiet: boolean, tick: () => void): string {
  let out = '', hold = '';
  /* 0,/re/: the range is open before the first line, so the pattern can end it there */
  const active = new Map<SedCmd, boolean>(prog.filter(c => c.a1 === 0).map(c => [c, true]));
  const m = (c: SedCmd, a: string | number | '$', line: string, n: number, last: boolean, which: 1 | 2) => a === '$' ? last : typeof a === 'number' ? n === a : (which === 1 ? (c as { r1?: RegExp }).r1! : (c as { r2?: RegExp }).r2!).test(line);
  outer: for (let n = 1; n <= ls.length; n++) {
    tick();
    let line = ls[n - 1], last = n === ls.length, del = false, after = '';
    for (const c of prog) {
      let hit: boolean;
      if (c.a1 === undefined) hit = true;
      else if (c.a2 === undefined) hit = m(c, c.a1, line, n, last, 1);
      else { const on = active.get(c); if (on) { hit = true; if (typeof c.a2 === 'number' ? n >= c.a2 : m(c, c.a2, line, n, last, 2)) active.set(c, false); } else { hit = m(c, c.a1, line, n, last, 1); if (hit) active.set(c, !(typeof c.a2 === 'number' ? n >= c.a2 : false)); } }
      if (hit === c.not) continue;
      switch (c.c) {
        case 's': {
          let k = 0, did = false, prevEnd = -1;
          const nre = new RegExp(c.re!.source, c.re!.flags + 'g');
          line = line.replace(nre, (...g) => {
            /* (the match's place is the first number after the groups) */
            const at = g.find((x, j) => j > 0 && typeof x === 'number') as number, end = at + g[0].length, after = prevEnd;
            prevEnd = end;
            // an empty match right where the last match ended is not a match (s/a*/X/g on aaa is X, not XX), as in sed
            if (!g[0] && at === after) return '';
            k++; if ((c.nth && (c.g ? k < c.nth : k !== c.nth)) || (!c.g && !c.nth && k > 1)) return g[0]; /* 3g: the third and after */
            did = true; return sedPut(c.rep!, g as string[]);
          });
          if (did && c.p) out += line + '\n'; break;
        }
        case 'y': line = [...line].map(ch => { const i = [...c.y![0]].indexOf(ch); return i < 0 ? ch : [...c.y![1]][i]; }).join(''); break;
        case 'd': del = true; break;
        case 'p': out += line + '\n'; break;
        case '=': out += `${n}\n`; break;
        case 'a': after += c.text + '\n'; break;
        case 'i': out += c.text + '\n'; break;
        // over a range the text replaces the whole range: written once, when the range ends
        case 'c': if (c.a2 === undefined || c.not || !active.get(c)) out += c.text + '\n'; del = true; break;
        case 'h': hold = line; break; case 'H': hold += '\n' + line; break; case 'g': line = hold; break; case 'G': line += '\n' + hold; break; case 'x': [line, hold] = [hold, line]; break;
        case 'q': if (!quiet) out += line + '\n'; out += after; break outer;
        // n: the line goes out (unless -n) and the next one comes in; with no next line sed ends there
        case 'n': if (!quiet) out += line + '\n'; out += after; after = ''; if (n >= ls.length) break outer; tick(); n++; line = ls[n - 1]; last = n === ls.length; break;
        // l: the line with what cannot be seen written out (\t, \033…) and a $ at its end
        case 'l': out += [...line].map(ch => { const k = ch.codePointAt(0)!; return ch === '\\' ? '\\\\' : ch === '\t' ? '\\t' : ch === '\b' ? '\\b' : ch === '\f' ? '\\f' : ch === '\r' ? '\\r' : ch === '\v' ? '\\v' : ch === '\x07' ? '\\a' : k < 32 || k === 127 ? '\\' + k.toString(8).padStart(3, '0') : ch; }).join('') + '$\n'; break;
      }
      if (del) break;
    }
    if (!del && !quiet) out += line + '\n';
    out += after;
  }
  return out;
}
/** awk in a worker of its own where there are workers (the window keeps drawing; Ctrl+C and the line's time limit stop
 *  it for real); in place, as before, where there are none (the tests). */
async function awkOff(prog: string, ins: { name: string; text: string }[], fs: string | undefined, vars: Record<string, string>, sh: Shell): Promise<ReturnType<typeof runAwk>> {
  if (typeof Worker === 'undefined') return runAwk(prog, ins, { fs, vars, tick: () => sh.tick() });
  const { steps, ms } = sh.budget();
  const w = new Worker(new URL('./awk.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((ok, no) => {
      const watch = setInterval(() => { if (sh.stopped) no(new ShError('^C')); }, 100);
      const late = setTimeout(() => no(new ShError('stopped: it ran for more than a minute')), ms);
      const done = () => { clearInterval(watch); clearTimeout(late); };
      w.onmessage = (e: MessageEvent<{ out?: string; err?: string; files?: [string, string][]; adds?: string[]; code?: number; error?: string }>) => {
        done();
        const d = e.data;
        if (d.error !== undefined) no(/^stopped/.test(d.error) ? new ShError(d.error) : new Error(d.error));
        else ok({ out: d.out ?? '', err: d.err ?? '', files: new Map(d.files ?? []), adds: new Set(d.adds ?? []), code: d.code ?? 0 });
      };
      w.onerror = ev => { done(); ev.preventDefault(); no(new Error('awk stopped unexpectedly')); };
      w.postMessage({ prog, ins, fs, vars, steps });
    });
  } finally { w.terminate(); }
}
builtin(['awk', 'gawk'], 'awk [-F sep] [-v name=value] \'program\' [files]', 'The awk language: patterns and actions, fields $1 $2 … $NF, BEGIN and END, printf and arrays.', async (a, io, sh) => {
  const { f, rest } = take('awk', a);
  const vars: Record<string, string> = {};
  // -v may repeat: read them all from the raw words
  for (let i = 0; i < a.length; i++) if (a[i] === '-v' && a[i + 1]) { const [k, ...v] = a[i + 1].split('='); vars[k] = unescape(v.join('=')); } else if (a[i].startsWith('-v') && a[i].length > 2) { const [k, ...v] = a[i].slice(2).split('='); vars[k] = unescape(v.join('=')); }
  let prog: string | undefined;
  if (f.has('f')) for (const name of f.get('f')!.split('\n')) { const t = await sh.fs.read(await sh.at(name)); if (t === null) throw new ShError(`${name}: no such file`); prog = `${prog === undefined ? '' : `${prog}\n`}${t}`; }
  else prog = rest.shift();
  need(prog, 'give a program, for example: awk \'{print $1}\' notes.txt');
  const files = rest.filter(x => !/^[A-Za-z_]\w*=/.test(x));
  rest.filter(x => /^[A-Za-z_]\w*=/.test(x)).forEach(x => { const [k, ...v] = x.split('='); vars[k] = v.join('='); });
  const fsRaw = f.get('F'), fs = fsRaw === undefined ? undefined : fsRaw === 't' || fsRaw === '\\t' ? '\t' : fsRaw;
  const before = sh.faults, ins = files.length ? await inputs(sh, files, io) : io.stdin !== null ? [{ name: '', text: io.stdin }] : [];
  const r = await awkOff(prog!, ins ?? [], fs, vars, sh);
  io.out(r.out); if (r.err) io.err(r.err);
  let code = r.code;
  /* (print > "f" with an input that was not whole: the files it would write stay as they are) */
  if (r.files.size && (sh.faults > before || (io.bad && !files.length))) { io.err(`awk: ${[...r.files.keys()].join(', ')}: not written: something it needed could not be read\n`); return code || 2; }
  for (const [name, text] of r.files) { const p = await sh.at(name); if (!(await sh.fs.write(p, text, r.adds.has(name)))) { io.err(notWritten(sh, name, p)); code = 2; } }
  return code;
});
/** Said when a command keeps from writing a file because what was piped into it was cut short by an error. */
const notWhole = (cmd: string, file: string) => `${cmd}: ${file}: not written: a command before it could not read a file, or ended with an error\n`;
builtin('sort', 'sort [-r] [-n] [-u] [-f] [-h] [-k N] [-t sep] file…', 'Sorts lines: -n by number, -r the other way, -u once each, -k by a column.', async (a, io, sh) => {
  const { f, rest } = take('sort', a);
  const before = sh.faults, ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  // an input that could not be read: nothing is sorted and -o's file is left as it was
  if (sh.faults > before) return 2;
  if (f.has('o') && io.bad && !rest.length) { io.err(notWhole('sort', f.get('o')!)); return 2; }
  let ls = ins.flatMap(x => lines(x.text));
  // -k 2 (field 2 to the end), -k 2,3 (fields 2 to 3), -k 2.3 (field 2 from its third character); n, r after a field
  // -k more than once: the first decides, the next where those are the same. A key's own letters stand for it alone; one
  // with none goes by the options
  const sep = f.get('t'), pos = (x?: string) => { const m = /^(\d+)(?:\.(\d+))?/.exec(x ?? ''); return m ? { f: Number(m[1]), ch: Number(m[2] ?? 0) } : null; };
  const all = [...'bfghnrV'].filter(c => f.has(c)).join('');
  const keys = (f.get('k') ?? '').split('\n').map(spec => { const [k, kEnd] = spec.split(','), own = spec.replace(/[^a-zA-Z]/g, ''); if (f.has('k') && !pos(k)?.f) throw new ShError(`-k takes a column's number, not "${spec}"`); return { ks: pos(k), ke: pos(kEnd), how: own || all }; });
  type Key = typeof keys[number];
  const keyOf = (l: string, { ks, ke, how }: Key) => {
    // -b: blanks at the start do not count
    if (!ks) return how.includes('b') ? l.replace(/^[ \t]+/, '') : l;
    const parts = sep ? l.split(sep) : l.trim().split(/\s+/), last = ke ? ke.f : parts.length;
    const sel = parts.slice(ks.f - 1, last);
    if (sel.length && ks.ch > 1) sel[0] = sel[0].slice(ks.ch - 1);
    if (sel.length && ke?.ch && ke.f >= ks.f) sel[sel.length - 1] = sel[sel.length - 1].slice(0, ke.f === ks.f && ks.ch > 1 ? ke.ch - ks.ch + 1 : ke.ch);
    return sel.join(sep ?? ' ');
  };
  // 1.5K, 20M, 3G; anything that is not a size sorts first, as 0 (never as "not a number", which sorts at random)
  const human = (s: string) => { const m = /^\s*(\d+(?:\.\d+)?)\s*([KMGTP]?)/i.exec(s); return m ? Number(m[1]) * 1024 ** ' KMGTP'.indexOf((m[2] || ' ').toUpperCase()) : 0; };
  const plain = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  // -g (numbers such as 1e3 too) sorts by number as -n does
  const byKey = (x: string, y: string, key: Key) => {
    const a1 = keyOf(x, key), b1 = keyOf(y, key), how = key.how;
    const c = how.includes('h') ? human(a1) - human(b1) : /[ng]/.test(how) ? (parseFloat(a1) || 0) - (parseFloat(b1) || 0) : how.includes('V') ? a1.localeCompare(b1, undefined, { numeric: true }) : how.includes('f') ? plain(a1.toUpperCase(), b1.toUpperCase()) : plain(a1, b1);
    return how.includes('r') ? -c : c;
  };
  const byKeys = (x: string, y: string) => { for (const key of keys) { const c = byKey(x, y, key); if (c) return c; } return 0; };
  // lines whose keys are the same go by the whole line (as sort's last comparison); with -u or -s there is none, so they
  // keep the order they came in and -u keeps the first
  const cmp = (x: string, y: string) => byKeys(x, y) || (f.has('u') || f.has('s') ? 0 : f.has('r') ? plain(y, x) : plain(x, y));
  // -c: only checks the order, says the first line out of it, and sorts nothing
  if (f.has('c') || f.has('C')) { for (let k = 1; k < ls.length; k++) { const c = cmp(ls[k - 1], ls[k]); if (c > 0 || (c === 0 && f.has('u'))) { if (!f.has('C')) io.err(`sort: ${ins.length === 1 ? ins[0].name : '-'}:${k + 1}: disorder: ${ls[k]}\n`); return 1; } } return 0; }
  ls.sort(cmp);
  // -u keeps one line per key: with -n, 01 and 1 are the same number
  const same = (x: string, y: string) => !byKeys(x, y);
  if (f.has('u')) ls = ls.filter((l, i) => i === 0 || !same(l, ls[i - 1]));
  const text = join(ls);
  /* (files with Windows line ends keep them) */
  if (f.has('o')) { const p = await sh.at(f.get('o')!); if (!(await sh.fs.write(p, ins.every(x => x.text.includes('\r\n') && !/(^|[^\r])\n/.test(x.text)) ? text.replace(/\n/g, '\r\n') : text))) { io.err(notWritten(sh, f.get('o')!, p)); return 2; } return 0; }
  io.out(text); return 0;
});
builtin('uniq', 'uniq [-c] [-d] [-u] [-i] [-f N] [-s N] [-w N] file', 'Folds repeated lines next to each other: -c counts them, -d only repeated, -u only single; -f skips fields, -s characters, -w compares only so many.', async (a, io, sh) => {
  const { f, rest } = take('uniq', a), before = sh.faults;
  // uniq in out: the second file is where the result goes (a third is a mistake: uniq *.txt wrote over the second)
  need(rest.length <= 2, 'takes one file, and one to write to: uniq in.txt out.txt');
  const ins = await inputs(sh, rest.slice(0, 1), io); if (!ins) throw new ShError(noInput);
  const outFile = rest[1]; let buf = '';
  /* (uniq missing.txt out.txt emptied out.txt) */
  if (sh.faults > before) return 1;
  if (outFile !== undefined && io.bad && rest[0] === '-') { io.err(notWhole('uniq', outFile)); return 1; }
  const emit = (s: string) => { if (outFile !== undefined) buf += s; else io.out(s); };
  // what is compared: -f N fields (blanks, then what is not blank) skipped, then -s N characters, then -w N at most
  const skipF = f.has('f') ? whole(f.get('f')!, 'f') : 0, skipC = f.has('s') ? whole(f.get('s')!, 's') : 0, width = f.has('w') ? whole(f.get('w')!, 'w') : Infinity;
  const keyOf = (l: string) => { let k = l; for (let n = 0; n < skipF; n++) k = k.replace(/^[ \t]*[^ \t]*/, ''); const c = [...k].slice(skipC); return (width === Infinity ? c : c.slice(0, width)).join(''); };
  const ls = lines(ins[0]?.text ?? ''), same = (x: string, y: string) => { const p = keyOf(x), q = keyOf(y); return f.has('i') ? p.toLowerCase() === q.toLowerCase() : p === q; };
  for (let i = 0; i < ls.length;) {
    let j = i + 1; while (j < ls.length && same(ls[j], ls[i])) j++;
    const n = j - i;
    if ((!f.has('d') || n > 1) && (!f.has('u') || n === 1)) emit(`${f.has('c') ? `${String(n).padStart(7)} ` : ''}${ls[i]}\n`);
    i = j;
  }
  if (outFile !== undefined) { const p = await sh.at(outFile); if (!(await sh.fs.write(p, buf))) { io.err(notWritten(sh, outFile, p)); return 1; } }
  return 0;
});
builtin('cut', 'cut -d sep -f 1,3-5 | -c 1-10 file', 'Keeps some columns (-f, split by -d) or characters (-c).', async (a, io, sh) => {
  const { f, rest } = take('cut', a);
  // -b (bytes) is taken as characters, so a letter is never cut in half
  if (f.has('b') && !f.has('c')) f.set('c', f.get('b')!);
  const spec = f.get('f') ?? f.get('c'); need(spec, 'say which: -f 1,3 (columns) or -c 1-5 (characters)');
  if (!spec!.split(',').every(r => /^(\d+|\d+-\d*|-\d+)$/.test(r) && !/(^|-)0+(-|$)/.test(r) && !(/^\d+-\d+$/.test(r) && Number(r.split('-')[0]) > Number(r.split('-')[1]))))
    throw new ShError(`${spec} is not a list of ${f.has('c') ? 'characters' : 'fields'} (numbers from 1, like 1,3 or 2-4)`);
  // --complement keeps what the list does not name
  const pick = (n: number) => spec!.split(',').some(r => { const [x, y] = r.split('-'); const lo = x ? Number(x) : 1, hi = r.includes('-') ? (y ? Number(y) : Infinity) : lo; return n >= lo && n <= hi; }) !== f.has('complement');
  const d = f.get('d') ?? '\t';
  const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  for (const x of ins) for (const l of lines(x.text)) {
    if (f.has('c')) io.out([...l].filter((_, i) => pick(i + 1)).join('') + '\n');
    else if (!l.includes(d)) { if (!f.has('s')) io.out(l + '\n'); }
    else io.out(l.split(d).filter((_, i) => pick(i + 1)).join(f.get('output-delimiter') ?? d) + '\n');
  }
  return 0;
});
builtin('tr', 'tr [-d] [-s] [-c] set1 [set2]', 'Changes or deletes characters: tr a-z A-Z, tr -d \'\\r\', tr -s \' \'.', (a, io) => {
  const { f, rest } = take('tr', a); if (f.has('C')) f.set('c', '1');
  if (io.stdin === null) throw new ShError('pipe text into tr, for example: cat notes.txt | tr a-z A-Z');
  const expand = (s: string) => { const cls: Record<string, string> = { '[:lower:]': 'abcdefghijklmnopqrstuvwxyz', '[:upper:]': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '[:digit:]': '0123456789', '[:space:]': ' \t\n\r\f\v', '[:alpha:]': 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', '[:punct:]': '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~' }; for (const [k, v] of Object.entries(cls)) s = s.split(k).join(v); s = unescape(s); let o = ''; const c = [...s]; for (let i = 0; i < c.length; i++) { if (c[i + 1] === '-' && c[i + 2] !== undefined) { for (let k = c[i].codePointAt(0)!; k <= c[i + 2].codePointAt(0)!; k++) o += String.fromCodePoint(k); i += 2; } else o += c[i]; } return [...o]; };
  const s1 = expand(rest[0] ?? ''), s2 = expand(rest[1] ?? ''), inSet = (ch: string) => s1.includes(ch) !== f.has('c');
  let out = '';
  for (const ch of io.stdin) {
    if (f.has('d') && inSet(ch)) continue;
    let o = ch;
    if (!f.has('d') && s2.length && inSet(ch)) o = f.has('c') ? s2[s2.length - 1] : s2[Math.min(s1.indexOf(ch), s2.length - 1)];
    if (f.has('s') && out.endsWith(o) && (s2.length ? s2 : s1).includes(o)) continue;
    out += o;
  }
  io.out(out); return 0;
});
builtin('rev', 'rev file', 'Writes each line backwards.', async (a, io, sh) => { const ins = await inputs(sh, a, io); if (!ins) throw new ShError(noInput); for (const x of ins) io.out(join(lines(x.text).map(l => [...l].reverse().join('')))); return 0; });
builtin('nl', 'nl [-b a] file', 'Numbers the lines that have text (-b a: every line).', async (a, io, sh) => {
  const { f, rest } = opts(a, 'b', { 'body-numbering': 'b' }); only('nl', f, 'b'); const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  const style = f.get('b') ?? 't';
  if (!/^[atn]$/.test(style)) throw new ShError('-b takes a (every line), t (lines with text) or n (none)');
  // a line not numbered keeps the room the number would take, as nl writes it
  let k = 0; for (const x of ins) io.out(join(lines(x.text).map(l => (style === 'a' || (style === 't' && l.trim()) ? `${String(++k).padStart(6)}\t${l}` : `${' '.repeat(7)}${l}`)))); return 0;
});
builtin('tee', 'tee [-a] file', 'Writes what comes in to a file and passes it on.', async (a, io, sh) => { const { f, rest } = take('tee', a), t = io.stdin; if (t === null) throw new ShError('pipe text into tee, for example: sort notes.txt | tee sorted.txt'); let r = 0; if (io.bad && rest.length) { io.out(t); io.err(notWhole('tee', rest.join(', '))); return 1; } for (const x of rest) { const p = await sh.at(x); if (!(await sh.fs.write(p, t, f.has('a')))) { io.err(notWritten(sh, x, p)); r = 1; } } io.out(t); return r; });
builtin('xargs', 'xargs [-n N] [-I {}] [-0] [-d sep] [-r] [-t] command', 'Runs a command with the words piped in as its arguments.', async (a, io, sh) => {
  /* its own options end where the command's name begins: what follows is the command's (xargs rm -i, xargs head -n 1) */
  const f = new Map<string, string>(), LONG: Record<string, string> = { '--null': '-0', '--no-run-if-empty': '-r', '--verbose': '-t', '--max-args': '-n', '--max-procs': '-P', '--delimiter': '-d', '--replace': '-I' };
  let k = 0;
  for (; k < a.length && /^-./.test(a[k]); k++) {
    if (a[k] === '--') { k++; break; }
    const eq = a[k].indexOf('='), long = a[k].startsWith('--') ? LONG[eq < 0 ? a[k] : a[k].slice(0, eq)] : a[k]; if (!long) throw new ShError(`${a[k]} is not an option it has here (help xargs lists them)`);
    const o = a[k].startsWith('--') && eq >= 0 ? long + a[k].slice(eq + 1) : long;
    for (let c = 1; c < o.length; c++) {
      if ('nIdP'.includes(o[c])) { const v = o.slice(c + 1) || a[++k]; if (v === undefined) throw new ShError(`-${o[c]} needs a value`); f.set(o[c], v); break; }
      if (!'0rt'.includes(o[c])) throw new ShError(`-${o[c]} is not an option it has here (help xargs lists them)`);
      f.set(o[c], '1');
    }
  }
  const rest = a.slice(k);
  // -0 and -d split on that character only; otherwise words, where 'my file.txt', "my file.txt" and my\ file.txt
  // stay one
  const words = (t: string) => { const out: string[] = []; let cur = '', q = '', has = false; for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === q) q = ''; else cur += ch; continue; } if (ch === '"' || ch === "'") { q = ch; has = true; continue; } if (ch === '\\' && i + 1 < t.length) { cur += t[++i]; has = true; continue; } if (/\s/.test(ch)) { if (cur || has) out.push(cur); cur = ''; has = false; continue; } cur += ch; }
    /* (as GNU's: a name with an ' in it, it's.txt, would run into the names after it) */
    if (q) throw new ShError(`a quote (${q}) in what came in is not closed: use -0 or -d '\\n' for names with quotes`);
    if (cur || has) out.push(cur); return out; };
  const t = io.stdin ?? '';
  // -0 and -d keep empty items between separators (as GNU xargs does); only the one after the last separator goes
  const parts = (sep: string) => { const x = t.split(sep); if (x[x.length - 1] === '') x.pop(); return x; };
  const items = f.has('0') ? parts('\0') : f.has('d') ? parts(unescape(f.get('d')!)) : f.has('I') ? t.split(/\r?\n/).filter(Boolean) : words(t);
  const cmd = rest.length ? rest : ['echo'];
  let r = 0;
  if (f.has('r') && !items.length) return 0;
  const call = (args: string[]) => { sh.tick(); if (f.has('t')) io.err(`${[cmd[0], ...args].join(' ')}\n`); return sh.call(cmd[0], args, { stdin: null, out: io.out, err: io.err, piped: io.piped }); };
  if (f.has('I')) { const ph = f.get('I')!; for (const it of items) r = await call(cmd.slice(1).map(w => w.split(ph).join(it))) || r; return r; }
  if (f.has('n')) need(whole(f.get('n')!, 'n') >= 1, '-n takes a number of 1 or more');
  const n = Number(f.get('n') ?? items.length) || items.length || 1;
  for (let i = 0; i < Math.max(1, items.length); i += n) r = await call([...cmd.slice(1), ...items.slice(i, i + n)]) || r;
  return r;
});
builtin('seq', 'seq [first [step]] last', 'Counts: seq 5, seq 2 10, seq 0 5 100.', (a, io, sh) => {
  // -s takes the separator; -w (pad with zeros to one width) takes nothing
  const { f, rest } = opts(a, 's', { separator: 's', 'equal-width': 'w' });
  const nums = rest.map(Number); if (!nums.length || nums.some(Number.isNaN)) throw new ShError('give numbers, for example seq 1 10');
  const [first, step, last] = nums.length === 1 ? [1, 1, nums[0]] : nums.length === 2 ? [nums[0], 1, nums[1]] : nums;
  if (!step) throw new ShError('the step cannot be 0');
  const out: string[] = [], dp = Math.max(...[first, step].map(v => (String(v).split('.')[1] ?? '').length));
  for (let v = first; step > 0 ? v <= last + 1e-9 : v >= last - 1e-9; v += step) { sh.tick(); out.push(v.toFixed(dp)); if (out.length > 1_000_000) throw new ShError('that is more than 1,000,000 numbers: count in parts'); }
  const w = f.has('w') ? Math.max(...out.map(s => s.length)) : 0;
  // nothing to count (seq 5 1) prints nothing, not an empty line
  if (out.length) io.out(out.map(s => s.padStart(w, '0')).join(f.get('s') ?? '\n') + '\n'); return 0;
});
builtin('shuf', 'shuf [-n N] [-o out] file', 'Puts lines in a random order.', async (a, io, sh) => { const { f, rest } = take('shuf', a), before = sh.faults; const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput); const ls = ins.flatMap(x => lines(x.text)); for (let i = ls.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ls[i], ls[j]] = [ls[j], ls[i]]; } const text = join(ls.slice(0, f.has('n') ? Math.max(0, whole(f.get('n')!, 'n')) : ls.length)); if (!f.has('o')) { io.out(text); return 0; }
  const to = f.get('o')!, p = await sh.at(to); if (sh.faults > before || (io.bad && !rest.length)) { io.err(notWhole('shuf', to)); return 1; } if (!(await sh.fs.write(p, text))) { io.err(notWritten(sh, to, p)); return 1; } return 0; });
builtin('paste', 'paste [-d sep] [-s] files', 'Puts lines of files side by side.', async (a, io, sh) => {
  const { f, rest } = take('paste', a); const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  // -d is a list of separators used in turn (-d ',;': a,b;c), not one separator
  const ds = [...unescape(f.get('d') ?? '\t')], cols = ins.map(x => lines(x.text));
  // each - takes the next line of what is piped in, in turn (seq 6 | paste - - gives 1 2, 3 4, 5 6), as paste reads
  // one input: not the whole of it again for every -
  const dash = rest.map((r, k) => (r === '-' ? k : -1)).filter(k => k >= 0);
  if (dash.length > 1 && !f.has('s')) { const all = cols[dash[0]]; dash.forEach((k, j) => { cols[k] = all.filter((_, n) => n % dash.length === j); }); }
  const glue = (cells: string[]) => cells.reduce((acc, c, k) => (k ? acc + (ds.length ? ds[(k - 1) % ds.length] : '') + c : c), '');
  if (f.has('s')) { io.out(cols.map(glue).join('\n') + '\n'); return 0; }
  const n = Math.max(...cols.map(c => c.length)); for (let i = 0; i < n; i++) io.out(glue(cols.map(c => c[i] ?? '')) + '\n'); return 0;
});
builtin('column', 'column -t [-s sep] file', 'Lines the columns up.', async (a, io, sh) => {
  const { f, rest } = take('column', a); const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  const rows = ins.flatMap(x => lines(x.text)).map(l => (f.has('s') ? l.split(new RegExp(`[${f.get('s')!.replace(/[\]\\^-]/g, '\\$&')}]`)) : l.trim().split(/\s+/)));
  const w: number[] = []; rows.forEach(r => r.forEach((c, i) => { w[i] = Math.max(w[i] ?? 0, [...c].length); }));
  io.out(join(rows.map(r => r.map((c, i) => (i === r.length - 1 ? c : c + ' '.repeat(w[i] + 2 - [...c].length))).join('').trimEnd()))); return 0;
});
builtin('fold', 'fold [-w N] [-s] file', 'Wraps long lines.', async (a, io, sh) => {
  const { f, rest } = take('fold', a); const W = whole(f.get('w') ?? '80', 'w'); need(W > 0, 'the width is 1 or more'); const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  // counted and cut in characters (an emoji is one, never split in half)
  for (const x of ins) for (const l of lines(x.text)) { let s = [...l]; while (s.length > W) { let cut = W; if (f.has('s')) { const sp = s.slice(0, W).lastIndexOf(' '); if (sp > 0) cut = sp + 1; } io.out(s.slice(0, cut).join('') + '\n'); s = s.slice(cut); } io.out(s.join('') + '\n'); }
  return 0;
});
builtin('diff', 'diff [-u] a b', 'Shows what changed between two files.', async (a, io, sh) => {
  const { f, rest } = take('diff', a); need(rest.length === 2, 'give two files: diff old.txt new.txt');
  const [x, y] = await Promise.all(rest.map(async r => sh.fs.read(await sh.at(r))));
  if (x === null || y === null) throw new ShError(`${x === null ? rest[0] : rest[1]}: no such file`);
  const { myers } = await import('../inspect/diff');
  const parts = myers(lines(x), lines(y)); if (parts.every(p => p.k === 'same')) return 0;
  if (f.has('u')) { io.out(`--- ${rest[0]}\n+++ ${rest[1]}\n${unified(parts)}`); return 1; }
  for (const p of parts) if (p.k !== 'same') io.out(`${p.k === 'add' ? '> ' : '< '}${p.s}\n`);
  return 1;
});
/** The hunks of a unified diff (@@ -a,b +c,d @@ and three lines round each change), as patch and git apply read them. */
export function unified(parts: { k: 'same' | 'add' | 'del'; s: string }[], ctx = 3): string {
  const at: { o: number; n: number }[] = []; let o = 0, n = 0;
  for (const p of parts) { at.push({ o, n }); if (p.k !== 'add') o++; if (p.k !== 'del') n++; }
  const changed = parts.map((p, k) => (p.k === 'same' ? -1 : k)).filter(k => k >= 0);
  let out = '';
  for (let g = 0; g < changed.length;) {
    let last = g;
    // changes closer than twice the context share one hunk
    while (last + 1 < changed.length && changed[last + 1] - changed[last] <= 2 * ctx) last++;
    const from = Math.max(0, changed[g] - ctx), to = Math.min(parts.length, changed[last] + ctx + 1), slice = parts.slice(from, to);
    const oc = slice.filter(p => p.k !== 'add').length, nc = slice.filter(p => p.k !== 'del').length;
    const range = (start: number, count: number) => (count === 1 ? `${start + 1}` : `${count ? start + 1 : start},${count}`);
    out += `@@ -${range(at[from].o, oc)} +${range(at[from].n, nc)} @@\n` + slice.map(p => `${p.k === 'add' ? '+' : p.k === 'del' ? '-' : ' '}${p.s}\n`).join('');
    g = last + 1;
  }
  return out;
}
builtin('comm', 'comm [-1] [-2] [-3] a b', 'Lines only in a, only in b, and in both (sorted files).', async (a, io, sh) => {
  /* (-12 looks like a number to the flag reader) */
  const f = new Set(a.filter(x => /^-[123]+$/.test(x)).join('')), rest = a.filter(x => !/^-[123]+$/.test(x)); need(rest.length === 2, 'give two sorted files');
  const [x, y] = await Promise.all(rest.map(async r => { const s = await sh.fs.read(await sh.at(r)); if (s === null) throw new ShError(`${r}: no such file`); return lines(s); }));
  let i = 0, j = 0;
  const col = (n: 1 | 2 | 3, s: string) => { if (f.has(String(n))) return; const pad = [1, 2].filter(k => k < n && !f.has(String(k))).length; io.out('\t'.repeat(pad) + s + '\n'); };
  while (i < x.length || j < y.length) { if (j >= y.length || (i < x.length && x[i] < y[j])) col(1, x[i++]); else if (i >= x.length || y[j] < x[i]) col(2, y[j++]); else { col(3, x[i]); i++; j++; } }
  return 0;
});

// ---------------------------------------------------------------- fingerprints
for (const [name, alg] of [['sha256sum', 'SHA-256'], ['sha1sum', 'SHA-1'], ['sha512sum', 'SHA-512'], ['md5sum', 'MD5']] as const) {
  builtin(name, `${name} file…`, `The ${alg} fingerprint of files or piped text.`, async (a, io, sh) => {
    const { sha, md5 } = await import('../inspect/hash');
    /* (-c checks a list in sha256sum: not known here, and refused, not passed over as a file that is not there) */
    const { rest } = take(name, a), files = rest.length ? rest : ['-']; let r = 0;
    for (const x of files) {
      let bytes: Uint8Array;
      if (x === '-') bytes = new TextEncoder().encode(io.stdin ?? '');
      else { const b = await fileBytes(sh, x, io); if (!b) { r = 1; continue; } bytes = b; }
      io.out(`${alg === 'MD5' ? md5(bytes) : await sha(alg, bytes)}  ${x}\n`);
      // an open file with changes not saved: the fingerprint is of the file as it is now, and changes when it is saved
      if (x !== '-' && (sh.fs as { dirty?(p: string): boolean }).dirty?.(sh.path(x))) io.err(`${x}: not saved yet; this fingerprint changes when you save it\n`);
    }
    return r;
  });
}
builtin('base64', 'base64 [-d] [file]', 'Base64 of a file or piped text; -d turns it back.', async (a, io, sh) => {
  const { f, rest } = take('base64', a), w = whole(f.get('w') ?? '76', 'w');
  const ins = await inputs(sh, rest, io); if (!ins) throw new ShError(noInput);
  const { b64enc, b64dec } = await import('./parse');
  for (const x of ins) io.out(f.has('d') ? b64dec(x.text) : w > 0 ? join(b64enc(x.text).match(new RegExp(`.{1,${w}}`, 'g')) ?? []) : b64enc(x.text));
  return 0;
});

// ---------------------------------------------------------------- help
builtin(['help', 'man'], 'help [command]', 'Lists the commands, or explains one.', (a, io, sh) => {
  if (a[0]) {
    const h = HELP[a[0]] ?? (sh.app[a[0]] ? [sh.app[a[0]].usage, sh.app[a[0]].help] : null);
    if (!h) { io.err(`${a[0]}: no such command\n`); return 1; }
    io.out(`${h[0]}\n    ${h[1]}\n`); return 0;
  }
  const app = Object.entries(sh.app).filter(([k, v]) => v.help && !['grepdocs', 'seddoc', 'wcdoc', 'page'].includes(k));
  io.out('PDF work\n' + app.map(([, v]) => `  ${v.usage.padEnd(34)}${v.help}`).join('\n') + '\n\n');
  const seen = new Set<string>(), rows: string[] = [];
  for (const [k, [u, h]] of Object.entries(HELP)) { if (seen.has(u)) continue; seen.add(u); if (['tac', ':', 'unalias', 'egrep', 'fgrep', 'gawk'].includes(k)) continue; rows.push(`  ${u.slice(0, 33).padEnd(34)}${h}`); }
  io.out('Text and files\n' + rows.join('\n') + '\n\n');
  io.out('Join commands with | (pipe), ; && ||; keep output with > file or >> file. /files holds the open files (read-only), ~ is your own folder.\nVariables: x=5; echo $x · loops: for f in *.txt; do wc -l "$f"; done · if [ -f a.txt ]; then …; fi · $(command) · $((1+2))\n\n');
  io.out(`Different from bash
  A line (or a script) is read to its end first. An option, a test, or a part of a sed or awk script that is not known here is said, and nothing of the line runs.
  Not known: lists a=(x y), << text, <( ), \${x^^}, set -x. A name with ( ) goes in quotes.
  A command that could not read one of its files writes nothing: sort missing.txt > all.txt leaves all.txt as it was. So do tee, sort -o, uniq, awk and sed -i.
  Several files after sed -i are changed only when all of them could be read.
  * and ls give names in the order of their letters' codes: capitals first, f10 before f2.
  In a mounted folder nothing is replaced: a name that is there gets (2). A command with & at its end is waited for.
`);
  return 0;
});

// a command that could not read one of its files ends with 1 (2 if it says so itself), like GNU tools
/* (not the ones that run other commands: they end as the last of those did) */
for (const [name, fn] of Object.entries(BUILTINS)) if (!['sh', 'bash', 'source', '.', 'time', 'xargs'].includes(name)) {
  BUILTINS[name] = async (a, io, sh) => {
    const before = sh.faults;
    const r = await fn(a, io, sh);
    return r === 0 && sh.faults > before ? 1 : r;
  };
}

const quote = (s: string) => (/^[\w./:@%+-]*$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
export { parseSedScript, sedRun };
