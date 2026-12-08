// @vitest-environment happy-dom
// Round 2 of the 1.1 hunt: the Terminal's own commands.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

function make() {
  const fs = new Folders({ names: () => ['a.pdf'], text: async n => (n === 'a.pdf' ? 'Words\n' : null), size: () => 1, time: () => 0, bytes: () => null });
  const sh = new Shell(fs); sh.cwd = '/home';
  return { sh, run: async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; } };
}

describe('terminal, round 2', () => {
  it('each fingerprint is the one it says', async () => {
    const { run } = make();
    for (const [c, a] of [['sha512sum', 'sha512'], ['sha256sum', 'sha256'], ['sha1sum', 'sha1'], ['md5sum', 'md5']]) expect((await run(`printf abc | ${c}`)).out).toBe(`${createHash(a).update('abc').digest('hex')}  -\n`);
  });
  it('folders move with what is in them, never into themselves', async () => {
    const { run, sh } = make();
    await run('rm -rf ~/m1 ~/m2; mkdir -p ~/m1/in ~/m2; echo hi > ~/m1/in/x.txt; cd ~/m1/in');
    expect((await run('mv ~/m1 ~/m2')).code).toBe(0); expect(sh.cwd).toBe('/home/m2/m1/in'); expect((await run('cat ~/m2/m1/in/x.txt')).out).toBe('hi\n');
    expect((await run('cat ~/m1/in/x.txt')).code).not.toBe(0);
    const r = await run('mv ~/m2 ~/m2/m1'); expect(r.code).toBe(1); expect(r.err).toContain('into itself'); expect((await run('cat ~/m2/m1/in/x.txt')).out).toBe('hi\n');
    expect((await run('mv ~/m2 ~/m3; cat ~/m3/m1/in/x.txt; rm -r ~/m3')).out).toBe('hi\n');
  });
  it('numbers that are none are said', async () => {
    const { run } = make();
    for (const c of ['fold -w 0', 'fold -w x', 'shuf -n abc', 'head -n abc', 'tail -c x']) { const r = await run(`echo hello | ${c}`); expect(r.code, c).not.toBe(0); expect(r.out, c).toBe(''); }
    expect((await run('printf abcdefgh | tail -c -3')).out).toBe('fgh'); expect((await run('printf abcdefgh | tail -c +3')).out).toBe('cdefgh'); expect((await run('printf abcdefgh | head -c -3')).out).toBe('abcde');
    expect((await run('echo abcdef | fold -w 4')).out).toBe('abcd\nef\n');
  });
  it('comm and touch say what they cannot do', async () => {
    const { run } = make();
    await run('echo a > ~/c1.txt'); const r = await run('comm ~/nothere.txt ~/c1.txt'); expect(r.code).not.toBe(0); expect(r.out).toBe(''); expect(r.err).toContain('no such file');
    expect((await run('touch /files/a.pdf')).code).toBe(1); expect((await run('touch ~/c1.txt')).code).toBe(0); expect((await run('cat ~/c1.txt; rm ~/c1.txt')).out).toBe('a\n');
  });
  it('for, break and return', async () => {
    const { run } = make();
    expect((await run('for x in do; do echo $x; done')).out).toBe('do\n'); expect((await run('for x in a b; do echo $x; done')).out).toBe('a\nb\n');
    const b = await run('break'); expect(b.code).toBe(1); expect(b.err).toContain('only in a loop'); expect((await run('return')).err).toContain('only in a function');
    expect(await run('f() { return 3; }; for i in 1 2; do break; done; f')).toMatchObject({ code: 3, err: '' });
  });
});
