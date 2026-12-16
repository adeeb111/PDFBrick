// The tools that change a website kept as one file: the draft, links, improvements, colours, size, tests, collections,
// web archives. (What is drawn is tested in a real browser.)
import { describe, it, expect } from 'vitest';
import { gzipSync, zipSync } from 'fflate';
import { Archive, EXTRA, writeArchive, type Now } from '../src/web/brickweb/archive';
import { fromBytes } from '../src/web/brickweb/zip';
import { Draft } from '../src/web/brickweb/draft';
import { move, relative } from '../src/web/brickweb/refs';
import { declared, rulesOf } from '../src/web/brickweb/css';
import { alike, hexOf, looksOf, recolour, refont } from '../src/web/brickweb/look';
import { meant, relink, spread } from '../src/web/brickweb/shared';
import { improve, SHEET, type Fix } from '../src/web/brickweb/improve';
import { pictures, unused, leaveOut } from '../src/web/brickweb/smaller';
import { rulesFrom, rulesIn, rulesBytes, runRules, sealIn, sealOf } from '../src/web/brickweb/rules';
import { collect, collectionsIn, contentBytes, publish } from '../src/web/brickweb/content';
import { openWebArchive } from '../src/web/brickweb/warc';
import { checkSite, blocks } from '../src/web/brickweb/check';
import { Finder } from '../src/web/brickweb/page';
import { cuts } from '../src/web/brickweb/to-pdf';
import { differ, type Pixels } from '../src/web/brickweb/draw';
import { motionCss, putMotion, takeMotion, trackOf } from '../src/web/motion';
import { memory, sample } from './brickweb-make';
import { sha } from '../src/inspect/hash';

const enc = (s: string) => new TextEncoder().encode(s), T = (s: string) => s;
const TYPE: Record<string, string> = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4' };
async function site(files: Record<string, string | Uint8Array>, start = 'index.html') { const out = memory(); await writeArchive(out, { name: 'x', start, generator: 't', files: new Map<string, Now>(Object.entries(files).map(([p, b]) => [p, { bytes: typeof b === 'string' ? enc(b) : b, type: TYPE[p.split('.').pop()!] ?? 'application/octet-stream' }])) }); const b = out.bytes(); return { b, d: new Draft(await Archive.open(fromBytes(b))) }; }
const shop = async () => new Draft(await Archive.open(fromBytes(await sample())));
const broken = async (d: Draft) => blocks(await checkSite(new Finder(d))).map(f => `${f.page} ${f.what}`);

describe('the draft', () => {
  it('takes a step back whole, and leaves nothing of one that failed', async () => {
    const d = await shop(); await d.step('one', async () => { d.put('a.txt', 'a'); d.remove('contact.html'); }); await d.step('two', async () => { d.put('a.txt', 'b'); });
    await expect(d.step('bad', async () => { d.put('c.txt', 'c'); throw new Error('x'); })).rejects.toThrow('x'); expect(d.has('c.txt')).toBe(false);
    expect(d.undo()).toBe('two'); expect(new TextDecoder().decode(await d.read('a.txt'))).toBe('a'); expect(d.undo()).toBe('one'); expect([d.count, d.has('contact.html'), d.undo()]).toEqual([0, true, null]);
  });
  it('a file given another place keeps its contents, and every link follows it both ways', async () => {
    const d = await shop(), was = await broken(d); await move(d, new Map([['shop/lamps.html', 'all/tall/lights.html'], ['img/logo.png', 'pics/logo.png']]));
    expect((await broken(d)).sort()).toEqual(was.map(x => x.replace('shop/lamps.html', 'all/tall/lights.html')).sort()); expect(await d.text('css/site.css')).toContain('url("../pics/logo.png")'); expect(await d.text('index.html')).toContain('href="all/tall/lights.html"'); expect(await d.text('all/tall/lights.html')).toContain('href="../../contact.html#hours"'); expect(await d.text('shop/index.html')).toContain('href="../all/tall/lights.html#tall"');
    expect(d.held).toBeLessThan(5000); const out = memory(await sample()); await writeArchive(out, { name: 'x', start: 'index.html', files: d.now(), generator: 't', was: d.a }); const b = await Archive.open(fromBytes(out.bytes())); expect(await b.verify()).toEqual([]);
  });
  it('knows its first page by another name, and by the old one when that is taken back', async () => {
    const d = await shop(); await d.step('r', () => move(d, new Map([['index.html', 'home.html']]))); await d.step('r', () => move(d, new Map([['home.html', 'start/a.html']]))); expect([d.where('index.html'), d.start]).toEqual(['start/a.html', 'start/a.html']); d.undo(); expect(d.start).toBe('home.html'); d.undo(); expect(d.start).toBe('index.html'); d.remove('index.html'); expect(d.start).toBe('contact.html');
  });
  it('addresses between places', () => { expect([relative('a/b.html', 'a/c.html'), relative('a/b.html', 'c.html'), relative('x.html', 'a b/ü?.png')]).toEqual(['c.html', '../c.html', 'a%20b/ü%3F.png']); });
  it('tests and collections are in the file but make no new version, and the seal breaks with any change', async () => {
    const b = await sample(), a = await Archive.open(fromBytes(b)), d = new Draft(a), r = await checkSite(new Finder(d)), tests = rulesBytes([{ ask: 'no-broken', page: '*', what: '' }])!, seal = sealOf(a.manifest.index.sha256, await sha('SHA-256', tests), 't', r, []);
    const save = async (was: Archive, from: Uint8Array, files: Map<string, Now>, extra = new Map<string, Uint8Array | null>()) => { const o = memory(from); await writeArchive(o, { name: 'x', start: 'index.html', files, generator: 't', was, extra }); return o.bytes(); };
    const two = await save(a, b, d.now(), new Map([[EXTRA.seal, enc(JSON.stringify(seal))], [EXTRA.tests, tests]])), A2 = await Archive.open(fromBytes(two));
    expect(A2.manifest.versions).toEqual([]); expect((await sealIn(A2))?.broken).toBe(2); expect(await rulesIn(A2)).toHaveLength(1);
    /* PB-S07: the same website with other tests, with none, or sealed by an earlier set of checks: the seal is of something else */
    const other = async (x: [string, Uint8Array | null][]) => sealIn(await Archive.open(fromBytes(await save(A2, two, new Draft(A2).now(), new Map(x)))));
    expect(await other([])).not.toBe(null); expect(await other([[EXTRA.tests, rulesBytes([{ ask: 'title', page: 'index.html', what: 'Nope' }])]])).toBe(null); expect(await other([[EXTRA.tests, null]])).toBe(null);
    expect(await other([[EXTRA.seal, enc(JSON.stringify({ ...seal, policy: 0 }))]])).toBe(null); expect(await other([[EXTRA.seal, enc(JSON.stringify({ ...seal, rules: undefined }))]])).toBe(null);
    const less = memory(two); await writeArchive(less, { name: 'x', start: 'index.html', files: new Map([...A2.index.files].filter(([p]) => p !== 'img/lamp.png' && p !== 'img/logo.png')), generator: 't', was: A2, forget: true }); const L = await Archive.open(fromBytes(less.bytes())); expect([L.manifest.versions.length, [...L.parts.keys()].filter(n => n.startsWith('assets/')).length]).toEqual([0, 5]);
    const e = new Draft(A2); e.put('contact.html', '<p>x</p>'); const A3 = await Archive.open(fromBytes(await save(A2, two, e.now()))); expect(await sealIn(A3)).toBe(null); expect(await rulesIn(A3)).toHaveLength(1); expect(A3.manifest.versions).toHaveLength(1);
  });
});

describe('style sheets, colours and fonts', () => {
  it('rules are found where they are, past comments, strings and nesting', () => {
    const css = '/* a{b:c} */ @import "x.css"; a{content:"}{";color:red}\n@media (max-width:9px){ .b , c{x:url(data:a;b{}) ;y:1} }\n@keyframes k{0%{o:0}to{o:1}} d{}';
    expect(rulesOf(css).map(r => [r.head, r.within.length])).toEqual([['a', 0], ['.b , c', 1], ['@keyframes k', 0], ['d', 0]]); expect(declared(css, rulesOf(css)[1])).toEqual([['x', 'url(data:a;b{})'], ['y', '1']]);
  });
  it('a colour changes wherever it is used as one, and nowhere else', async () => {
    const { d } = await site({ 'index.html': '<body bgcolor="#FF0000"><p style="color:red;background:url(red.png)">red</p><style>#f00{color:#f00;font-family:"Red", red}</style><font color="red">x</font>', 'a.css': '.red{border:1px solid RED;background:rgb(255, 0,0)}.x{width:10px}' });
    expect((await looksOf(d)).colours).toEqual([['#ff0000', 6]]); expect(d.count).toBe(0); await recolour(d, new Map([['#ff0000', '#0a0b0c']]));
    expect(await d.text('a.css')).toBe('.red{border:1px solid #0a0b0c;background:#0a0b0c}.x{width:10px}'); expect(await d.text('index.html')).toBe('<body bgcolor="#0a0b0c"><p style="color:#0a0b0c;background:url(red.png)">red</p><style>#f00{color:#0a0b0c;font-family:"Red", red}</style><font color="#0a0b0c">x</font>');
  });
  it('a font gives way to another, with what follows it kept', async () => { const { d } = await site({ 'index.html': '<p>x', 'a.css': 'a{font-family:"Comic Sans MS", cursive}b{font-family:Arial}' }); await refont(d, 'comic sans ms', 'system-ui'); expect(await d.text('a.css')).toBe('a{font-family:system-ui, cursive}b{font-family:Arial}'); });
  it('colours that look alike', () => { expect([...alike([['#333333', 9], ['#343434', 2], ['#ff0000', 1]])]).toEqual([['#343434', '#333333']]); expect([hexOf('#ABC'), hexOf('navy'), hexOf('rgba(0,0,0,.5)')]).toEqual(['#aabbcc', '#000080', null]); });
});

describe('links and shared parts', () => {
  it('finds what a broken link meant, mends it everywhere, or takes it away', async () => {
    const { d } = await site({ 'index.html': '<a href="lmaps.html">L</a> <a href="nope.html">N <b>x</b></a>', 'sub/a.html': '<a href="../lmaps.html#t">L</a>', 'lamps.html': '<p id=t>' });
    expect(meant(d, 'lmaps.html')).toEqual(['lamps.html']); expect(await relink(d, 'index.html', 'lmaps.html', 'lamps.html')).toBe(2); await relink(d, 'index.html', 'nope.html', null); expect(await d.text('index.html')).toBe('<a href="lamps.html">L</a> N <b>x</b>'); expect(await d.text('sub/a.html')).toContain('../lamps.html');
  });
  it('a menu changed on one page is put on the others, its links and its mark right for each', async () => {
    const { d } = await site({ 'index.html': '<body><nav><a href="index.html" aria-current="page">Home</a><a href="sub/a.html">New name</a></nav><p>1', 'sub/a.html': '<body><nav><a href="../index.html">Home</a><a href="a.html" aria-current="page">A</a></nav><p>2', 'sub/b.html': '<p>3' });
    const r = await spread(d, 'index.html', 'menu'); expect([r.changed, r.without]).toEqual([1, ['sub/b.html']]); expect(await d.text('sub/a.html')).toBe('<body><nav><a href="../index.html">Home</a><a aria-current="page" href="a.html">New name</a></nav><p>2');
  });
});

describe('brought up to date', () => {
  const OLD = '<html><head><title></title><style>.col{float:left;width:600px}.side{float:right;width:200px}body{width:960px}p{margin:0 0 12px}</style></head><body bgcolor=ffffff text="#333"><center><font color="navy" size="5" face="Arial">Old</font></center><h1>Our shop</h1><p>We have sold lamps of every kind from the same corner since the year 1982.</p><table width="900"><tr><th>A</th><th>B</th></tr></table><table><tr><td><h2>x</h2></td><td>y</td></tr></table><img src="a.png" title="A lamp"><img src="spacer.gif" width="1"><input placeholder="Your name"><script>gtag("x")</script><script>keep()</script></body></html>';
  it('each change does its own work, and running it again changes nothing', async () => {
    const { d } = await site({ 'index.html': OLD, 'b/c.html': OLD, 'a.png': enc('x'), 'spacer.gif': enc('y') }), all: Fix[] = ['phones', 'tables', 'markup', 'access', 'search', 'trackers', 'css', 'text', 'fresh'];
    await improve(d, all, () => true, { lang: 'en' }); const h = await d.text('index.html'), css = await d.text(SHEET);
    for (const x of ['name="viewport"', '<div style="text-align: center"><span', 'color: #000080; font-family: Arial; font-size: x-large', 'background-color: #ffffff', 'data-wb="wide"', 'data-wb="layout"', 'lang="en"', 'alt="A lamp"', 'alt=""', 'aria-label="Your name"', '<title>Our shop</title>', 'content="We have sold lamps', 'keep()', 'href="webbrick.css"', 'href="shared-1.css"']) expect(h, x).toContain(x);
    for (const x of ['gtag', '<font', '<center', 'bgcolor', '<style']) expect(h).not.toContain(x); expect(await d.text('b/c.html')).toContain('href="../webbrick.css"');
    expect(css).toMatch(/\.col \{ width: auto !important; max-width: 100% !important; float: none !important; \}/); expect(css.split('@media (max-width: 767px)').length).toBe(3);
    const was = new Map(d.changes); await improve(d, all, () => true, { lang: 'en' }); for (const [p] of was) expect(await d.text(p), p).toBe(new TextDecoder().decode((was.get(p) as { bytes: Uint8Array }).bytes));
    expect((await checkSite(new Finder(d))).findings.filter(f => ['viewport', 'title', 'description', 'lang', 'label', 'alt', 'tracker'].includes(f.kind) && f.kind !== 'same-title')).toEqual([]);
  });
  it('a page that needs nothing is left to the letter; stopping leaves the draft as it was', async () => {
    const fine = '<!doctype html><html lang=en><head><meta name=viewport content="width=device-width"><title>T</title><meta name=description content=d></head><body><h1>T</h1></body></html>', { d } = await site({ 'index.html': fine });
    expect([...(await improve(d, ['markup', 'access', 'search', 'trackers', 'lazy', 'css', 'colours'])).values()]).toEqual([0, 0, 0, 0, 0, 0, 0]); expect(d.count).toBe(0);
    await d.step('x', () => improve(d, ['phones'], () => false), () => false); expect(d.count).toBe(0);
  });
  it('pictures get smaller with their links; one a script names is left; unused files are found', async () => {
    const big = new Uint8Array(60_000).map((_, i) => i * 31), { d } = await site({ 'index.html': '<img src="a.jpg" srcset="a.jpg 1x, b.png 2x"><script src="s.js"></script>', 'a.jpg': big, 'b.png': big.slice(1), 's.js': 'load("b.png")', 'old.css': 'x{}', 'film.mp4': enc('f'), 'robots.txt': 'x' });
    const r = await pictures(d, 'balanced', () => true, async () => ({ bytes: enc('small'), type: 'image/webp' })); expect(r).toEqual({ n: 1, saved: 59_995 }); expect(await d.text('index.html')).toContain('src="a.webp" srcset="a.webp 1x, b.png 2x"'); expect(d.info('a.webp')?.type).toBe('image/webp');
    expect((await unused(d)).sort()).toEqual(['film.mp4', 'old.css']); leaveOut(d, ['film.mp4'], 'why'); expect([d.has('film.mp4'), d.missing.at(-1)?.reason]).toEqual([false, 'why']);
  });
});

it('a website’s own tests hold for it as it is, and say what broke', async () => {
  const d = await shop(), rules = (await rulesFrom(d)).filter(r => r.ask !== 'no-broken'); expect(rules.length).toBeGreaterThan(8); expect((await runRules(d, rules)).filter(r => !r.ok)).toEqual([]);
  d.put('contact.html', (await d.text('contact.html')).replace('<h1>Contact', '<h1>Call')); d.put('index.html', (await d.text('index.html')).replace('href="shop/lamps.html"', 'href="contact.html"'));
  expect((await runRules(d, rules)).filter(r => !r.ok).map(r => [r.rule.ask, r.rule.page, r.found])).toEqual([['heading', 'contact.html', 'Call'], ['leads', 'index.html', 'contact.html']].sort((a, b) => rules.findIndex(r => r.ask === a[0] && r.page === a[1]) - rules.findIndex(r => r.ask === b[0] && r.page === b[1])));
  expect((await runRules(d, [{ ask: 'element', page: '*', what: 'nav' }, { ask: 'under', page: '*', what: '1' }, { ask: 'no-trackers', page: '*', what: '' }, { ask: 'text', page: 'gone.html', what: 'x' }])).map(r => r.ok)).toEqual([true, true, false, false]);
});

it('a collection is made from pages built the same, and fills new ones and the list', async () => {
  const post = (h: string, day: string, p: string) => `<!doctype html><html><head><title>${h} - Shop</title><link rel=stylesheet href="../s.css"></head><body><main class="post"><h1>${h}</h1><time>${day}</time><img src="../i/${p}.png" alt="x"><div><p>First of ${h}, quite long words.</p><p>Second</p></div></main></body></html>`;
  const { b, d } = await site({ 'index.html': '<ul><li><a href="news/one.html">One</a> <i>2026-01-01</i></li><li><a href="news/two.html">Two</a> <i>2026-02-02</i></li></ul>', 'news/one.html': post('One', '2026-01-01', 'a'), 'news/two.html': post('Two', '2026-02-02', 'b'), 'news/other.html': '<main class="else"><h1>Else</h1></main>', 's.css': '', 'i/a.png': enc('a'), 'i/b.png': enc('b') });
  const c = await collect(d, 'News', 'news/one.html', T); expect(c.entries.map(e => [e.page, e.values.title, e.values.picture])).toEqual([['news/one.html', 'One', 'i/a.png'], ['news/two.html', 'Two', 'i/b.png']]); expect(c.list?.page).toBe('index.html');
  expect(await publish(d, { ...c, list: undefined })).toBe(0);
  c.entries.push({ page: 'news/three.html', values: { title: 'Three & <b>', date: '2026-03-03', picture: '', text: 'Hello <script>\n\nBye' } }); await publish(d, c); const h = await d.text('news/three.html');
  for (const x of ['<h1>Three &amp; &lt;b&gt;</h1>', '<title>Three &amp; &lt;b&gt; - Shop</title>', '<time>2026-03-03</time>', '<p>Hello &lt;script&gt;</p>', 'href="../s.css"']) expect(h).toContain(x); expect(h).not.toContain('<img');
  const l = await d.text('index.html'); expect([...l.matchAll(/href="([^"]+)"/g)].map(m => m[1])).toEqual(['news/three.html', 'news/two.html', 'news/one.html']); expect(l).toContain('<i>2026-03-03</i>');
  const o = memory(b); await writeArchive(o, { name: 'x', start: 'index.html', files: d.now(), generator: 't', was: d.a, extra: new Map([[EXTRA.content, contentBytes([c])]]) }); expect(await collectionsIn(await Archive.open(fromBytes(o.bytes())))).toEqual([c]);
});

describe('web archives', () => {
  const rec = (url: string, status: string, type: string, body: string | Uint8Array, more = '') => { const b = typeof body === 'string' ? enc(body) : body, h = enc(`HTTP/1.1 ${status}\r\nContent-Type: ${type}\r\n${more}\r\n`), w = enc(`WARC/1.1\r\nWARC-Type: response\r\nWARC-Target-URI: ${url}\r\nWARC-Date: 2026-01-02T03:04:05Z\r\nContent-Length: ${h.length + b.length}\r\n\r\n`); return new Uint8Array(Buffer.concat([w, h, b, enc('\r\n\r\n')])); };
  const recs = [rec('https://a.example/', '200 OK', 'text/html; charset=utf-8', '<base href="/x/"><title>A</title><link rel=stylesheet href="/s.css?v=1"><a href="b#t">b</a><a href="https://else.example/">o</a><img src="https://cdn.example/p.png"><img src="/lost.png">'), rec('https://a.example/x/b', '301 Moved', 'text/html', '', 'Location: /x/b/\r\n'), rec('https://a.example/x/b/', '200 OK', 'text/html', gzipSync(enc('<p id=t>B')), 'Content-Encoding: gzip\r\n'), rec('https://a.example/s.css?v=1', '200 OK', 'text/css', '6\r\na{b:c}\r\n0\r\n\r\n', 'Transfer-Encoding: chunked\r\n'), rec('https://cdn.example/p.png', '200 OK', 'image/png', 'png'), rec('https://a.example/lost.png', '404 Not Found', 'text/html', 'no')];
  const good = async (b: Uint8Array) => { const m = (await openWebArchive(b))!, o = memory(); await writeArchive(o, { ...m, generator: 't' }); const a = await Archive.open(fromBytes(o.bytes())), d = new Draft(a), h = await d.text(a.manifest.start); expect(a.manifest.start).toBe('index.html'); expect([...d.paths()].sort()).toEqual(['index.html', 'other-sites/cdn.example/p.png', [...d.paths()].find(p => p.endsWith('.css')), 'x/b/index.html'].sort()); expect(h).toContain('<a href="x/b/index.html#t">'); expect(h).toContain('href="https://else.example/"'); expect(h).toContain('src="other-sites/cdn.example/p.png"'); expect(h).not.toContain('<base'); expect(await d.text('x/b/index.html')).toBe('<p id=t>B'); expect(a.index.missing).toEqual([{ url: 'https://a.example/lost.png', from: 'index.html', reason: 'HTTP 404' }]); expect(await d.text([...d.paths()].find(p => p.endsWith('.css'))!)).toBe('a{b:c}'); };
  it('a WARC, one packed record by record, and a WACZ become the same website', async () => {
    await good(new Uint8Array(Buffer.concat(recs))); await good(new Uint8Array(Buffer.concat(recs.map(r => gzipSync(r)))));
    await good(zipSync({ 'datapackage.json': enc('{}'), 'pages/pages.jsonl': enc('{"format":"json-pages-1.0"}\n{"url":"https://a.example/"}'), 'archive/data.warc.gz': new Uint8Array(Buffer.concat(recs.map(r => gzipSync(r)))) }, { level: 0 }));
  });
  it('a cut or empty one is said to be so, and names that lead out do not', async () => {
    await expect(openWebArchive(enc('hello'))).rejects.toThrow('not-warc'); expect(await openWebArchive(recs[4])).toBe(null);
    const m = (await openWebArchive(new Uint8Array(Buffer.concat([rec('https://a.example/..%2f..%2fetc/con', '200 OK', 'text/html', 'x'), rec('https://a.example/a', '200 OK', 'text/html', 'x'), rec('https://a.example/a.html/b', '200 OK', 'text/html', 'x'), recs[0].slice(0, 200)]))))!; const o = memory(); await writeArchive(o, { ...m, generator: 't' }); await Archive.open(fromBytes(o.bytes())); expect(m.files.size).toBe(3);
  });
});

describe('seen side by side', () => {
  const pic = (rows: number[]): Pixels => { const W = 40, d = new Uint8ClampedArray(W * rows.length * 4).fill(255); rows.forEach((v, y) => { if (v) for (let x = 5; x < 15; x++) d.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3); }); return { width: W, height: rows.length, data: d }; };
  const lines = (...l: number[]) => l.flatMap(v => [v, v + 1, v + 2, ...Array(20).fill(0)]);
  it('a line put in is one place; what follows only moved', () => { const r = differ(pic(lines(10, 50, 90)), pic(lines(10, 130, 50, 90))); expect(r.places).toHaveLength(1); expect(r.places[0].b[1] - r.places[0].b[0]).toBeLessThanOrEqual(23); expect(r.places[0].x).toEqual([5, 15]); });
  it('the same is no place; another colour is one', () => { const a = pic(lines(10, 50, 90)); expect(differ(a, a)).toEqual({ places: [], share: 0 }); const r = differ(a, pic(lines(10, 170, 90))); expect(r.places).toEqual([{ a: [23, 26], b: [23, 26], x: [5, 15] }]); });
  it('a PDF page ends between lines', () => { expect(cuts(250, 100, [{ y: 90, h: 20 }, { y: 180, h: 5 }])).toEqual([0, 90, 190, 250]); expect(cuts(250, 100, [{ y: 0, h: 250 }])).toEqual([0, 100, 200, 250]); });
});

it('a page’s movement is kept beside it and comes back as it was', () => {
  const k = { ...trackOf('m1', 'rise', 200), points: [{ at: 0, o: 0, x: 0, y: 24, s: 1, r: 0 }, { at: 40, o: 1, x: 0, y: -4, s: 1, r: 0 }, { at: 100, o: 1, x: 0, y: 0, s: 1, r: 0 }] }, page = '<html><head><title>x</title>\n</head><body><p data-motion="m1">x</p></body></html>', out = putMotion(page, [k, trackOf('m2', 'fade')]);
  expect(out).toContain('@keyframes pb-m1 { 0%'); expect(out).toContain('prefers-reduced-motion: no-preference'); expect(out).not.toContain('m2'); expect(takeMotion(out)).toEqual({ html: page, tracks: [k] }); expect(putMotion(page, [k])).toBe(out);
  expect(takeMotion('<style data-pb-motion="[{&quot;id&quot;:&quot;m1}</style><script>&quot;}]">a{}</style>').tracks).toEqual([]); expect(motionCss([{ ...k, when: 'view' }])).toContain('animation-timeline: view()');
});
