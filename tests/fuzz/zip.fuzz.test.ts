// @vitest-environment happy-dom
// Fuzz: safeUnzip and parseSafeXml (src/formats/zip.ts) on hostile input. Every opened file may be made to hurt:
// random bytes, real zips cut short or with bytes changed, sizes in the directory that lie. Each must return or throw
// an Error (never anything else), quickly, and never hand back more than its limits allow.
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { safeUnzip, parseSafeXml, TooBig } from '../../src/formats/zip';
import { rng, mutate, setField, zip64Claiming, timed, type Rng } from './fuzz-kit';

const RUNS = 300, SLOW = 3000;
const LIMITS = { maxEntry: 64 * 1024, maxTotal: 256 * 1024, maxFiles: 40 };

/** A real zip of a few parts: text that packs well, random bytes that do not, some stored, some empty. */
function realZip(r: Rng): Uint8Array {
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 | 6 }]> = {};
  for (let k = 1 + r.int(6); k--;) {
    const name = `${r.pick(['word/', 'xl/', 'ppt/slides/', '', '../', 'a/b/'])}${r.chars(1 + r.int(8), 'abcxyz09._')}${k}`;
    const kind = r.int(4), n = r.int(4096);
    const data = kind === 0 ? r.bytes(n) : kind === 1 ? strToU8('<x>'.repeat(n)) : kind === 2 ? new Uint8Array(0) : new Uint8Array(n * 8);
    files[name] = r.chance(0.3) ? [data, { level: 0 }] : data;
  }
  return zipSync(files as Parameters<typeof zipSync>[0]);
}

/** A real zip with the size fields of its directory or local headers set to lies. */
function lyingZip(r: Rng): Uint8Array {
  const z = realZip(r), v = r.pick([0, 1, 7, 1024, 65536, 0x7fffffff, 0xffffffff, r.int(2 ** 32)]);
  switch (r.int(5)) {
    case 0: return setField(z, 0x02014b50, 24, 4, v); /* central: unpacked size */
    case 1: return setField(z, 0x02014b50, 20, 4, v); /* central: packed size */
    case 2: return setField(z, 0x02014b50, 10, 2, r.pick([0, 8, 9, 12, 99])); /* central: compression */
    case 3: return setField(z, 0x06054b50, 10, 2, r.pick([0, 1, 0xffff])); /* end: number of entries */
    default: return setField(z, 0x02014b50, 42, 4, v); /* central: where the local header is */
  }
}

function checkUnzip(input: Uint8Array) {
  const res = timed(() => safeUnzip(input, LIMITS));
  expect(res.ms, 'took too long').toBeLessThan(SLOW);
  if ('error' in res && res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); return; }
  const files = res.value!, names = Object.keys(files);
  expect(names.length).toBeLessThanOrEqual(LIMITS.maxFiles);
  let total = 0;
  for (const n of names) {
    expect(files[n]).toBeInstanceOf(Uint8Array);
    expect(files[n].length).toBeLessThanOrEqual(LIMITS.maxEntry);
    total += files[n].length;
  }
  expect(total).toBeLessThanOrEqual(LIMITS.maxTotal);
}

describe('fuzz: safeUnzip', () => {
  it('random bytes, with and without a zip end record', () => {
    const r = rng(0x5eed01);
    for (let i = 0; i < RUNS; i++) {
      const b = r.bytes(r.int(600));
      if (r.chance(0.5) && b.length >= 22) new DataView(b.buffer).setUint32(b.length - 22, 0x06054b50, true);
      checkUnzip(b);
    }
  });
  it('real zips cut short, with bytes changed, or damaged twice', () => {
    const r = rng(0x5eed02);
    for (let i = 0; i < RUNS; i++) {
      let z = realZip(r);
      for (let k = 1 + r.int(2); k--;) z = mutate(r, z);
      checkUnzip(z);
    }
  });
  it('real zips whose directory lies about sizes, counts, compression and places', () => {
    const r = rng(0x5eed03);
    for (let i = 0; i < RUNS; i++) checkUnzip(lyingZip(r));
  });
  it('a part that really unpacks past the limit is refused as too big', () => {
    const r = rng(0x5eed04);
    for (let i = 0; i < 20; i++) {
      const z = zipSync({ [`p${i}`]: new Uint8Array(LIMITS.maxEntry + 1 + r.int(100000)) });
      expect(() => safeUnzip(z, LIMITS)).toThrow(TooBig);
    }
  });
  it('the real files come back whole when nothing is damaged', () => {
    const r = rng(0x5eed05);
    for (let i = 0; i < 50; i++) {
      const files: Record<string, Uint8Array> = {};
      for (let k = 1 + r.int(5); k--;) files[`f${k}.xml`] = strToU8(r.chars(r.int(2000), 'ab<>/ '));
      const got = safeUnzip(zipSync(files));
      expect(Object.keys(got).sort()).toEqual(Object.keys(files).sort());
      for (const k of Object.keys(files)) expect(got[k]).toEqual(files[k]);
    }
  });
  it('a zip64 end record claiming billions of entries ends quickly (with and without a want filter)', () => {
    for (const n of [0xffffffff, 2 ** 31, 50_000_000]) {
      for (const o of [{}, { want: () => false }, { want: (s: string) => s.endsWith('.xml') }]) {
        const res = timed(() => safeUnzip(zip64Claiming(n), o));
        expect(res.ms, `${n} entries, ${Object.keys(o).join()}`).toBeLessThan(SLOW);
        if (res.error !== undefined) expect(res.error).toBeInstanceOf(Error);
      }
    }
  });
});

const XML_BITS = ['<a>', '</a>', '<b x="1"/>', '<?xml version="1.0"?>', "<?xml version='1.0' encoding='UTF-8'?>", '<!DOCTYPE a>',
  '<!DOCTYPE a [', ']>', '<!ELEMENT a ANY>', '<![CDATA[', ']]>', '<!--', '-->', '&amp;', '&lt;', '&#x41;', '&#0;', '&bogus;',
  '﻿', ' ', '\n', 'text', '<', '>', '"', "'", '=', '<a:b xmlns:a="u">', '</a:b>', '\u0000', '\ud800'];
const ENTITY_SPELLINGS = ['<!ENTITY a "x">', '<!entity a "x">', '<!EnTiTy % p SYSTEM "file:///etc/passwd">', '<!ENTITY\ta\t"x">',
  '<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">'];

describe('fuzz: parseSafeXml', () => {
  it('random XML-ish text: a Document or an Error, never anything else, never slow', () => {
    const r = rng(0x5eed10);
    for (let i = 0; i < RUNS; i++) {
      let s = ''; for (let k = r.int(40); k--;) s += r.pick(XML_BITS);
      const res = timed(() => parseSafeXml(s));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) expect(res.error).toBeInstanceOf(Error);
      else expect(res.value!.getElementsByTagName('parsererror').length).toBe(0);
    }
  });
  it('refuses every document that declares an entity, wherever and however it is spelled', () => {
    const r = rng(0x5eed11);
    for (let i = 0; i < RUNS; i++) {
      let s = ''; for (let k = r.int(10); k--;) s += r.pick(XML_BITS);
      const at = r.int(s.length + 1), doc = `${s.slice(0, at)}<!DOCTYPE a [${r.pick(ENTITY_SPELLINGS)}]>${s.slice(at)}<a>&a;</a>`;
      expect(() => parseSafeXml(doc)).toThrow(/entities/);
    }
  });
});
