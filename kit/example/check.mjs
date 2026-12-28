// Runs every function of the built kit in plain Node, with good files and bad ones. GitHub runs it on Linux x64 and
// ARM64 with the same built folder; nothing is installed there.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { kit } from '../dist/kit.js';
import { pdf, png } from './make.mjs';

const ok = r => { assert.equal(r.v, 1); assert.ok(r.ok, r.error?.message); return r; }, sized = b => [new DataView(b.buffer, b.byteOffset).getUint32(16), new DataView(b.buffer, b.byteOffset).getUint32(20)];
const doc = pdf(Array.from({ length: 30 }, (_, i) => Array.from({ length: 34 }, (_, k) => `Page ${i + 1}, line ${k + 1}: the quick brown fox jumps over the lazy dog.`)));
const checks = {
  async version() { const v = kit.version(); assert.equal(v.v, 1); assert.equal(v.kit, JSON.parse(readFileSync(new URL('../dist/package.json', import.meta.url), 'utf8')).version); for (const f of ['identify', 'readText', 'renderPage', 'draw', 'photoInfo', 'openPhoto', 'pdfReader', 'version']) { assert.ok(v.functions.includes(f), f); assert.equal(typeof kit[f], 'function', f); } },
  async identify() { const r = ok(await kit.identify('wrong-name.txt', doc)); assert.equal(r.kind, 'pdf'); assert.equal(r.pages, 30); assert.match(r.warnings.join(), /\.txt.*PDF/); assert.equal(ok(await kit.identify('a.jpg', png(4, 4))).kind, 'png'); },
  async readText() { const r = ok(await kit.readText('a.pdf', doc, { maxPages: 3 })); assert.equal(r.pages, 30); assert.match(r.parts[2].text, /Page 3, line 1: the quick brown fox/); assert.ok(r.notes.length); assert.match(ok(await kit.readText('a.txt', new TextEncoder().encode('Grüße, বাংলা'))).parts[0].text, /Grüße, বাংলা/); },
  async pdfReader() { const r = await kit.pdfReader().read(doc, { maxPages: 2 }); assert.equal(r.total, 30); assert.equal(r.pages.length, 2); assert.match(r.pages[1].lines[0], /^Page 2, line 1/); await assert.rejects(kit.pdfReader().read(new Uint8Array(randomBytes(500)), { maxPages: 2 })); },
  async renderPage() { const r = ok(await kit.renderPage(doc, 2, 800)); assert.equal(r.width, 800); assert.deepEqual(sized(r.png), [r.width, r.height]); assert.ok(!(await kit.renderPage(doc, 31, 800)).ok); },
  async draw() { const a = ok(await kit.draw('flowchart TD\n A[One] --> B[Two <script>]')), b = ok(await kit.draw('flowchart TD\n A[One] --> B[Two <script>]')); assert.equal(a.svg, b.svg); assert.ok(!/<script/i.test(a.svg)); for (const p of a.parts) assert.ok(a.svg.includes(`id="${p.id}"`), p.id); assert.ok(ok(await kit.draw({ boxes: [{ id: 'x', label: 'Maybe', guess: true }] })).svg.includes('stroke-dasharray')); },
  async photos() { const p = png(400, 200), i = ok(await kit.photoInfo(p)); assert.deepEqual([i.width, i.height, i.orientation], [400, 200, 1]); const o = ok(await kit.openPhoto(p, 100, { as: 'rgba' })); assert.deepEqual([o.width, o.height, ...o.rgba.slice(0, 4)], [100, 50, 255, 0, 0, 255]); assert.deepEqual(sized(ok(await kit.openPhoto(p, 100)).png), [100, 50]); },
  /* (an iPhone's kind of photo, turned and in Display P3, and an AVIF: made for the tests, in the repository) */
  async heicAndAvif() {
    const at = new URL('../../tests/fixtures/photos/', import.meta.url);
    const close = (got, want) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) <= 8, `${[...got]} is not ${want}`)), at4 = (o, x, y) => o.rgba.slice((y * o.width + x) * 4, (y * o.width + x) * 4 + 4);
    const heic = new Uint8Array(readFileSync(new URL('p3-turned.heic', at))), before = heic.slice(), i = ok(await kit.photoInfo(heic)), h = ok(await kit.openPhoto(heic, undefined, { as: 'rgba' })); assert.equal(i.kind, 'heic'); assert.deepEqual([h.width, h.height], [48, 64]); assert.deepEqual(heic, before);
    close(at4(h, 36, 16), [217, 42, 23, 255]); const a = ok(await kit.openPhoto(new Uint8Array(readFileSync(new URL('p3.avif', at))), undefined, { as: 'rgba' })); close(at4(a, 16, 12), [217, 42, 23, 255]);
    assert.deepEqual(sized(ok(await kit.openPhoto(heic, 24)).png), [24, 32]);
  },
  /* a wrong success fails too: from rubbish there are no words, no page and no photo, or a note says what is wrong */
  async badFiles() {
    const starts = ['', '%PDF-1.7\n', 'PK\x03\x04', '\x89PNG\r\n\x1a\n', '\xff\xd8\xff\xe1', 'II*\0', '8BPS\0\x01', 'GIF89a', 'RIFF\0\0\0\0WEBP', '\0\0\0\x18ftypheic', '\0\0\0\x18ftypavif', '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'];
    for (const s of starts) {
      const b = new Uint8Array(Buffer.concat([Buffer.from(s, 'latin1'), randomBytes(3000)])), [what, words, page, info, photo] = await Promise.all([kit.identify('x', b), kit.readText('x.pdf', b), kit.renderPage(b, 1, 300), kit.photoInfo(b), kit.openPhoto(b, 300)]);
      for (const r of [what, words, page, info, photo]) { assert.equal(typeof r.ok, 'boolean'); if (!r.ok) assert.ok(r.error.code && r.error.message); }
      const said = JSON.stringify(s);
      assert.ok(!words.ok || !words.parts.length, `${said}: words out of nothing`); for (const [n, r] of Object.entries({ page, photo })) assert.ok(!r.ok || r.notes.length, `${said}: a ${n} out of nothing, and no word about it`);
    }
    for (const n of [100, 2000, doc.length - 300]) { const r = await kit.readText('x.pdf', doc.slice(0, n)); assert.ok(!r.ok ? r.error.code === 'damaged' : r.notes.length, `cut at ${n}: read as if it were whole`); }
  },
  /* budgets far above what these take (a Raspberry Pi is about five times slower than GitHub's computers): what makes the
     kit many times slower or hungrier fails here, on x64 and on ARM64 */
  async bigFiles() {
    const within = async (what, ms, run) => { const t = performance.now(), r = await run(), took = Math.round(performance.now() - t); console.log(`      ${what}: ${took} ms (at most ${ms})`); assert.ok(took < ms, `${what} took ${took} ms, more than ${ms}`); return r; };
    const big = pdf(Array.from({ length: 300 }, (_, i) => Array.from({ length: 34 }, (_, k) => `Page ${i + 1}, line ${k + 1}: the quick brown fox jumps over the lazy dog.`)));
    const r = ok(await within('the words of 300 PDF pages', 40_000, () => kit.readText('big.pdf', big, { timeoutMs: 90_000 }))); assert.equal(r.parts.length, 300);
    ok(await within('its last page as a picture', 10_000, () => kit.renderPage(big, 300, 900)));
    const photo = png(4000, 3000), o = ok(await within('a picture of 12 megapixels', 15_000, () => kit.openPhoto(photo, 900))); assert.deepEqual([o.width, o.height, o.fullWidth], [900, 675, 4000]);
    const mb = Math.round(process.resourceUsage().maxRSS / 1024); assert.ok(mb < 900, `${mb} MB of memory, more than 900`);
  },
  async stopping() { const a = new AbortController(), p = kit.readText('a.pdf', doc, { signal: a.signal }); a.abort(); assert.equal((await p).error.code, 'cancelled'); assert.equal((await kit.renderPage(doc, 1, 4000, { timeoutMs: 1 })).error.code, 'timeout'); ok(await kit.identify('a.pdf', doc)); },
};
let bad = 0; for (const [name, run] of Object.entries(checks)) { const t = performance.now(); try { await run(); console.log(`ok    ${name} (${Math.round(performance.now() - t)} ms)`); } catch (e) { bad++; console.log(`FAIL  ${name}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`); } }
kit.close(); console.log(`${process.arch}, Node ${process.version}: ${bad ? `${bad} failed` : 'all passed'}, most memory ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`); process.exitCode = bad ? 1 : 0;
