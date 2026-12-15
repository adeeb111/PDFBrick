// Builds the .brickweb fixtures (tests/fixtures/brickweb): a small captured website, and files that must be refused, each
// wrong in one way. Not a test file. VeraXfer is tested against the same files (docs/brickweb-1.md).
//   BRICKWEB_FIXTURES=write npx vitest run tests/brickweb.test.ts
import { deflateSync } from 'fflate';
import { createHash } from 'node:crypto';
import { writeArchive, type Now } from '../src/web/brickweb/archive';
import { crc32, fromBytes, type Sink } from '../src/web/brickweb/zip';

const enc = (s: string) => new TextEncoder().encode(s);
export const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
/** A sink in memory; `copy` takes from the bytes given. */
export function memory(from?: Uint8Array): Sink & { bytes(): Uint8Array; copied: number } {
  const parts: Uint8Array[] = [];
  return { copied: 0, async write(b) { parts.push(b.slice()); }, async copy(at, len) { this.copied += len; parts.push(from!.slice(at, at + len)); }, bytes: () => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; } };
}
const page = (title: string, up: string, body: string, head = '') => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${title} of the sample shop">
  <link rel="stylesheet" href="${up}css/site.css">${head}
</head>
<body>
  <header><img src="${up}img/logo.png" alt="Sample shop"><nav><a href="${up}index.html">Home</a> <a href="${up}shop/lamps.html">Lamps</a> <a href="${up}contact.html#hours">Contact</a></nav></header>
  <main><h1>${title}</h1>
${body}
  </main>
</body>
</html>
`;
/* a 2 by 2 picture */
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64'));
export const SITE: Record<string, [string, string | Uint8Array]> = {
  'index.html': ['text/html', page('Home', '', '    <p>Welcome to the shop.</p>\n    <p><a href="shop/">All lamps</a> · <a href="gone.html">Old offers</a> · <a href="https://example.org/">A friend</a></p>\n    <script>document.body.textContent = "scripts ran"</script>', '\n  <script src="https://www.google-analytics.com/analytics.js"></script>\n  <link rel="preconnect" href="https://fonts.example.com">')],
  'contact.html': ['text/html', page('Contact', '', '    <p id="hours">Open 9 to 5.</p>\n    <form action="https://forms.example.com/send"><input name="q"><button>Send</button></form>')],
  'shop/index.html': ['text/html', page('All lamps', '../', '    <ul><li><a href="lamps.html">Lamps</a></li><li><a href="/shop/lamps.html#tall">Tall lamps</a></li></ul>')],
  'shop/lamps.html': ['text/html', page('Lamps', '../', '    <p id="tall">A tall lamp.</p>\n    <img src="../img/lamp.png" alt="A lamp"><img src="photo.jpg">\n    <p><a href="../contact.html#map">Where we are</a></p>')],
  'css/site.css': ['text/css', 'body { margin: 0; font-family: sans-serif; color: #1d1d1f; }\nheader { background: #eef1f6 url("../img/logo.png") no-repeat right; padding: 16px; }\nmain { padding: 24px; }\nh1 { color: rgb(0, 90, 60); }\n'],
  'img/logo.png': ['image/png', PNG], 'img/lamp.png': ['image/png', PNG],
};
export const MISSING = [{ url: 'https://shop.example/shop/photo.jpg', path: 'shop/photo.jpg', from: 'shop/lamps.html', reason: 'HTTP 404' }];
export async function sample(): Promise<Uint8Array> {
  const files = new Map<string, Now>(Object.entries(SITE).map(([p, [type, b]]) => [p, { bytes: typeof b === 'string' ? enc(b) : b, type, url: `https://shop.example/${p}`, ...(type === 'text/html' ? { title: /<title>(.*?)</.exec(b as string)![1] } : {}) }]));
  const out = memory();
  await writeArchive(out, { name: 'Sample shop', start: 'index.html', files, missing: MISSING, generator: 'fixture', now: new Date('2026-12-15T12:00:00Z'), source: { url: 'https://shop.example/', captured: '2026-12-15T12:00:00Z', scope: 'site', quality: 'original' } });
  return out.bytes();
}

interface Part { name: string; data: Uint8Array; method?: number; flags?: number; size?: number; local?: string }
/** A ZIP written as told, right or wrong. */
export function zip(parts: Part[], o: { overlap?: boolean; comment?: string } = {}): Uint8Array {
  const out: Uint8Array[] = [], dir: Uint8Array[] = []; let at = 0, first = 0;
  parts.forEach((p, i) => {
    const method = p.method ?? 0, packed = method === 8 ? deflateSync(p.data) : p.data, n = enc(p.name), l = enc(p.local ?? p.name), size = p.size ?? p.data.length, crc = crc32(p.data);
    const h = new Uint8Array(30 + l.length), v = new DataView(h.buffer); v.setUint32(0, 0x04034b50, true); v.setUint16(6, p.flags ?? 0x800, true); v.setUint16(8, method, true); v.setUint32(14, crc, true); v.setUint32(18, packed.length, true); v.setUint32(22, size, true); v.setUint16(26, l.length, true); h.set(l, 30);
    const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer); w.setUint32(0, 0x02014b50, true); w.setUint16(8, p.flags ?? 0x800, true); w.setUint16(10, method, true); w.setUint32(16, crc, true); w.setUint32(20, packed.length, true); w.setUint32(24, size, true); w.setUint16(28, n.length, true);
    w.setUint32(42, o.overlap && i > 0 ? first : at, true); c.set(n, 46); if (!i) first = at;
    out.push(h, packed); at += h.length + packed.length; dir.push(c);
  });
  const len = dir.reduce((n, d) => n + d.length, 0), note = enc(o.comment ?? ''), e = new Uint8Array(22 + note.length), v = new DataView(e.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, parts.length, true); v.setUint16(10, parts.length, true); v.setUint32(12, len, true); v.setUint32(16, at, true); v.setUint16(20, note.length, true); e.set(note, 22);
  return new Uint8Array(Buffer.concat([...out, ...dir, e]));
}
/** A website of one page; `change` makes it wrong. */
export function small(change: (x: { manifest: Record<string, unknown>; index: { files: Record<string, unknown>; missing: unknown[] }; parts: Part[]; page: Uint8Array }) => void = () => {}, o: Parameters<typeof zip>[1] & { keepHash?: boolean; text?: string } = {}): Uint8Array {
  const body = enc(o.text ?? '<!doctype html><title>One</title><h1>One</h1>'), h = hash(body);
  const x = { page: body, manifest: { format: 'brickweb', version: '1.0', name: 'One', start: 'index.html', created: '2026-12-15T12:00:00.000Z', modified: '2026-12-15T12:00:00.000Z', generator: 'fixture', versions: [] } as Record<string, unknown>, index: { files: { 'index.html': { sha256: h, size: body.length, type: 'text/html' } } as Record<string, unknown>, missing: [] }, parts: [{ name: `assets/sha256/${h}`, data: body }] as Part[] };
  const before = enc(JSON.stringify(x.index)); change(x);
  const index = enc(JSON.stringify(x.index)), vouched = o.keepHash ? before : index;
  x.manifest.index ??= { path: 'index.json', sha256: hash(vouched), size: index.length };
  return zip([{ name: 'mimetype', data: enc('application/vnd.brickweb+zip') }, { name: 'manifest.json', data: enc(JSON.stringify(x.manifest)) }, { name: 'index.json', data: index }, ...x.parts], o);
}
const also = (path: string) => small(x => { x.index.files[path] = x.index.files['index.html']; });
/** Files that must not open, by the reason a reader gives. */
export const REFUSED: Record<string, [why: string, make: () => Uint8Array]> = {
  'not-a-zip': ['not-zip', () => enc('<!doctype html><p>a page, renamed</p>')],
  'cut-short': ['not-zip', () => small().slice(0, -30)],
  'newer-format': ['newer', () => small(x => { x.manifest.version = '2.0'; })],
  'no-manifest': ['manifest', () => zip([{ name: 'index.json', data: enc('{}') }])],
  'index-changed': ['changed', () => small(x => { x.index.missing.push({ url: 'https://a.example/', reason: 'x' }); }, { keepHash: true })],
  'path-climbs-out': ['path', () => also('../outside.html')],
  'path-from-root': ['path', () => also('/etc/passwd.html')],
  'path-drive': ['path', () => also('C:/Windows/a.html')],
  'path-device': ['path', () => also('css/con.css')],
  'path-hidden': ['path', () => also('.git/config.html')],
  'paths-differ-in-case': ['twice', () => also('INDEX.html')],
  'path-file-and-folder': ['path', () => also('index.html/a.html')],
  'part-name-climbs-out': ['name', () => small(x => { x.parts.push({ name: '../../evil.exe', data: enc('x') }); })],
  'part-name-backslash': ['name', () => small(x => { x.parts.push({ name: '..\\evil.exe', data: enc('x') }); })],
  'part-twice': ['twice', () => small(x => { x.parts.push({ name: 'index.json', data: enc('{"files":{}}') }); })],
  'parts-overlap': ['overlap', () => small(x => { x.parts.push({ name: 'search/a', data: x.page }); }, { overlap: true })],
  'bomb': ['bomb', () => small(x => { x.parts.push({ name: 'search/a', data: enc('aaaa'), method: 8, size: 4_000_000_000 }); })],
  'locked': ['locked', () => small(x => { x.parts.push({ name: 'search/a', data: enc('a'), flags: 0x801 }); })],
  'content-absent': ['absent', () => small(x => { (x.index.files['index.html'] as { sha256: string }).sha256 = '0'.repeat(64); })],
  'size-wrong': ['size', () => small(x => { (x.index.files['index.html'] as { size: number }).size++; })],
  'start-absent': ['manifest', () => small(x => { x.manifest.start = 'home.html'; })],
};
/** Opens, but the page's contents are not what the index vouches for: refused when the page is read. */
export const tampered = () => { const b = small(); const i = Buffer.from(b).indexOf('<h1>One'); b[i + 4] = 'T'.charCodeAt(0); return b; };
export const source = fromBytes;
