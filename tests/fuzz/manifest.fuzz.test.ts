// Fuzz: a .brick project file checked before it is used (src/project/manifest.ts). Damaged archives, lying
// directories and random contents lists must be answered with a reason or an Error, quickly, never a crash.
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8, strFromU8 } from 'fflate';
import { checkArchive, readManifest, unzipParts, crc32 } from '../../src/project/manifest';
import { rng, mutate, setField, zip64Claiming, timed, type Rng } from './fuzz-kit';

const RUNS = 300, SLOW = 3000;
const WANT = /^(manifest\.json|story\.json|docs\/\d+\.pdf|books\/[\w-]+\.json)$/;

function project(r: Rng): Uint8Array {
  const docs = Array.from({ length: r.int(4) }, (_, i) => ({ file: `docs/${i}.pdf`, name: `D${i}.pdf` }));
  const files: Record<string, Uint8Array> = { 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'P', docs, books: [], story: '' })) };
  for (const d of docs) files[d.file] = r.chance(0.5) ? r.bytes(r.int(3000)) : strToU8('%PDF-1.4\n' + '0'.repeat(r.int(5000)));
  if (r.chance(0.5)) files['books/b1.json'] = strToU8('{"cells":[]}');
  return zipSync(files);
}

describe('fuzz: checkArchive and unzipParts', () => {
  it('damaged and lying project files: a reason or null from checkArchive; parts that match their check value, or an Error, from unzipParts', () => {
    const r = rng(0xb21c);
    for (let i = 0; i < RUNS; i++) {
      let z = project(r);
      const how = r.int(3);
      if (how === 0) z = mutate(r, z);
      else if (how === 1) z = setField(z, 0x02014b50, r.pick([20, 24, 42]), 4, r.pick([0, 1, 0xffffffff, 0x10000000, 300 * 1024 * 1024, r.int(2 ** 32)]));
      else z = mutate(r, mutate(r, z));
      const c = timed(() => checkArchive(z));
      expect(c.ms).toBeLessThan(SLOW);
      expect(c.error, 'checkArchive threw').toBeUndefined();
      expect(c.value === null || typeof c.value === 'string').toBe(true);
      if (c.value !== null) continue; /* opening stops here, as project.ts does */
      const u = timed(() => unzipParts(z, WANT));
      expect(u.ms).toBeLessThan(SLOW);
      if (u.error !== undefined) { expect(u.error).toBeInstanceOf(Error); continue; }
      for (const [name, data] of Object.entries(u.value!.parts)) {
        expect(WANT.test(name)).toBe(true);
        expect(u.value!.damaged.has(name)).toBe(false);
        expect(data.length).toBeLessThanOrEqual(256 * 1024 * 1024);
        expect(typeof crc32(data)).toBe('number');
      }
    }
  });
  it('random bytes: a reason from checkArchive, an Error from unzipParts', () => {
    const r = rng(0xb21d);
    for (let i = 0; i < RUNS; i++) {
      const b = r.bytes(r.int(400));
      expect(typeof checkArchive(b) === 'string' || checkArchive(b) === null).toBe(true);
      const u = timed(() => unzipParts(b, WANT));
      if (u.error !== undefined) expect(u.error).toBeInstanceOf(Error);
    }
  });
  it('a zip64 end record claiming billions of entries is answered quickly', () => {
    for (const n of [0xffffffff, 50_000_000]) {
      const c = timed(() => checkArchive(zip64Claiming(n)));
      expect(c.ms, `checkArchive, ${n} entries`).toBeLessThan(SLOW);
      const u = timed(() => unzipParts(zip64Claiming(n), WANT));
      expect(u.ms, `unzipParts, ${n} entries`).toBeLessThan(SLOW);
      if (u.error !== undefined) expect(u.error).toBeInstanceOf(Error);
    }
  });
});

describe('fuzz: readManifest', () => {
  const r = rng(0x3a1f);
  const any = (d = 0): unknown => {
    switch (r.int(d > 3 ? 6 : 9)) {
      case 0: return null; case 1: return undefined; case 2: return r.pick([0, 1, 2, -1, 1.5, NaN, 1e308, '1', 'x']);
      case 3: return r.pick(['', 'project', 'PDFBrick', 'docs/1.pdf', 'docs/../x.pdf', 'books/a.json', 'books/../../x.json', 'story.json', 'x'.repeat(5000), '\u{1F600}'.repeat(300)]);
      case 4: return r.chance(0.5); case 5: return r.pick(['__proto__', 'constructor']);
      case 6: return Array.from({ length: r.int(5) }, () => any(d + 1));
      default: { const o: Record<string, unknown> = {}; for (const k of r.chance(0.5) ? ['file', 'name', 'id'] : ['kind', 'app', 'v', 'docs', 'books', 'story', 'name', '__proto__']) if (r.chance(0.7)) o[k] = any(d + 1); return o; }
    }
  };
  it('random values: a reason or a manifest whose every field is valid', () => {
    for (let i = 0; i < RUNS * 3; i++) {
      const base: Record<string, unknown> = { kind: 'project', app: 'PDFBrick', v: 1, docs: [], books: [], story: '', name: 'p' };
      for (const k of Object.keys(base)) if (r.chance(0.3)) base[k] = any();
      if (r.chance(0.5)) base.docs = Array.from({ length: r.int(6) }, (_, k) => (r.chance(0.8) ? { file: `docs/${r.chance(0.8) ? k : 0}.pdf`, name: any() } : any()));
      if (r.chance(0.5)) base.books = Array.from({ length: r.int(4) }, (_, k) => (r.chance(0.8) ? { id: r.pick([`b${k}`, '../x', '', '__proto__']), file: `books/b${r.chance(0.8) ? k : 0}.json`, name: any() } : any()));
      const raw = r.chance(0.1) ? any() : r.chance(0.2) ? (() => { try { return JSON.parse(strFromU8(mutate(r, strToU8(JSON.stringify(base))))); } catch { return null; } })() : base;
      const res = timed(() => readManifest(raw));
      expect(res.error, `readManifest threw on ${JSON.stringify(raw)?.slice(0, 200)}`).toBeUndefined();
      const m = res.value!;
      if (typeof m === 'string') continue;
      expect(m.kind).toBe('project');
      expect(m.v).toBe(1);
      expect(m.docs.length).toBeLessThanOrEqual(100);
      expect(m.books.length).toBeLessThanOrEqual(50);
      expect(m.name.length).toBeLessThanOrEqual(255);
      expect(new Set(m.docs.map(d => d.file)).size).toBe(m.docs.length);
      for (const d of m.docs) { expect(d.file).toMatch(/^docs\/\d+\.pdf$/); expect(typeof d.name).toBe('string'); expect(d.name.length).toBeLessThanOrEqual(255); }
      for (const b of m.books) { expect(b.file).toMatch(/^books\/[\w-]+\.json$/); expect(b.id).toMatch(/^[\w-]+$/); expect(b.name.length).toBeLessThanOrEqual(255); }
      expect(['', 'story.json']).toContain(m.story);
    }
  });
});
