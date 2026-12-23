// @vitest-environment happy-dom
// Round 4: names the Terminal must refuse before it deletes or overwrites anything, xargs, pipes and [[ ]] as bash has
// them, the reading order of Arabic words on a screenshot, very small and very long scans, pictures turned by what
// they say about themselves, the Sheets Save menu by keyboard, and English suggestions in Ask.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, renderer: {}, controller: { list: () => [], get: () => ({}) }, onRefresh: () => undefined, state: { activeDoc: null, prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

const FILES: Record<string, string> = { 'a.txt': 'pear\napple\nfig\n', 'b.txt': 'b\n', 'c.md': 'c\n', 'sub/one.txt': '1\n', 'sub/deep/two.txt': '2\n', 'q/x.txt': 'x\n' };
/** Runs a line in a folder of its own, and gives what it wrote and every file there afterwards. */
async function run(src: string) {
  const sh = new Shell(new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 })); sh.cwd = '/home';
  const fs = sh.fs as Folders;
  await fs.mkdir('/home/sub/deep'); await fs.mkdir('/home/q');
  for (const [k, v] of Object.entries(FILES)) await fs.write(`/home/${k}`, v);
  let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } });
  const files = Object.fromEntries([...fs.home].filter(([, e]) => 'text' in e).map(([k, e]) => [k.slice(6), (e as { text: string }).text]));
  return { out, err, code, files, dirs: [...fs.home].filter(([, e]) => 'dir' in e).map(([k]) => k) };
}

describe('Terminal: nothing is deleted, moved or overwritten by a name that is not a fit one', () => {
  /* each line is refused, and every file is as it was */
  it.each([
    'cd sub && rm -rf "$unset"', 'cd sub && rm -r ""', 'cd sub && rm -rf .', 'cd sub/deep && rm -rf ..', 'cd sub && rm -rf "$PWD"', 'cd sub && rm -rf deep/..',
    'rm -rf "$unset"', 'rm -r ""', 'rm ""', 'rm -rf .', 'rm -rf ./', 'rm -rf ..', 'rm -rf q/..', 'rm -rf sub/.', 'rm -rf "$PWD"', 'rm -rf /', 'cd sub/deep && rm -rf ../../sub', 'cd sub && rm -rf ~/sub',
    'rm a.txt/', 'rm -r nosuch/../sub', 'rm a.txt/../b.txt', 'rmdir ""', 'cat a.txt/',
    'mv sub/one.txt "$unset"', 'mv "$unset" sub', 'mv a.txt nosuch/', 'mv a.txt b.txt nosuch/', 'mv a.txt b.txt/', 'mv a.txt/ sub', 'mv a.txt b.txt c.md', 'mv a.txt nosuch/../b.txt', 'mv sub/. q',
    'cp a.txt ""', 'cp a.txt nosuch/', 'cp a.txt b.txt/', 'cp a.txt b.txt c.md', 'cp -r sub sub', 'cp -r sub a.txt', 'cp -r . sub',
    'echo x > ""', 'echo x > "$unset"', 'echo x > nosuch/', 'echo x > b.txt/', 'echo x >> b.txt/', 'echo x > sub', 'rm a.txt > nosuch/x', 'rm a.txt > ""',
    'echo x | tee ""', 'echo x | tee nosuch/', 'echo x | tee b.txt/', 'sort a.txt -o ""', 'sort a.txt -o b.txt/', 'sed -i s/p/P/ a.txt/', 'uniq a.txt b.txt/', 'uniq a.txt b.txt c.md',
    'touch ""', 'touch nosuch/', 'mkdir ""', 'mkdir a.txt/x', "awk '{ print > \"b.txt/\" }' a.txt",
  ])('%s', async line => {
    const r = await run(line);
    expect(r.code).not.toBe(0); expect(r.err).not.toBe('');
    expect(r.files).toEqual(FILES); expect(r.dirs.sort()).toEqual(['/home', '/home/q', '/home/sub', '/home/sub/deep']);
  });
  it('a loop into a folder that is not there keeps every file', async () => {
    for (const line of ['for f in *.txt; do mv "$f" old/; done', 'for f in *.txt; do cp "$f" old/; done']) { const r = await run(line); expect(r.files).toEqual(FILES); expect(r.code).toBe(1); }
  });
  it('two files of one name do not leave only the last', async () => {
    const r = await run('echo other > sub/x.txt; mkdir t; mv q/x.txt sub/x.txt t'); expect(r.code).toBe(1);
    expect(r.files['t/x.txt']).toBe('x\n'); expect(r.files['sub/x.txt']).toBe('other\n');
  });
  it('a pattern stands for the names bash gives it', async () => {
    expect((await run('echo */')).out).toBe('q/ sub/\n');
    expect((await run('cd sub; echo ../*.txt')).out).toBe('../a.txt ../b.txt\n');
    expect((await run('cd sub; rm ../*.md')).files['c.md']).toBeUndefined();
    expect((await run('echo nosuch/../*.txt "*".txt "a"*')).out).toBe('nosuch/../*.txt *.txt a.txt\n');
  });
  it('what is fit still works', async () => {
    const r = await run('rm -r sub/ && rm -f nosuch nosuch/x && mv q q2/ && echo y > ./b.txt && mkdir new/ && touch new/f && echo z > /dev/null');
    expect(r.err).toBe(''); expect(r.code).toBe(0);
    expect(r.files).toEqual({ 'a.txt': FILES['a.txt'], 'b.txt': 'y\n', 'c.md': 'c\n', 'q2/x.txt': 'x\n', 'new/f': '' });
  });
});

describe('Terminal: as bash', () => {
  it('xargs leaves the options after the command to the command', async () => {
    expect((await run('ls *.txt | xargs rm -i')).files).toEqual(FILES);
    expect((await run('echo a.txt b.txt | xargs cp -i')).files).toEqual(FILES);
    expect((await run('echo a.txt | xargs head -n 1')).out).toBe('pear\n');
    expect((await run('echo a.txt | xargs sort -r')).out).toBe('pear\nfig\napple\n');
    expect((await run('echo a.txt | xargs sed -n 1p')).out).toBe('pear\n');
    expect((await run('echo a.txt | xargs wc -l')).out).toBe('3 a.txt\n');
    expect((await run('echo q | xargs rm -r')).files['q/x.txt']).toBeUndefined();
    expect((await run('echo a.txt | xargs -I{} mv -n {} b.txt')).files).toEqual(FILES);
    expect((await run('echo a b | xargs -n1 echo f:')).out).toBe('f: a\nf: b\n');
    expect((await run('printf "a.txt\\0" | xargs -0 cat')).out).toBe(FILES['a.txt']);
  });
  it('xargs refuses names with an open quote, which would run into the next ones', async () => {
    const r = await run(`echo "a.txt it's b.txt" | xargs rm`); expect(r.code).toBe(1); expect(r.files).toEqual(FILES);
  });
  it('ls gives another command one name a line', async () => {
    expect((await run('ls | wc -l')).out).toBe('5\n');
    expect((await run('ls | grep txt')).out).toBe('a.txt\nb.txt\n');
    expect((await run('ls sub | while read f; do echo "[$f]"; done')).out).toBe('[deep]\n[one.txt]\n');
    expect((await run('ls > q/l; cat q/l')).out).toBe('a.txt\nb.txt\nc.md\nq\nsub\n');
    expect((await run('for f in $(ls); do echo $f; done')).out).toBe('a.txt\nb.txt\nc.md\nq\nsub\n');
    expect((await run('ls sub')).out).toBe('deep/  one.txt\n');
  });
  it('>&2 and 1>&2 write to the errors', async () => {
    expect(await run('echo no >&2; echo yes')).toMatchObject({ out: 'yes\n', err: 'no\n', code: 0 });
    expect(await run('echo no 1>&2')).toMatchObject({ out: '', err: 'no\n' });
    expect((await run('echo hi 1> f; { echo e >&2; echo o; } &>> f; cat f')).out).toBe('hi\ne\no\n');
  });
  it('[[ ]] keeps its words whole and its && inside', async () => {
    expect((await run('for f in *; do [[ $f == *.txt ]] && echo $f; done')).out).toBe('a.txt\nb.txt\n');
    expect((await run('[[ abc == a* ]] && echo y')).out).toBe('y\n');
    expect((await run('f=a.txt; [[ $f = *.txt && -f $f ]] && echo y')).out).toBe('y\n');
    expect((await run('x="two words"; [[ $x == "two words" ]] && echo y; [[ abc == "a*" ]] || echo n')).out).toBe('y\nn\n');
    expect((await run('[[ cat =~ ^(cat|dog)$ ]] && echo y; [[ ( a == b || -d sub ) && ! -e zz ]] && echo z')).out).toBe('y\nz\n');
    expect((await run('[[ b > a ]] && echo y; ls')).files).toEqual(FILES);
  });
  it('mv takes several files, cp -r a folder, and -v says what was done', async () => {
    const m = await run('mv *.txt sub/'); expect(m.code).toBe(0); expect(Object.keys(m.files).sort()).toEqual(['c.md', 'q/x.txt', 'sub/a.txt', 'sub/b.txt', 'sub/deep/two.txt', 'sub/one.txt']);
    const c = await run('cp -r sub t; cp -r sub t'); expect(c.code).toBe(0); expect(c.files).toEqual({ ...FILES, 't/one.txt': '1\n', 't/deep/two.txt': '2\n', 't/sub/one.txt': '1\n', 't/sub/deep/two.txt': '2\n' });
    expect((await run('mv -v a.txt c.txt; cp -v c.txt d.txt')).out).toBe("renamed 'a.txt' -> 'c.txt'\n'c.txt' -> 'd.txt'\n");
  });
  it('wc writes one number without blanks, and mkdir says a folder is there', async () => {
    expect((await run('n=$(cat a.txt | wc -l); echo "n=$n"')).out).toBe('n=3\n');
    expect((await run('wc a.txt')).out).toBe(' 3  3 15 a.txt\n');
    expect((await run('wc -l a.txt b.txt')).out).toBe(' 3 a.txt\n 1 b.txt\n 4 total\n');
    expect((await run('mkdir sub')).code).toBe(1); expect((await run('mkdir -p sub')).code).toBe(0);
  });
});

describe('pictures', () => {
  it('Copy its text: Arabic lines are read from the right', async () => {
    const { inReadingOrder } = await import('../src/capture/studio');
    /* as they stand on the picture, from the left */
    const line = (s: string) => inReadingOrder(s.split('|').map((w, i) => ({ x: i * 50, s: w })).reverse());
    expect(line('الثلاثاء|يوم|الاجتماع')).toBe('الاجتماع يوم الثلاثاء');
    expect(line('25|الصفحة|في')).toBe('في الصفحة 25');
    expect(line('الجديد|Version|2.0|الإصدار|هذا')).toBe('هذا الإصدار Version 2.0 الجديد');
    expect(line('Meeting|on|Monday|10:30')).toBe('Meeting on Monday 10:30');
    expect(line('Total|العام|المبلغ|due|today')).toBe('Total المبلغ العام due today');
  });
  it('Scan: a picture one pixel wide or high is not black, and no page is over 14,400 points', async () => {
    vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4); } });
    const { warp, scanPageSize } = await import('../src/phone/scan');
    for (const [w, h] of [[1, 1], [1, 9], [9, 1]]) {
      const src = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(200) } as unknown as ImageData;
      const o = warp(src, [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], w, h);
      expect([...o.data].filter((_, i) => i % 4 !== 3).every(v => v === 200)).toBe(true);
    }
    vi.unstubAllGlobals();
    expect(scanPageSize(1000, 1414)).toEqual([595.28, expect.closeTo(841.73, 1)]);
    const [w, h] = scanPageSize(1, 900); expect(h).toBeLessThanOrEqual(14_400); expect(w).toBeGreaterThanOrEqual(3);
    expect(scanPageSize(5000, 1)[1]).toBe(3);
  });

  const tiff = (o: number) => Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
  const chars = (s: string) => [...s].map(c => c.charCodeAt(0));
  it('a PNG and a WebP are turned as their EXIF says, once', async () => {
    const { exifTurn } = await import('../src/tools/convert/images-to-pdf');
    const chunk = (type: string, d: Uint8Array) => { const n = d.length; return [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...chars(type), ...d, 0, 0, 0, 0]; };
    const png = (o: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunk('IHDR', new Uint8Array(13)), ...(o ? chunk('eXIf', tiff(o)) : []), ...chunk('IDAT', new Uint8Array(3)), ...chunk('IEND', new Uint8Array(0))]);
    for (const o of [2, 3, 6, 8]) { const r = exifTurn(png(o)); expect(r.turn).toBe(o); expect([...r.bytes]).toEqual([...png(0)]); }
    expect(exifTurn(png(0)).turn).toBe(1);
    const le = (n: number) => [n & 255, (n >> 8) & 255, 0, 0], webp = (head: string) => { const e = [...chars(head), ...(head ? [0, 0] : []), ...tiff(6)], body = [...chars('WEBP'), ...chars('VP8X'), ...le(10), 8, 0, 0, 0, 1, 0, 0, 1, 0, 0, ...chars('EXIF'), ...le(e.length), ...e]; return Uint8Array.from([...chars('RIFF'), ...le(body.length), ...body]); };
    for (const head of ['', 'Exif']) { const r = exifTurn(webp(head)); expect(r.turn).toBe(6); expect(r.bytes[20]).toBe(0); expect(exifTurn(r.bytes).turn).toBe(1); }
  });
});

describe('Sheets: Ctrl+S on a new sheet, by keyboard', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp, .newmenu').forEach(e => e.remove()); });
  it('the menu has the keys, and Esc gives them back to the cells', async () => {
    const { openSheet } = await import('../src/office/sheet'), { newSheet } = await import('../src/office/sheet-io');
    openSheet(undefined, { id: 'W4', name: 'Book', book: [newSheet('Sheet1')] } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    const press = (to: Element, key: string, ctrlKey = false) => to.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }));
    grid.focus(); press(grid, 's', true); await new Promise(r => setTimeout(r, 0));
    const on = () => (document.activeElement as HTMLElement).dataset.k;
    expect(on()).toBe('xlsx');
    press(document.activeElement!, 'ArrowDown'); expect(on()).toBe('csv');
    press(document.activeElement!, 'End'); expect(on()).toBe('project');
    press(document.activeElement!, 'Escape'); expect(document.querySelector('.newmenu')).toBeNull(); expect(el.contains(document.activeElement)).toBe(true);
  }, 60_000);
});

describe('right to left and other languages', () => {
  it('the Terminal and the plain key names run left to right', () => {
    expect(readFileSync('src/ui/workspaces.css', 'utf8')).toMatch(/\.term-out, \.term-in, \.term-editor textarea \{ direction: ltr;/);
    expect(readFileSync('src/workspaces/settings.ts', 'utf8')).toContain(`keyText(k) === k ? ' dir="ltr"'`);
  });
  describe('Ask shows its suggestions in English', () => {
    let inEnglish: typeof import('../src/agent/chat-ui').inEnglish;
    beforeAll(async () => { ({ inEnglish } = await import('../src/agent/chat-ui')); }, 60_000);
    it.each(['fr', 'es', 'ar', 'bn', 'zh'])('%s', l => {
      const file = `src/i18n/${l}.json`; expect(existsSync(file)).toBe(true);
      const words = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string | Record<string, string>>;
      for (const k of ['Edit or sign', 'Black out text', 'Make it smaller', 'Turn into a sheet', 'Mark it', 'Print', 'Clean up the scan', 'Save as a picture']) expect(inEnglish(words[k] as string, words)).toBe(k);
      const e = words['{n} test fails|{n} tests fail'], five = typeof e === 'string' ? e : e[new Intl.PluralRules(l).select(5)] ?? e.other;
      expect(inEnglish(five.replace('{n}', '5'), words)).toBe('5 tests fail');
      expect(inEnglish('Not a label of the app', words)).toBe('Not a label of the app');
    });
  });
});
