// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
/* the app round the Terminal: open files are lists of page names here, and what goes out of it is written down */
type Doc = { id: string; name: string; was: string[][]; at: number };
const app = vi.hoisted(() => ({ docs: [] as { id: string; name: string; was: string[][]; at: number }[], active: '', saved: [] as string[], answer: null as null | 'save' | 'discard', asked: 0 }));
vi.mock('../src/app/state', () => {
  const get = (id: string) => Object.assign(app.docs.find(d => d.id === id)!, { revisions: [], cursor: 0 }), enc = (p: string[]) => new TextEncoder().encode(p.join(' '));
  return {
    renderer: {}, refresh: () => undefined, state: { get activeDoc() { return app.active || null; }, workspace: 'home', prefs: {}, search: {} },
    controller: {
      list: () => app.docs, get, isDirty: () => false, current: (id: string) => { const d = get(id); return { id: d.at, at: 0, bytes: enc(d.was[d.at]), pageCount: d.was[d.at].length }; },
      apply: async (id: string, op: (p: string[]) => string[]) => { const d = get(id); d.was = [...d.was.slice(0, d.at + 1), op(d.was[d.at])]; d.at++; },
      undo: (id: string) => { const d = get(id); if (!d.at) return false; d.at--; return true; }, redo: () => false, restore: (id: string, at: number) => { get(id).at = at; return true; },
    },
  };
});
vi.mock('../src/core/ops', () => {
  const dec = (b: Uint8Array) => new TextDecoder().decode(b), enc = (s: string) => new TextEncoder().encode(s);
  return {
    rotate: (p: number[], deg: number) => (x: string[]) => x.map((n, i) => (p.includes(i) ? `${n}@${deg}` : n)), deletePages: (p: number[]) => (x: string[]) => x.filter((_, i) => !p.includes(i)), reverse: () => (x: string[]) => [...x].reverse(),
    extract: async (b: Uint8Array, p: number[]) => enc(p.map(i => dec(b).split(' ')[i]).join(' ')), merge: (l: { bytes: Uint8Array }[]) => ({ run: async (first: Uint8Array) => enc([first, ...l.map(x => x.bytes)].map(dec).join(' ')) }),
  };
});
vi.mock('../src/app/actions', () => ({
  openFiles: async (l: { name: string; bytes: Uint8Array }[]) => l.map(f => { const id = `n${app.docs.length}`; app.docs.push({ id, name: f.name, was: [new TextDecoder().decode(f.bytes).split(' ')], at: 0 }); return id; }),
  saveActive: async () => { app.saved.push('over its own file'); return true; }, switchDoc: (id: string) => { app.active = id; }, closeDoc: async () => true,
}));
vi.mock('../src/app/native', async real => ({ ...(await real<object>()), isTauri: () => false, keepFile: async (name: string) => { app.saved.push(name); return 'download'; } }));
vi.mock('../src/app/doc-tests', () => ({ mayPublish: async () => true }));
vi.mock('../src/office/hidden-slides', () => ({ hiddenSlides: () => [] }));
vi.mock('../src/inspect/doc-tests', () => ({ signatureLost: async () => '' }));
vi.mock('../src/app/form', async real => ({ ...(await real<object>()), askUnsaved: async () => { app.asked++; return app.answer; } }));
vi.mock('../src/terminal/unattended', async real => ({ ...(await real<object>()), runUnattended: async (tool: string, id: string) => {
  if (tool === 'pdf-to-markdown') return { changed: false, failed: false, outputs: [{ name: 'A.md', bytes: new TextEncoder().encode('made\n') }] };
  const { controller } = await import('../src/app/state'); await controller.apply(id, ((p: string[]) => p.slice(1)) as never); return { changed: true, failed: false, outputs: [] };
} }));
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders, type Mounted } from '../src/terminal/vfs';
import { runAwk } from '../src/terminal/awk';

/* What the Terminal does to files, line by line. The answers are those of bash and GNU's tools, except where the
   Terminal refuses or keeps a file on purpose (help says where). */
const none = { names: () => [], text: async () => null, size: () => 0, time: () => 0 };
async function make(files: Record<string, string> = {}, mnt?: Mounted) {
  const fs = new Folders(none, undefined, mnt), sh = new Shell(fs); sh.cwd = '/home';
  for (const [k, v] of Object.entries(files)) { if (k.includes('/')) await fs.mkdir(`/home/${k.replace(/\/[^/]*$/, '')}`); if (!k.endsWith('/')) await fs.write(`/home/${k}`, v); }
  const run = async (line: string) => { let out = '', err = ''; const code = await sh.run(line, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { code, out, err }; };
  const left = () => Object.fromEntries([...fs.home].filter(([k]) => k !== '/home').map(([k, v]) => [k.slice(6), 'text' in v ? v.text : '(folder)']));
  return { sh, fs, run, left };
}
const AB = { 'a.txt': 'one\none\ntwo\n', 'b.txt': 'b\n' };

describe('a line that is not understood does nothing', () => {
  for (const line of [
    'rm b.txt; cat report (1).txt', 'rm a.txt report (1).txt', 'rm b.txt (x)', 'rm b.txt; a=(1 2)', 'rm b.txt; echo ${x^^}', 'rm b.txt; echo $(cat a.txt',
    'rm b.txt; cat << END', 'rm b.txt; diff <(ls) <(ls)', 'rm b.txt; echo hi 3> a.txt', 'rm b.txt; echo $(echo x (y))',
    'rm b.txt; rm --colour a.txt', 'rm b.txt; sed -i s/a/b/x a.txt', "rm b.txt; awk '{ print nothing(1) }' a.txt", 'rm b.txt; set -x', 'rm b.txt; tee --later a.txt',
  ]) it(line, async () => { const s = await make(AB), r = await s.run(line); expect(r.code).not.toBe(0); expect(r.err).not.toBe(''); expect(s.left()).toEqual(AB); });
  it('a script file is read whole first', async () => {
    const s = await make({ ...AB, 'x.sh': 'rm b.txt\ncat report (1).txt\n' }); expect((await s.run('sh x.sh')).code).toBe(2); expect(s.left()['b.txt']).toBe('b\n');
  });
  it('what is understood still runs', async () => {
    const s = await make({ 'n (1).txt': 'n\n' });
    expect((await s.run('cat "n (1).txt"; cat n\\ \\(1\\).txt; (echo a); { echo b; }; f() { echo c; }; f; case x in (x) echo d;; esac; ((3>5)) || echo e')).out).toBe('n\nn\na\nb\nc\nd\ne\n');
  });
});

describe('sed', () => {
  const T = 'home/a\nhome/b\n';
  for (const script of ['s/a/home/data/', 's/a/b/x', 's/a/b/gd', '1dp', 's/a/1/ 2d', 's/a/1/=', 's//X/', '//d', 's/a', 's/a/b/gg', 's/a/b/0', 's/a/\\1/', '1,d', '3', '$a', 'p}', '2{p}', 'y/ab/x/'])
    it(`-i '${script}' changes nothing`, async () => { const s = await make({ f: T }), r = await s.run(`sed -i '${script}' f`); expect(r.code).not.toBe(0); expect(s.left()).toEqual({ f: T }); });
  it('-i with n or e run on to it, or no file, changes nothing', async () => {
    const s = await make({ f: T }); for (const l of ['sed -in 1p f', "sed -ie 1d f", 'sed -i 1d']) expect((await s.run(l)).code, l).not.toBe(0); expect(s.left()).toEqual({ f: T });
  });
  it('-i changes no file when one cannot be read', async () => { const s = await make({ f: T }); expect((await s.run('sed -i 1d f gone')).code).toBe(2); expect(s.left()).toEqual({ f: T }); });
  it('the text of a goes to the end of its line', async () => { const s = await make({ f: 'x\n' }); await s.run("sed -i '$a one; two' f"); expect(s.left().f).toBe('x\none; two\n'); });
  for (const [script, out] of [['s/a/b/ ; s/b/c/', 'home/c\nhome/c\n'], ['s/[/]/:/', 'home:a\nhome:b\n'], ['s/a/z/ # why', 'home/z\nhome/b\n'], ['1 d', 'home/b\n'], ['$!d', 'home/b\n'], ['/$/d', ''], ['1,2 d', '']] as const)
    it(`reads ${script}`, async () => { const s = await make({ f: T }); expect((await s.run(`sed '${script}' f`)).out).toBe(out); });
});

describe('what a failed command would write is not written', () => {
  it('awk >> adds to the file', async () => {
    const s = await make({ log: 'old\n', in: 'x\n' }); await s.run("awk '{ print >> \"log\"; print >> \"log\" }' in"); expect(s.left().log).toBe('old\nx\nx\n');
    const r = runAwk('{ print > "a"; print >> "b" }', [{ name: '', text: 'x\n' }]); expect([...r.adds]).toEqual(['b']);
  });
  it('awk with an input that is not there', async () => { const s = await make({ log: 'old\n', in: 'x\n' }); expect((await s.run("awk '{ print > \"log\" }' in gone")).code).not.toBe(0); expect(s.left().log).toBe('old\n'); });
  it('tee --append adds, an option it does not know is refused', async () => {
    const s = await make({ f: 'old\n' }); await s.run('echo new | tee --append f'); expect(s.left().f).toBe('old\nnew\n'); expect((await s.run('echo new | tee --apend f')).code).not.toBe(0); expect(s.left().f).toBe('old\nnew\n');
  });
  for (const line of ['cat gone | tee f', 'uniq gone f', 'uniq d f', 'cat gone | uniq - f', 'cat gone | sort -o f', 'sort gone > f', 'cat a gone > f', 'cat gone | sort > f', 'nosuch > f', 'shuf gone -o f', 'sort < gone | tee f'])
    it(line, async () => { const s = await make({ f: 'keep\n', a: 'a\n', 'd/': '' }), r = await s.run(line); expect(r.code).not.toBe(0); expect(r.err).not.toBe(''); expect(s.left().f).toBe('keep\n'); });
  it('a search that finds nothing, and errors kept in a file, are still written', async () => {
    const s = await make({ f: 'keep\n', a: 'a\n' }); await s.run('grep zz a > f'); expect(s.left().f).toBe(''); await s.run('cat gone > f 2>&1'); expect(s.left().f).toContain('gone');
  });
  it('shuf -o writes its file', async () => { const s = await make({ a: 'a\n' }); await s.run('shuf -o out a'); expect(s.left().out).toBe('a\n'); });
});

describe('exit codes', () => {
  for (const [line, out] of [
    ['x=$(false) || echo failed', 'failed\n'], ['x=$(cat gone) && echo yes; echo $?', '1\n'], ['x=1; echo $?', '0\n'],
    ["sh -c 'false; exit'; echo $?", '1\n'], ["sh -c 'false\nexit'; echo $?", '1\n'], ['(exit 300); echo $?', '44\n'],
    ["printf '%d\\n' abc; echo $?", '0\n1\n'], ["printf '%d %s\\n' 5 abc; echo $?", '5 abc\n0\n'],
  ] as const) it(line, async () => { const s = await make(); expect((await s.run(line)).out).toBe(out); });
  for (const line of ['rm', 'touch', 'mkdir', 'rmdir', 'sha256sum gone', 'md5sum gone', 'sha256sum -c list', 'cd a b', 'cd "my dir" x', 'rmdir -p d'])
    it(`${line} fails`, async () => { const s = await make({ 'a/': '', 'd/': '', list: '' }), r = await s.run(line); expect(r.code).not.toBe(0); expect(r.err).not.toBe(''); expect(s.sh.cwd).toBe('/home'); });
  it('rm -f with nothing to delete is fine', async () => { expect((await (await make()).run('rm -f')).code).toBe(0); });
});

describe('each part of a pipe is a shell of its own', () => {
  it('cd and exit stay in it', async () => {
    const s = await make({ 'd/x': '1\n', x: 'mine\n' }); await s.run('echo a | cd d; rm x'); expect(s.left()).toEqual({ d: '(folder)', 'd/x': '1\n' }); expect(s.sh.cwd).toBe('/home');
    expect((await s.run('echo a | exit 3; echo $?')).out).toBe('3\n');
  });
  it('a command gets the lines the ones before it left', async () => {
    const s = await make({ f: 'head\nb\na\n' });
    expect((await s.run('(read h; echo "$h"; sort) < f')).out).toBe('head\na\nb\n'); expect((await s.run('cat f | { read h; cat; }')).out).toBe('b\na\n'); expect((await s.run('{ head -n 1; sort; } < f')).out).toBe('head\na\nb\n');
  });
});

describe('set', () => {
  for (const [line, out] of [
    ['set -e; false; echo no', ''], ['set -e; false || true; false && true; ! true; if false; then :; fi; echo on', 'on\n'], ['set -e; f() { false; echo in; }; if f; then echo c; fi; f; echo no', 'in\nc\n'],
    ['set -e; x=$(false); echo no', ''], ['set -e; (false; echo on) || echo c', 'on\n'], ['set -e; (false; echo no); echo no', ''], ['set -e; set +e; false; echo on', 'on\n'], ['set -e; { false; echo no; } | cat; echo on', 'on\n'],
    ['set -u; echo ${x:-d}; echo $x; echo no', 'd\n'], ['set -u; rm $1; echo no', ''], ['set -o pipefail; false | true; echo $?', '1\n'], ["sh -e -c 'false; echo no'; echo $?", '1\n'], ["set -e; sh -c 'false; echo child'", 'child\n'],
  ] as const) it(line, async () => { expect((await (await make()).run(line)).out).toBe(out); });
  it('-C keeps a file', async () => { const s = await make(AB); expect((await s.run('set -C; echo x > a.txt')).code).toBe(1); expect(s.left()).toEqual(AB); await s.run('echo x >| a.txt'); expect(s.left()['a.txt']).toBe('x\n'); });
  it('at the prompt, set -e does not close the Terminal', async () => { const s = await make(); await s.run('set -e; false'); expect(s.sh.exited).toBe(false); await s.run('exit'); expect(s.sh.exited).toBe(true); });
});

describe('test, case, names', () => {
  it('-nt -ot -ef -x -L -h', async () => {
    const s = await make({ old: 'o', new: 'n', 'd/': '' }); (s.fs.home.get('/home/old') as { time: number }).time = 1000;
    for (const [t, code] of [['new -nt old', 0], ['old -nt new', 1], ['old -ot new', 0], ['new -nt gone', 0], ['gone -nt new', 1], ['old -ef ./old', 0], ['old -ef new', 1], ['-x d', 0], ['-x old', 1], ['-L old', 1], ['-h old', 1]] as const) expect((await s.run(`[ ${t} ]`)).code, t).toBe(code);
  });
  it('a test that is not known stops the line', async () => {
    const s = await make(AB); for (const l of ['[ -k a.txt ] || rm b.txt', '[ a.txt -newer b.txt ] || rm b.txt', 'x=-k; [ $x a.txt ] || rm b.txt', '[[ -k a.txt ]] || rm b.txt']) expect((await s.run(l)).code, l).not.toBe(0); expect(s.left()).toEqual(AB);
  });
  it('a quoted * in case is a star', async () => {
    const s = await make(); expect((await s.run('case abc in "*") echo star;; a*) echo a;; esac; p="*"; case abc in "$p") echo star;; $p) echo any;; esac')).out).toBe('a\nany\n');
  });
  it('sh -c: the first word after the commands is $0', async () => { const s = await make(); expect((await s.run("sh -c 'echo $0-$1-$#' me A B; sh -c 'echo $0'")).out).toBe('me-A-2\nsh\n'); });
  it('ls and * give the same order, that of the letters', async () => { const s = await make({ f1: '', f10: '', f2: '', B: '', 'b/': '' }); expect((await s.run('ls | cat; echo *')).out).toBe('B\nb\nf1\nf10\nf2\nB b f1 f10 f2\n'); });
  it('mv to /dev/null keeps the file', async () => { const s = await make(AB); expect((await s.run('mv a.txt /dev/null')).code).toBe(1); expect(s.left()).toEqual(AB); });
  it('> goes to one name, never to a pattern', async () => {
    const s = await make(AB); for (const l of ['echo x > *.txt', 'echo x > *.log', 'f="a.txt b.txt"; echo x > $f']) expect((await s.run(l)).code, l).not.toBe(0); expect(s.left()).toEqual(AB);
  });
  it('a ~ in quotes is not the folder', async () => { const s = await make({ 'd/x': '1' }); expect((await s.run('rm -r "~/d"')).code).toBe(1); expect(s.left()['d/x']).toBe('1'); await s.run('rm -r ~/d'); expect(s.left()).toEqual({}); });
});

describe('files with other bytes than text', () => {
  const PHOTO = new Uint8Array([0x89, 0x50, 0, 0xff, 0xfe, 1]), LATIN = new Uint8Array([0x63, 0x61, 0x66, 0xe9]), wrote: [string, number[]][] = [];
  const all: Record<string, Uint8Array> = { 'p.png': PHOTO, 'l.txt': LATIN, 't.txt': new TextEncoder().encode('\ufeffcaf\u00e9\r\n'), 'd.pdf': PHOTO };
  const mnt: Mounted = {
    names: () => ['in', 'out'], files: async n => (n === 'in' ? Object.keys(all) : []), text: async (n, f) => (n !== 'in' || !all[f] ? null : f === 'd.pdf' ? 'page text\n' : new TextDecoder().decode(all[f])), bytes: async (n, f) => (n === 'in' ? all[f] ?? null : null),
    write: async (_n, f, t) => { wrote.push([f, [...new TextEncoder().encode(t)]]); return f; }, writeBytes: async (_n, f, b) => { wrote.push([f, [...b]]); return f; }, writable: n => n === 'out',
  };
  it('copy as they are between mounted folders, and into ~ only as text', async () => {
    const s = await make({}, mnt); expect((await s.run('cp /mnt/in/p.png /mnt/in/d.pdf /mnt/out')).code).toBe(0); expect(wrote).toEqual([['p.png', [...PHOTO]], ['d.pdf', [...PHOTO]]]);
    for (const f of ['p.png', 'l.txt']) expect((await s.run(`cp /mnt/in/${f} ~`)).code, f).toBe(1);
    expect((await s.run('cat /mnt/in/p.png > x.png')).code).toBe(1); expect(s.left()).toEqual({});
    await s.run('cp /mnt/in/t.txt /mnt/in/d.pdf ~'); expect(s.left()).toEqual({ 't.txt': '\ufeffcaf\u00e9\r\n', 'd.txt': 'page text\n' });
  });
});

/* Lines put together at random (always the same ones), each with what a small model of the same commands leaves behind. */
it('600 lines leave the files a model of them leaves', async () => {
  let s = 20261223; const R = (n: number) => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }, pick = <T>(a: readonly T[]) => a[R(a.length)];
  const START: Record<string, string> = { a: 'x1\nx1\ny\n', b: 'b\n', c: 'q', 'my file': 'm\n' }, wrong: string[] = [];
  type M = Map<string, string>;
  const q = (n: string) => (n.includes(' ') ? `"${n}"` : n), ls = (t: string) => { const l = t.split('\n'); if (l.at(-1) === '') l.pop(); return l; }, j = (l: string[]) => l.map(x => `${x}\n`).join('');
  const name = () => pick(['a', 'b', 'c', 'my file', 'gone', 'new']);
  /* a command, and what it does to the files: false when it fails */
  const one = (): [string, (m: M) => boolean] => {
    const f = name(), g = name(), has = (m: M) => m.has(f);
    return pick<() => [string, (m: M) => boolean]>([
      () => [`rm ${q(f)}`, m => m.delete(f)],
      () => [`mv ${q(f)} ${q(g)}`, m => { if (!has(m) || f === g) return false; m.set(g, m.get(f)!); m.delete(f); return true; }],
      () => [`cp ${q(f)} ${q(g)}`, m => { if (!has(m) || f === g) return false; m.set(g, m.get(f)!); return true; }],
      () => [`cat ${q(f)} > ${q(g)}`, m => { if (!has(m)) return false; m.set(g, m.get(f)!); return true; }],
      () => [`cat ${q(f)} >> ${q(g)}`, m => { if (!has(m)) return false; m.set(g, (m.get(g) ?? '') + m.get(f)!); return true; }],
      () => [`cat ${q(f)} | tee ${q(g)}`, m => { if (!has(m)) return false; m.set(g, m.get(f)!); return true; }],
      () => [`cat ${q(f)} | tee --append ${q(g)}`, m => { if (!has(m)) return false; m.set(g, (m.get(g) ?? '') + m.get(f)!); return true; }],
      () => [`uniq ${q(f)} ${q(g)}`, m => { if (!has(m)) return false; m.set(g, j(ls(m.get(f)!).filter((x, i, a) => !i || a[i - 1] !== x))); return true; }],
      () => [`sort ${q(f)} -o ${q(g)}`, m => { if (!has(m)) return false; m.set(g, j(ls(m.get(f)!).sort())); return true; }],
      () => [`sed -i 's/x/Z/' ${q(f)} ${q(g)}`, m => { if (!has(m) || !m.has(g)) return false; for (const n of new Set([f, g])) m.set(n, m.get(n)!.split('\n').map(l => l.replace('x', 'Z')).join('\n')); return true; }],
      () => [`awk '{ print $1 >> "${g}" }' ${q(f)}`, m => { if (!has(m)) return false; if (m.get(f)) m.set(g, (m.get(g) ?? '') + j(ls(m.get(f)!).map(l => l.trim().split(/\s+/)[0]))); return true; }],
      () => [`v=$(cat ${q(f)})`, m => has(m)],
      () => ['echo x | cd sub', () => true],
      () => [`[ -f ${q(f)} ]`, m => has(m)],
    ])();
  };
  const odd = ['rm a (1)', "sed -i 's/x/a/b/' a", "sed -i '1dp' a b", 'x=(a b)', 'cp --fast a b', '[ -k a ]', "awk '{ nope(1) }' a", 'uniq --all a b', 'echo ${x@Q}'];
  for (let n = 0; n < 600; n++) {
    const parts = Array.from({ length: 1 + R(3) }, one), model: M = new Map(Object.entries(START)), bad = R(6) === 0;
    let line = '', ok = true;
    parts.forEach(([text, act], i) => { const op = i ? pick([';', '&&', '||']) : ''; line += `${op && ` ${op} `}${text}`; if (!bad && (op !== '&&' || ok) && (op !== '||' || !ok)) ok = act(model); });
    if (bad) line += `; ${pick(odd)}`;
    const t = await make({ ...START, 'sub/': '' }), r = await t.run(line), got = t.left(); delete got.sub;
    if (JSON.stringify(Object.entries(got).sort()) !== JSON.stringify([...model].sort()) || (r.code === 0) !== (!bad && ok) || t.sh.cwd !== '/home') wrong.push(`${line}  →  ${r.code} ${JSON.stringify(got)}, not ${JSON.stringify([...model])} ${r.err}`);
  }
  expect(wrong).toEqual([]);
});

describe('the commands that work on open files', () => {
  const pages = (name: string) => { const d = app.docs.find(x => x.name === name) as Doc | undefined; return d && d.was[d.at].join(' '); };
  let runLine: (l: string) => Promise<{ code: number; out: string; err: string }>, toggle: (on?: boolean) => void;
  beforeEach(async () => {
    app.docs = [{ id: 'a', name: 'A.pdf', was: [['a1', 'a2', 'a3', 'a4', 'a5']], at: 0 }, { id: 'b', name: 'B.pdf', was: [['b1', 'b2', 'b3']], at: 0 }]; app.active = 'a'; app.saved = []; app.asked = 0;
    ({ runLine, toggleTerminal: toggle } = await import('../src/terminal/terminal')); await runLine('rm -rf ~/*');
  });
  it('change the file named, and every page named', async () => {
    await runLine('delete 2 B.pdf'); expect([pages('A.pdf'), pages('B.pdf')]).toEqual(['a1 a2 a3 a4 a5', 'b1 b3']);
    await runLine('delete 1 3 5'); expect(pages('A.pdf')).toBe('a2 a4');
    await runLine('rotate 1 2 90 B.pdf; reverse B.pdf'); expect([pages('A.pdf'), pages('B.pdf')]).toEqual(['a2 a4', 'b3@90 b1@90']);
    await runLine('undo B.pdf; undo B.pdf; undo B.pdf'); expect(pages('B.pdf')).toBe('b1 b2 b3');
    await runLine('extract 1 3 B.pdf -o x'); expect(pages('x.pdf')).toBe('b1 b3');
  });
  it('do nothing when a file or a page is not there', async () => {
    for (const l of ['delete 1 C.pdf', 'delete 1 B.pdf C.pdf', 'delete 1 9 B.pdf', 'delete 1 --all', 'rotate 90', 'reverse C.pdf', 'extract 1 C.pdf']) expect((await runLine(l)).code, l).not.toBe(0);
    expect([app.docs.length, pages('A.pdf'), pages('B.pdf')]).toEqual([2, 'a1 a2 a3 a4 a5', 'b1 b2 b3']);
  });
  it('merge takes every file given, twice when named twice, and stops when one is missing', async () => {
    expect((await runLine('merge B.pdf C.pdf -o all')).code).not.toBe(0); expect(app.docs.length).toBe(2);
    await runLine('merge B.pdf A.pdf B.pdf -o all'); expect(pages('all.pdf')).toBe('b1 b2 b3 a1 a2 a3 a4 a5 b1 b2 b3');
  });
  it('save NAME saves under that name', async () => {
    await runLine('save copy.pdf'); await runLine('save other'); await runLine('save'); await runLine('save A.pdf'); expect(app.saved).toEqual(['copy.pdf', 'other.pdf', 'over its own file', 'over its own file']);
    for (const l of ['save B.pdf', 'save x.docx', 'save a b', 'save ""']) expect((await runLine(l)).code, l).not.toBe(0); expect(app.saved.length).toBe(4);
  });
  it('a result never takes the place of a file that is there', async () => {
    await runLine('echo mine > ~/A.md'); expect((await runLine('pdf-to-markdown A.pdf')).out).toContain('A (2).md'); await runLine('pdf-to-markdown A.pdf -o ~/A.md');
    expect((await runLine('cd ~; cat A.md "A (2).md" "A (3).md"')).out).toBe('mine\nmade\nmade\n');
  });
  it('-o leaves the open file as it was', async () => { await runLine('remove-pages B.pdf -o out.pdf'); expect([pages('B.pdf'), pages('out.pdf')]).toEqual(['b1 b2 b3', 'b2 b3']); });

  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const type = async (line: string) => { const i = document.querySelector<HTMLInputElement>('.term-in input')!; i.value = line; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(120); };
  it('text in nano that is not saved is asked about before the Terminal closes', async () => {
    document.body.innerHTML = '<div class="app"><div class="wsrow"></div><div class="status"></div></div>'; toggle(true);
    await runLine('echo old > ~/n.txt'); await type('nano ~/n.txt');
    const ta = document.querySelector<HTMLTextAreaElement>('.term-editor textarea')!; ta.value = 'typed\n'; ta.dispatchEvent(new Event('input'));
    app.answer = null; toggle(false); await wait(60); expect([app.asked, !!document.querySelector('.term-editor')]).toEqual([1, true]);
    /* (changed from the other pane since: not replaced unasked) */
    await runLine('echo newer > ~/n.txt'); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true })); await wait(60);
    expect(document.querySelector('.ed-ask')).toBeTruthy(); document.querySelector('.ed-ask')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' })); await wait(20); expect((await runLine('cat ~/n.txt')).out).toBe('newer\n');
    await runLine('echo old > ~/n.txt'); app.answer = 'save'; toggle(false); await wait(60); expect(document.querySelector('.terminal')).toBeNull(); expect((await runLine('cat ~/n.txt')).out).toBe('typed\n');
  });
  it('lines pasted together stay two commands; Tab after an open quote and with ~ is harmless', async () => {
    toggle(true); const i = document.querySelector<HTMLInputElement>('.term-in input')!, e = new Event('paste', { cancelable: true });
    Object.assign(e, { clipboardData: { getData: () => 'echo a > ~/p.txt\r\necho b > ~/q.txt\n' } }); i.value = ''; i.dispatchEvent(e); await type(i.value);
    expect((await runLine('cat ~/p.txt ~/q.txt')).out).toBe('a\nb\n');
    const tab = async (v: string) => { i.value = v; i.setSelectionRange(v.length, v.length); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); await wait(40); return i.value; };
    expect(await tab('rm "p')).toBe('rm "p'); expect(await tab('rm ~/p')).toBe('rm ~/p.txt ');
    i.value = 'half a line'; for (const key of ['ArrowUp', 'ArrowDown']) i.dispatchEvent(new KeyboardEvent('keydown', { key })); expect(i.value).toBe('half a line');
    i.value = ''; toggle(false);
  });
});
