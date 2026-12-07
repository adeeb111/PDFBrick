// @vitest-environment happy-dom
// Web Studio's sites: names, links, menus, the preview and saving (PB-NEW-028, 066 to 080).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { unzipSync } from 'fflate';
import { put, textOf, syncMenus, relink, fileName, titleOf, standalone, follow, zipOf, writeSite, changedOutside, readSite, assetsOf, type Site } from '../src/web/site';

const io = vi.hoisted(() => ({ calls: [] as string[], disk: [] as { path: string; size: number; modified: number }[], fail: '' }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, args: Record<string, unknown>, o?: { headers?: Record<string, string> }) => {
  if (cmd === 'list_site_files') return io.disk.map(x => ({ ...x }));
  if (cmd === 'read_site_file') return new Uint8Array([1, 2, 3]).buffer;
  if (cmd === 'write_site_file') { const n = decodeURIComponent(o!.headers!['x-name']); if (n === io.fail) throw new Error('full'); io.calls.push(`write ${n}`); return undefined; }
  io.calls.push(`${cmd} ${(args.rels as string[]).join(',')} ${args.keep}`);
  return undefined;
} }));

const site = (files: Record<string, string | Uint8Array>): Site => { const s: Site = { name: 'Maple', files: new Map(), changed: new Set() }; for (const [k, v] of Object.entries(files)) put(s, k, v); return s; };

describe('names and links', () => {
  it('makes no file Windows takes for another or cannot make', () => {
    const s = site({ 'About.html': 'x' });
    expect([fileName(s, 'about'), fileName(s, 'con'), fileName(s, 'NUL'), fileName(s, 'com1'), fileName(s, 'contact')]).toEqual(['about-2.html', 'con-page.html', 'nul-page.html', 'com1-page.html', 'contact.html']);
  });
  it('follows every way a page is linked, from every folder, and nothing that only looks like a link', () => {
    const s = site({
      'old.html': 'x',
      'a.html': `<a href="old.html">1</a><a href='old.html#x'>2</a><a href=old.html>3</a><a HREF="./old.html?q=1">4</a><form action="/old.html"></form><!-- <a href="old.html"> --><script>var x = '<a href="old.html">';</script><a href="https://x.org/old.html">5</a>`,
      'sub/b.html': '<a href="../old.html">1</a><a href="old.html">mine</a>',
    });
    relink(s, 'old.html', 'new page.html');
    expect(textOf(s, 'a.html')).toBe(`<a href="new%20page.html">1</a><a href="new%20page.html#x">2</a><a href="new%20page.html">3</a><a href="new%20page.html?q=1">4</a><form action="/new%20page.html"></form><!-- <a href="old.html"> --><script>var x = '<a href="old.html">';</script><a href="https://x.org/old.html">5</a>`);
    expect(textOf(s, 'sub/b.html')).toBe('<a href="../new%20page.html">1</a><a href="old.html">mine</a>');
  });
  it('puts the menu into the menu, not into a comment, and a name with & once', () => {
    const s = site({ 'index.html': '<title>Food &amp; drink</title><!-- <nav data-site-menu>old</nav> --><nav class="m" data-site-menu>x</nav>' });
    syncMenus(s);
    expect(textOf(s, 'index.html')).toBe('<title>Food &amp; drink</title><!-- <nav data-site-menu>old</nav> --><nav class="m" data-site-menu><a href="index.html" aria-current="page">Food &amp; drink</a></nav>');
    expect(titleOf('<head><title>A &lt; B — Maple</title></head><body><svg><title>no</title></svg>', 'x.html')).toBe('A < B');
  });
});

describe('the preview', () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  it('keeps a style sheet\'s media, fills in every picture size, leaves scripts out', () => {
    const s = site({ 'css/p.css': 'body{background:url(../i.png)}', 'a.js': 'go()', 'i.png': png, 'index.html': '<link rel="stylesheet" media="print" href="css/p.css"><script defer src="a.js"></script><img src="i.png" srcset="i.png 1x, big.png 2x"><div style="background:url(i.png)"></div>' });
    const out = standalone(s, 'index.html');
    expect(out).toContain('<style media="print">body{background:url("data:image/png;base64,');
    expect(out).not.toContain('<script');
    expect(out).toMatch(/srcset="data:image\/png;base64,[^ ]+ 1x, big\.png 2x"/);
    expect(out).toMatch(/style="background:url\(&quot;data:image/);
  });
  it('shows a picture only where the page says it is', () => {
    const a = assetsOf(site({ 'old/logo.png': png }));
    expect([a.find('img/logo.png'), a.find('logo.png'), !!a.find('old/logo.png')]).toEqual([null, null, true]);
  });
  it('knows where each link goes', () => {
    const s = site({ 'index.html': '', 'about.html': '', 'sub/index.html': '', 'sub/b.html': '' });
    expect(follow(s, 'index.html', 'about.html?x=1#team%20a')).toEqual({ page: 'about.html', hash: 'team a' });
    expect(follow(s, 'index.html', '#x')).toEqual({ page: 'index.html', hash: 'x' });
    expect(follow(s, 'index.html', 'sub/')).toEqual({ page: 'sub/index.html', hash: '' });
    expect(follow(s, 'sub/b.html', '/')).toEqual({ page: 'index.html', hash: '' });
    expect(follow(s, 'sub/b.html', '../about.html')).toEqual({ page: 'about.html', hash: '' });
    expect(follow(s, 'index.html', 'gone.html')).toEqual({ missing: 'gone.html' });
    expect(follow(s, 'index.html', 'https://x.org')).toEqual({ out: 'https://x.org' });
  });
  it('packs the whole site', async () => {
    const big = new Uint8Array(3_000_000).map((_, i) => i % 251), s = site({ 'index.html': '<p>é</p>', 'a.mp4': big, 'b.json': big, 'empty.txt': '' });
    const z = unzipSync(await zipOf(s));
    expect(Object.keys(z).sort()).toEqual(['Maple/a.mp4', 'Maple/b.json', 'Maple/empty.txt', 'Maple/index.html']);
    expect([z['Maple/a.mp4'].length, z['Maple/b.json'][2_999_999], new TextDecoder().decode(z['Maple/index.html'])]).toEqual([3_000_000, big[2_999_999], '<p>é</p>']);
  });
});

describe('the folder', () => {
  afterEach(() => { io.calls.length = 0; io.fail = ''; });
  it('puts every file in place together, and takes them away when one cannot be written', async () => {
    const s = { ...site({ 'a.html': '1', 'b.html': '2' }), dir: 'C:\\s' };
    io.fail = 'b.html';
    await expect(writeSite(s)).rejects.toThrow('full');
    expect(io.calls).toEqual(['write a.html', 'finish_site_files a.html,b.html false']);
    expect(s.changed.size).toBe(2);
    io.calls.length = 0; io.fail = ''; io.disk = [{ path: 'a.html', size: 1, modified: 5 }, { path: 'b.html', size: 1, modified: 5 }];
    expect(await writeSite(s)).toBe(2);
    expect(io.calls.at(-1)).toBe('finish_site_files a.html,b.html true');
    expect(s.changed.size).toBe(0);
    put(s, 'a.html', '3'); expect(await changedOutside(s)).toEqual([]);
    io.disk[0].modified = 9; io.disk[1].modified = 9;
    expect(await changedOutside(s)).toEqual(['a.html']);
  });
  it('counts what it read, not what was listed, and what it left out', async () => {
    io.disk = [{ path: 'film.mp4', size: 199_999_999, modified: 1 }, { path: 'index.html', size: 3, modified: 1 }];
    const r = await readSite('C:\\s');
    expect([[...r.site.files.keys()], r.left]).toEqual([['index.html'], 1]);
  });
});
