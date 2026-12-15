// Websites kept as one file (docs/brickweb-1.md): the container, the format, saving versions, the page made safe, the checks.
import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { Archive, diff, pathOk, writeArchive, writeZip, VERSIONS, type Now } from '../src/web/brickweb/archive';
import { Broken, cached, fromBytes, readDirectory, readEntry, ZipWriter, type Source } from '../src/web/brickweb/zip';
import { Sha256 } from '../src/web/brickweb/sha256';
import { Finder, wholePage } from '../src/web/brickweb/page';
import { checkSite, blocks } from '../src/web/brickweb/check';
import { ensure, filesOf, nowOf, copyPage } from '../src/web/brickweb/edit';
import { pagesOf, put, textOf, type Site } from '../src/web/site';
import { hash, memory, REFUSED, sample, SITE, small, tampered } from './brickweb-make';

const DIR = join(__dirname, 'fixtures/brickweb'), write = process.env.BRICKWEB_FIXTURES === 'write';
const why = async (b: Uint8Array) => { try { await Archive.open(fromBytes(b)); return 'opened'; } catch (e) { return e instanceof Broken ? e.why : String(e); } };
const text = (b: Uint8Array) => new TextDecoder().decode(b), bytes = (s: string) => new TextEncoder().encode(s);
async function save(a: Archive, was: Uint8Array, change: (m: Map<string, Now>) => void, note = '') { const m = new Map<string, Now>(a.index.files); change(m); const out = memory(was); await writeArchive(out, { name: a.manifest.name, start: a.manifest.start, files: m, note, generator: 't', was: a }); return out; }

describe('the fixtures', () => {
  it('the sample is the one kept, opens, and holds every file once', async () => {
    const b = await sample(), at = join(DIR, 'sample-shop.brickweb');
    if (write) { mkdirSync(join(DIR, 'refused'), { recursive: true }); writeFileSync(at, b); writeFileSync(join(DIR, 'tampered-page.brickweb'), tampered()); for (const [n, [, make]] of Object.entries(REFUSED)) writeFileSync(join(DIR, 'refused', `${n}.brickweb`), make()); writeFileSync(join(DIR, 'refused', 'reasons.json'), `${JSON.stringify(Object.fromEntries(Object.entries(REFUSED).map(([n, [w]]) => [n, w])), null, 2)}\n`); }
    expect(existsSync(at)).toBe(true);
    const a = await Archive.open(fromBytes(new Uint8Array(readFileSync(at))));
    expect([...a.index.files.keys()].sort()).toEqual(Object.keys(SITE).sort());
    for (const [p, f] of a.index.files) expect(hash(await a.read(f)), p).toBe(f.sha256);
    /* two pictures alike are one */
    expect([...a.parts.keys()].filter(n => n.startsWith('assets/')).length).toBe(Object.keys(SITE).length - 1);
    expect(a.sizes.once).toBeLessThan(a.sizes.all);
    expect(await a.verify()).toEqual([]);
    /* any ZIP program reads it */
    expect(text(unzipSync(b).mimetype)).toBe('application/vnd.brickweb+zip');
  });
  for (const [name, [reason]] of Object.entries(REFUSED)) it(`refuses ${name}`, async () => { expect(await why(new Uint8Array(readFileSync(join(DIR, 'refused', `${name}.brickweb`))))).toBe(reason); });
  it('opens a right one made the same way; a page changed since is refused when it is read, and named', async () => {
    expect(await why(small())).toBe('opened');
    const a = await Archive.open(fromBytes(new Uint8Array(readFileSync(join(DIR, 'tampered-page.brickweb')))));
    await expect(a.read(a.index.files.get('index.html')!)).rejects.toThrow('changed');
    expect(await a.verify()).toEqual(['index.html']);
  });
});

describe('the container', () => {
  it('every cut and every changed byte of a small file is refused or reads the same, never throws anything else', async () => {
    const b = small(); let refused = 0;
    for (let i = 0; i < b.length; i++) {
      const c = b.slice(); c[i] ^= 0x41;
      for (const x of [c, b.slice(0, i)]) try { const a = await Archive.open(fromBytes(x)); for (const f of a.index.files.values()) expect(hash(await a.read(f))).toBe(f.sha256); } catch (e) { expect(e, `${i}`).toBeInstanceOf(Broken); refused++; }
    }
    expect(refused).toBeGreaterThan(b.length);
  }, 60_000);
  it('opens a file of gigabytes by reading only its ends (ZIP64)', async () => {
    /* 5 GB of nothing between two parts, made up as it is read */
    const head = memory(), z = new ZipWriter(head); const page = small();
    void page; await z.add('first', bytes('one'));
    const GAP = 5 * 2 ** 30, out = head.bytes(), inner = z as unknown as { at: number }; inner.at += GAP;
    await z.add('last', bytes('two')); await z.end();
    const all = head.bytes(), tail = all.slice(out.length); let read = 0;
    const s: Source = { size: out.length + GAP + tail.length, async read(at, len) { read += len; const b = new Uint8Array(Math.max(0, Math.min(len, this.size - at))); for (let i = 0; i < b.length; i++) { const p = at + i; b[i] = p < out.length ? out[p] : p >= out.length + GAP ? tail[p - out.length - GAP] : 0; } return b; } };
    const d = await readDirectory(s);
    expect([...d.keys()]).toEqual(['first', 'last']); expect(d.get('last')!.at).toBeGreaterThan(2 ** 32);
    expect(text(await readEntry(s, d.get('last')!))).toBe('two');
    expect(read).toBeLessThan(100_000);
  });
  it('reads a page without reading the rest', async () => {
    const big = new Uint8Array(8_000_000).map((_, i) => (i * 7919) >>> 5), m = memory();
    await writeArchive(m, { name: 'x', start: 'index.html', generator: 't', files: new Map<string, Now>([['index.html', { bytes: bytes('<h1>x</h1>'), type: 'text/html' }], ['film.mp4', { bytes: big, type: 'video/mp4' }]]) });
    const b = m.bytes(); let read = 0; const a = await Archive.open({ size: b.length, read: async (at, len) => { read += len; return b.slice(at, at + len); } });
    await a.read(a.index.files.get('index.html')!);
    expect(read).toBeLessThan(2_000_000);
  });
  it('small reads are gathered; one past the end is short, not made up', async () => {
    let n = 0; const b = new Uint8Array(1000).map((_, i) => i), c = cached({ size: 1000, read: async (at, len) => { n++; return b.slice(at, at + len); } }, 100, 2);
    for (let i = 0; i < 10; i++) expect(await c.read(95 + i, 10)).toEqual(b.slice(95 + i, 105 + i));
    expect(n).toBe(2); expect((await c.read(995, 50)).length).toBe(5);
  });
  it('the hash for large files is SHA-256, however it is fed', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) { const b = new Uint8Array(n).map((_, i) => i * 3), s = new Sha256(); for (let i = 0; i < n; i += 7) s.add(b.subarray(i, i + 7)); expect(s.hex(), String(n)).toBe(hash(b)); }
  });
  it('paths every system can hold', () => {
    for (const p of ['index.html', 'a/b c/ü.png', 'আমাদের/দল.html']) expect(pathOk(p), p).toBe(true);
    for (const p of ['', '/a', 'a//b', 'a/../b', './a', 'a\\b', 'a:b', 'nul', 'x/AUX.txt', 'a.', 'a ', '.htaccess', 'a\u0000', 'x'.repeat(401), Array(17).fill('a').join('/')]) expect(pathOk(p), p).toBe(false);
  });
});

describe('saving', () => {
  it('keeps the version before, carries contents over without unpacking them, and leaves untouched files as they were', async () => {
    const one = await sample(), a = await Archive.open(fromBytes(one));
    const out = await save(a, one, m => { m.set('contact.html', { bytes: bytes('<h1>New</h1>'), type: 'text/html' }); m.delete('shop/index.html'); }, 'shorter'), two = out.bytes();
    expect(out.copied).toBeGreaterThan(0);
    const b = await Archive.open(fromBytes(two));
    expect(diff(a.index, b.index)).toEqual({ added: [], gone: ['shop/index.html'], changed: ['contact.html'] });
    for (const [p, f] of a.index.files) if (b.has(p) && p !== 'contact.html') expect(b.index.files.get(p)).toEqual(f);
    expect(b.index.missing).toEqual(a.index.missing); expect(b.manifest.source).toEqual(a.manifest.source);
    const first = await b.version(b.manifest.versions[0].id);
    expect(first).toEqual(a.index); expect(hash(await b.read(first.files.get('contact.html')!))).toBe(first.files.get('contact.html')!.sha256);
    expect(b.manifest.note).toBe('shorter'); expect(await b.verify()).toEqual([]);
  });
  it('keeps the first version and the latest, and drops contents no version uses', async () => {
    let file = await sample(); const first = await Archive.open(fromBytes(file));
    for (let i = 0; i < VERSIONS + 4; i++) { const a = await Archive.open(fromBytes(file)); file = (await save(a, file, m => m.set('n.txt', { bytes: bytes(`n ${i}`), type: 'text/plain' }))).bytes(); }
    const a = await Archive.open(fromBytes(file));
    expect(a.manifest.versions.length).toBe(VERSIONS);
    expect((await a.version(a.manifest.versions[0].id)).files.size).toBe(first.index.files.size);
    const uses = new Set([...a.index.files.values()].map(f => f.sha256)); for (const v of a.manifest.versions) for (const f of (await a.version(v.id)).files.values()) uses.add(f.sha256);
    expect([...a.parts.keys()].filter(n => n.startsWith('assets/')).length).toBe(uses.size);
    expect(a.parts.has(`assets/sha256/${hash(bytes('n 1'))}`)).toBe(false);
  });
  it('keeps folders a later 1.x may add', async () => {
    const b = small(x => { x.manifest.version = '1.7'; x.parts.push({ name: 'snapshots/phone.webp', data: bytes('pic') }); }), a = await Archive.open(fromBytes(b));
    expect(text(unzipSync((await save(a, b, () => {})).bytes())['snapshots/phone.webp'])).toBe('pic');
  });
  it('goes out as an ordinary .zip with every file at its path', async () => {
    const b = await sample(), a = await Archive.open(fromBytes(b)), out = memory(b); await writeZip(out, a);
    const z = unzipSync(out.bytes()); expect(Object.keys(z).sort()).toEqual(Object.keys(SITE).sort());
    for (const [p, [, x]] of Object.entries(SITE)) expect(z[p], p).toEqual(typeof x === 'string' ? bytes(x) : x);
  });
});

describe('a page looked at', () => {
  const open = async (b: Uint8Array) => new Finder(filesOf(await Archive.open(fromBytes(b))));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  it('has its own rules first, no scripts, no links that tell anybody, and its files put in', async () => {
    const w = await wholePage(await open(await sample()), 'index.html');
    expect(w.html).toMatch(/^<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
    expect(w.html).not.toMatch(/<script|analytics|preconnect|stylesheet/);
    expect(w.html).toContain('src="blob:x"'); expect(w.html).toContain('url("data:image/png;base64,');
  });
  it('tricks to run, move on, or set other rules are gone', async () => {
    const bad = '<html><head><base href="https://evil.example/"><meta http-equiv=refresh content="0;url=https://evil.example/"><meta http-equiv="Content-Security-Policy" content="default-src *"><link rel="dns-prefetch" href="//evil.example"><link rel=icon href=https://evil.example/i.ico></head><body><SCRIPT>x</SCRIPT ><svg><script>y</script></svg><template><script>z</script></template><p>ok</p>';
    const { html } = await wholePage(await open(small(() => {}, { text: bad })), 'index.html');
    expect(html).not.toMatch(/evil\.example|<script/i); expect(html).toContain('<p>ok</p>'); expect(html.match(/Content-Security-Policy/g)).toHaveLength(1);
  });
  it('links are followed inside the website only', async () => {
    const f = await open(await sample());
    expect(f.follow('shop/index.html', 'lamps.html')).toEqual({ to: 'shop/lamps.html', hash: '' });
    expect(f.follow('index.html', 'shop/')).toEqual({ to: 'shop/index.html', hash: '' });
    expect(f.follow('shop/lamps.html', '/contact?x=1#hours')).toEqual({ to: 'contact.html', hash: 'hours' });
    expect(f.follow('index.html', 'gone.html')).toEqual({ missing: 'gone.html' });
    expect(f.follow('index.html', 'javascript:alert(1)')).toEqual({ out: 'javascript:alert(1)' });
    expect(f.follow('index.html', '../../../etc/passwd')).toEqual({ missing: '../../../etc/passwd' });
  });
});

it('the checks find what is wrong, where', async () => {
  const a = await Archive.open(fromBytes(await sample())), r = await checkSite(new Finder(filesOf(a)), a.index.missing), has = (kind: string) => r.findings.filter(f => f.kind === kind).map(f => [f.page, f.what]);
  expect(has('link')).toEqual([['index.html', 'gone.html']]);
  expect(has('anchor')).toEqual([['shop/lamps.html', '../contact.html#map']]);
  expect(has('file')).toEqual([['shop/lamps.html', 'photo.jpg']]);
  expect(has('uncaptured')).toEqual([['shop/lamps.html', 'https://shop.example/shop/photo.jpg']]);
  expect(has('tracker')).toEqual([['index.html', 'www.google-analytics.com']]);
  expect(has('outside')).toEqual([['index.html', 'fonts.example.com']]);
  expect(has('form')).toEqual([['contact.html', 'forms.example.com']]);
  expect(has('alt')).toEqual([['shop/lamps.html', '']]); expect(has('label')).toEqual([['contact.html', '']]);
  expect(has('title')).toEqual([]); expect(blocks(r)).toHaveLength(2);
  expect([r.pages, r.used.get('css/site.css'), r.stopped]).toEqual([4, 4, false]);
  expect((await checkSite(new Finder(filesOf(a)), [], n => n < 2)).stopped).toBe(true);
});

describe('in Web Studio', () => {
  const site = async (): Promise<Site> => ({ name: 'Sample shop', files: new Map(), changed: new Set(), web: { a: await Archive.open(fromBytes(await sample())), held: { src: fromBytes(new Uint8Array()) }, gone: new Set() } });
  it('only the page shown and what it uses is out of the file; what was changed stays when another page is shown', async () => {
    const s = await site(); expect(pagesOf(s)).toEqual(['index.html', 'contact.html', 'shop/index.html', 'shop/lamps.html']);
    await ensure(s, 'shop/lamps.html');
    expect([...s.files.keys()].sort()).toEqual(['css/site.css', 'img/lamp.png', 'img/logo.png', 'shop/lamps.html']);
    put(s, 'shop/lamps.html', textOf(s, 'shop/lamps.html')!.replace('A tall lamp.', 'A taller lamp.'));
    await ensure(s, 'contact.html');
    expect(s.files.has('shop/lamps.html')).toBe(true); expect(s.files.has('img/lamp.png')).toBe(false);
    const now = nowOf(s); expect([...now].filter(([, f]) => 'bytes' in f).map(([p]) => p)).toEqual(['shop/lamps.html']);
    expect(now.get('shop/lamps.html')).toMatchObject({ title: 'Lamps', url: 'https://shop.example/shop/lamps.html' });
  });
  it('a new page is a copy beside the one shown; a page taken away is out of the next version', async () => {
    const s = await site(); await ensure(s, 'shop/lamps.html');
    expect(copyPage(s, 'shop/lamps.html', 'rugs.html', 'Rugs & mats')).toBe('shop/rugs.html');
    expect(textOf(s, 'shop/rugs.html')).toContain('<title>Rugs &amp; mats</title>');
    s.web!.gone.add('contact.html'); expect([...nowOf(s).keys()]).not.toContain('contact.html'); expect(pagesOf(s)).toContain('shop/rugs.html');
  });
  it('an older encoding is edited in UTF-8 and says so; unchanged, the file keeps its own', async () => {
    const raw = Uint8Array.from('<html><head><meta charset="windows-1252"><title>Caf\u00e9</title></head><body>\u00e9</body></html>', c => c.charCodeAt(0)), m = memory();
    await writeArchive(m, { name: 'x', start: 'index.html', generator: 't', files: new Map([['index.html', { bytes: raw, type: 'text/html' }]]) });
    const s = await site(); s.web!.a = await Archive.open(fromBytes(m.bytes())); await ensure(s, 'index.html');
    expect(textOf(s, 'index.html')).toContain('charset="utf-8"><title>Café'); expect('bytes' in nowOf(s).get('index.html')!).toBe(false);
  });
});
