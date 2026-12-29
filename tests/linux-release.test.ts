// The Linux release without GitHub: what the scripts pack, refuse, attach to a release and put on the download page.
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve('.'), work = mkdtempSync(join(tmpdir(), 'pdfbrick-linux-release-')), linux = process.platform === 'linux', { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
afterAll(() => rmSync(work, { recursive: true, force: true }));
let n = 0; const place = () => { const d = join(work, String(n++)); mkdirSync(d); return d; };
const put = (dir: string, files: Record<string, string | Buffer>) => { for (const [f, b] of Object.entries(files)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), b); } };
const sh = (cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } }); return { ok: r.status === 0, said: r.stdout + r.stderr }; };
const sum = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');

describe.runIf(linux)('the kit as one file (scripts/kit-files.sh)', () => {
  const pack = (more: Record<string, string | Buffer>, kitVersion = version, then?: (dir: string) => void) => {
    const d = place();
    put(d, { 'package.json': `{\n  "version": "${version}"\n}\n`, NOTICE: 'n', 'kit/README.md': 'r', 'kit/dist/package.json': `{\n  "version": "${kitVersion}"\n}\n`, 'kit/dist/kit.js': 'export {}', 'scripts/kit-files.sh': readFileSync('scripts/kit-files.sh'), ...more });
    then?.(d); return { ...sh('bash', ['scripts/kit-files.sh', 'out'], d), file: join(d, 'out/PDFBrick-kit.tar.gz') };
  };
  it('packs a kit of this version, and none of another', () => {
    const good = pack({ 'kit/dist/parts/a.wasm': '\0asm' }); expect(good.said).toContain('PDFBrick-kit.tar.gz.sha256'); expect(good.ok).toBe(true);
    const old = pack({}, '0.0.1'); expect(old.ok).toBe(false); expect(old.said).toContain('0.0.1'); expect(existsSync(old.file)).toBe(false);
  });
  it('stops at a program made for one kind of processor, whatever it is called, and at a link', () => {
    const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2]), mach = Buffer.from([0xcf, 0xfa, 0xed, 0xfe]);
    for (const [f, b] of [['x.dll', 'MZ'], ['x.dylib', mach], ['x.node', 'x'], ['helper', elf], ['a\nb.js', elf], ['x.js', mach]] as [string, string | Buffer][]) expect(pack({ [`kit/dist/parts/${f}`]: b }).ok, f).toBe(false);
    expect(pack({ 'kit/dist/parts/a.js': '1' }, version, d => symlinkSync('/bin/true', join(d, 'kit/dist/parts/linked.js'))).said).toContain('not a plain file');
  });
  it('the README\'s first example is what the check runs, also with more after it', () => {
    const line = /^awk .*$/m.exec(readFileSync('scripts/kit-check.sh', 'utf8'))![0].split(' > ')[0], d = place();
    put(d, { 'pdfbrick-kit/README.md': 'a\n```js\none();\n```\nb\n```js\ntwo();\n```\n' });
    expect(sh('bash', ['-c', line], d, { work: d }).said).toBe('one();\n');
  });
});

describe.runIf(linux && existsSync('/usr/bin/dpkg-deb'))('the .deb and AppImage people download (scripts/linux-files.sh)', () => {
  const elf = (machine: number) => { const b = Buffer.alloc(64); b.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]); b[18] = machine; return b; };
  const make = (debVersion: string, image: string, machine: number) => {
    const d = place(), pkg = join(d, 'pkg');
    put(d, { 'package.json': readFileSync('package.json'), 'CHANGELOG.md': `# Changelog\n\n## ${version.replace('-beta.', ' beta ')}\n\n### New\n- One thing that\n  goes on\n- Two\n\n## 0.1\n- Old\n`, 'scripts/linux-files.sh': readFileSync('scripts/linux-files.sh'), [`bundle/appimage/${image}`]: elf(machine), 'pkg/DEBIAN/control': `Package: pdfbrick\nVersion: ${debVersion}\nArchitecture: amd64\nMaintainer: A <a@example.com>\nDescription: x\n`, 'pkg/usr/share/doc/pdfbrick/NOTICE': 'n', 'bundle/deb/.keep': '' });
    chmodSync(join(pkg, 'DEBIAN'), 0o755); expect(sh('dpkg-deb', ['-b', pkg, join(d, 'bundle/deb/p.deb')], d).ok).toBe(true);
    return { ...sh('bash', ['scripts/linux-files.sh', 'bundle', 'out'], d), out: join(d, 'out') };
  };
  it('packs this version, with a changelog Debian can read', () => {
    const r = make(version, `pdfbrick_${version}_amd64.AppImage`, 0x3e); expect(r.said).toContain('PDFBrick-linux-x64.deb.sha256'); expect(r.ok).toBe(true);
    const said = sh('bash', ['-c', 'dpkg-deb --fsys-tarfile PDFBrick-linux-x64.deb | tar xO ./usr/share/doc/pdfbrick/changelog.gz | gzip -d'], r.out).said;
    expect(said).toMatch(new RegExp(`^pdfbrick \\(${version.replace('-', '~').replace(/\./g, '\\.')}\\) unstable; urgency=medium\n\n  \\[ New \\]\n  \\* One thing that\n    goes on\n  \\* Two\n\n -- A <a@example\\.com>  \\w{3}, `)); expect(said).not.toContain('Old');
  });
  it('refuses what an older build left there, or one for another kind of computer', () => {
    expect(make('0.9.0', `pdfbrick_${version}_amd64.AppImage`, 0x3e)).toMatchObject({ ok: false });
    expect(make(version, 'pdfbrick_0.9.0_amd64.AppImage', 0x3e)).toMatchObject({ ok: false });
    expect(make(version, `pdfbrick_${version}_amd64.AppImage`, 0xb7).said).toContain('is not for x64');
    expect(sh('bash', ['scripts/linux-files.sh'], root).said).toContain('usage:');
  });
});

describe.runIf(linux)('attaching to a release (scripts/linux-attach.sh)', () => {
  const FILES = ['PDFBrick-linux-x64.deb', 'PDFBrick-linux-x64.AppImage', 'PDFBrick-linux-arm64.deb', 'PDFBrick-linux-arm64.AppImage', 'PDFBrick-kit.tar.gz'], sha = 'c'.repeat(40), checks = ['x64-debian-bookworm', 'x64-ubuntu-22.04', 'arm64-debian-bookworm', 'arm64-ubuntu-22.04', 'kit-x64-debian-bookworm'];
  /* a stand-in for GitHub's gh: the release is a folder, and each call is written down; a name in `refuse` is never taken */
  const GH = `#!/bin/bash
echo "$*" >> calls
case "$1 $2" in
  "release view") [ ! -f down ] || exit 1; ls release ;;
  "release upload") shift 3; for f in "$@"; do [ "$f" = --clobber ] && continue; if [ -f refuse ] && grep -qxF "\${f##*/}" refuse; then exit 1; fi; cp "$f" release/; done ;;
  "release delete-asset") rm "release/$4" ;;
  "release download") cp "release/$5" "release/$7" published/ ;;
  "attestation verify") [ -f known ] ;;
esac
`;
  const set = () => {
    const d = place(); put(d, { 'bin/gh': GH, 'release/PDFBrick-Setup.exe': 'windows', 'wanted/checks.txt': `${checks.join('\n')}\n`, ...Object.fromEntries(checks.map(c => [`passed/${c}`, 'ok\n'])), ...Object.fromEntries(['x64', 'arm64', 'kit'].map(b => [`files/commit-${b}.txt`, `${sha}\n`])), ...Object.fromEntries(FILES.flatMap(f => [[`files/${f}`, `new ${f}`], [`files/${f}.sha256`, `${sum(`new ${f}`)}  ${f}\n`]])) });
    chmodSync(join(d, 'bin/gh'), 0o755); return d;
  };
  const run = (d: string, event = 'release') => { put(d, { out: '', summary: '' }); rmSync(join(d, 'attached'), { recursive: true, force: true }); const r = sh('bash', [join(root, 'scripts/linux-attach.sh')], d, { PATH: `${join(d, 'bin')}:${process.env.PATH}`, PAUSE: '0', TAG: 'v9.9.9', GH_REPO: 'a/b', GITHUB_EVENT_NAME: event, GITHUB_SHA: sha, GITHUB_OUTPUT: join(d, 'out'), GITHUB_STEP_SUMMARY: join(d, 'summary') }); return { ...r, has: readdirSync(join(d, 'release')).sort(), attached: existsSync(join(d, 'attached')) ? readdirSync(join(d, 'attached')).sort() : [], out: readFileSync(join(d, 'out'), 'utf8'), summary: readFileSync(join(d, 'summary'), 'utf8') }; };

  it('puts every file there with its checksum, and says so', () => {
    const r = run(set()); expect(r.ok, r.said).toBe(true); expect(r.has).toEqual(['PDFBrick-Setup.exe', ...FILES, ...FILES.map(f => `${f}.sha256`)].sort());
    expect(r.attached).toEqual([...FILES].sort()); expect(r.out).toBe('state=true\nwhole=true\n'); expect(r.summary).toContain('has every Linux file');
  });
  it('a file that is not whole, or a check that did not pass, holds back its own kind only', () => {
    const d = set(); writeFileSync(join(d, 'files/PDFBrick-linux-x64.AppImage'), 'cut'); rmSync(join(d, 'passed/arm64-ubuntu-22.04'));
    const r = run(d); expect(r.ok).toBe(true); expect(r.has.filter(f => /linux|kit/.test(f))).toEqual(['PDFBrick-kit.tar.gz', 'PDFBrick-kit.tar.gz.sha256']); expect(r.attached).toEqual(['PDFBrick-kit.tar.gz']);
    expect(r.out).toContain('whole=false'); expect(r.out).toContain('state=true'); expect(r.summary).toMatch(/arm64\.deb \| \*\*not attached\*\*: did not pass on: arm64-ubuntu-22\.04/); expect(r.summary).toMatch(/x64\.deb \| \*\*not attached\*\*: PDFBrick-linux-x64\.AppImage is missing/); expect(r.summary).toContain('Re-run job'); expect(r.said).toContain('::warning');
    /* run again once it is right: what is missing comes, what is there stays */
    put(d, { calls: '', 'files/PDFBrick-linux-x64.AppImage': 'new PDFBrick-linux-x64.AppImage', 'passed/arm64-ubuntu-22.04': 'ok\n' });
    const again = run(d); expect(again.out).toContain('whole=true'); expect(again.attached).toHaveLength(5); expect(readFileSync(join(d, 'calls'), 'utf8')).not.toMatch(/upload \S+ \S*kit/);
  });
  it('a file GitHub does not take is told, never left with the checksum of the one before', () => {
    const d = set(); put(d, { refuse: 'PDFBrick-linux-x64.deb.sha256\n', 'release/PDFBrick-linux-x64.deb': 'older', 'release/PDFBrick-linux-x64.deb.sha256': `${sum('older')}  PDFBrick-linux-x64.deb\n` });
    const r = run(d, 'workflow_dispatch'); expect(r.has).not.toContain('PDFBrick-linux-x64.deb.sha256'); expect(r.has).toContain('PDFBrick-linux-arm64.deb.sha256'); expect(r.out).toContain('whole=false'); expect(r.summary).toContain('GitHub did not take it');
  });
  it('on publishing, what this workflow put on the draft stays', () => {
    const d = set(); put(d, { known: '', 'release/PDFBrick-kit.tar.gz': 'older', 'release/PDFBrick-kit.tar.gz.sha256': `${sum('older')}  PDFBrick-kit.tar.gz\n` });
    const r = run(d); expect(readFileSync(join(d, 'release/PDFBrick-kit.tar.gz'), 'utf8')).toBe('older'); expect(r.attached).not.toContain('PDFBrick-kit.tar.gz'); expect(r.out).toContain('whole=true');
  });
  it('no list of checks, or no answer from GitHub: nothing goes out', () => {
    const d = set(); rmSync(join(d, 'wanted/checks.txt')); expect(run(d).has).toEqual(['PDFBrick-Setup.exe']);
    const e = set(); put(e, { down: '' }); const r = run(e); expect(r.ok).toBe(true); expect(r.out).toBe('whole=false\n'); expect(r.summary).toContain('could not be read');
  });
  it('the checks it waits for are the ones the workflow runs', () => {
    const flow = readFileSync('.github/workflows/linux.yml', 'utf8'), step = /app='[\s\S]*?checks\.txt/.exec(flow)![0].replace(/^ +/gm, ''), d = place(); put(d, { wanted: '' }); rmSync(join(d, 'wanted'));
    if (!sh('jq', ['--version'], d).ok) return;
    const said = sh('bash', ['-e', '-c', step], d, { GITHUB_OUTPUT: join(d, 'out') }).said; expect(said).toContain('x64-ubuntu-22.04\n'); expect(said).toContain('kit-arm64-debian-bookworm\n'); expect(said.trim().split('\n')).toHaveLength(12);
    expect(flow).toContain('fromJSON(needs.plan.outputs.app)'); expect(flow).toContain('fromJSON(needs.plan.outputs.kit)');
  });
});

describe('Linux on the download page (scripts/linux-page.mjs)', async () => {
  const { FILES, pick, offered, fill } = await import('../scripts/linux-page.mjs' as string) as { FILES: string[]; pick(r: object[]): string; offered(h: string): string; fill(h: string, v: string): string };
  const rel = (tag: string, less = '') => ({ tag_name: tag, draft: false, prerelease: tag.includes('-'), assets: FILES.flatMap(f => [f, `${f}.sha256`]).filter(f => f !== less).map(name => ({ name, state: 'uploaded' })) });
  const get = readFileSync('site/get.html', 'utf8'), home = readFileSync('site/index.html', 'utf8');
  it('a finished version comes before a newer beta; a beta only while there is none', () => {
    expect(pick([rel('v1.4.0-beta.9'), rel('v1.4.0-beta.10')])).toBe('1.4.0-beta.10');
    expect(pick([rel('v1.5.0-beta.1'), rel('v1.4.0'), rel('v1.4.0-beta.2'), rel('v1.10.0', 'PDFBrick-kit.tar.gz.sha256')])).toBe('1.4.0');
    expect(pick([rel('v1.10.0'), rel('v1.9.1')])).toBe('1.10.0');
    expect(pick([rel('v1.4.0', 'PDFBrick-linux-arm64.deb'), { ...rel('v1.4.1'), draft: true }, rel('junk')])).toBe('');
  });
  it('the page says beta for a beta, not for a finished version, and links only files a release has', () => {
    const beta = fill(get, '1.4.0-beta.1'), done = fill(get, '1.5.0');
    expect(offered(beta)).toBe('1.4.0-beta.1'); expect(offered(done)).toBe('1.5.0');
    /* (1.4 is finished on Windows, and still a beta on Linux) */
    expect(fill(get, '1.4.0')).toContain('>beta</span></h1>'); expect(fill(home, '1.4.0')).toContain('Linux is a beta.'); for (const p of [beta, done]) expect(p).not.toContain('__PDFBRICK_LINUX');
    expect(beta).toContain('>beta</span></h1>'); expect(done).toContain('<h1>PDFBrick for Linux</h1>'); expect(done).not.toMatch(/\bbeta\b/i);
    const seen = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, ''); expect(seen(home)).toContain('Linux is a beta.'); expect(seen(fill(home, '1.5.0'))).not.toMatch(/\bbeta\b/i); expect(fill(home, '1.5.0')).toContain('Linux has its own app, for Ubuntu');
    for (const m of beta.matchAll(/download\/v1\.4\.0-beta\.1\/([^"]+)"/g)) expect([...FILES, ...FILES.map(f => `${f}.sha256`)]).toContain(m[1]);
    expect(beta).toContain('tar xzf PDFBrick-kit.tar.gz'); expect(beta).toContain('Node 22');
  });
  it('with none the page says so; when GitHub does not answer, it stays as it is', () => {
    expect(fill(get, '')).toContain('<p>The files are not ready yet.'); expect(fill(get, '')).not.toContain('PDFBrick-linux-x64');
    const d = place(); const run = (...a: string[]) => { put(d, { 'site/get.html': get, 'site/index.html': home }); const r = sh(process.execPath, ['scripts/linux-page.mjs', '--dir', join(d, 'site'), ...a], root); return { ...r, v: offered(readFileSync(join(d, 'site/get.html'), 'utf8')) }; };
    put(d, { 'now.html': fill(get, '1.4.0-beta.1'), 'list.jsonl': `${JSON.stringify(rel('v1.4.0-beta.2'))}\n${JSON.stringify(rel('v1.3.0', FILES[0]))}\n`, 'none.jsonl': `${JSON.stringify(rel('v1.3.0', FILES[0]))}\n` });
    expect(run('--now', join(d, 'now.html'))).toMatchObject({ ok: true, v: '1.4.0-beta.1' });
    expect(run('--releases', join(d, 'list.jsonl'), '--now', join(d, 'now.html')).v).toBe('1.4.0-beta.2');
    expect(run('--releases', join(d, 'none.jsonl'), '--now', join(d, 'now.html')).v).toBe('');
  });
});
