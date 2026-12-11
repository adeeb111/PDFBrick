// Round 3 follow-up (office group): binary Office files that would fetch something when converted.
// T27-2: a binary PowerPoint file (.ppt, .pps) with a picture, sound, video or object linked from another computer or a
// website is not converted (LibreOffice draws a linked picture, fetching it; PowerPoint is not needed for that).
// T27-3 (holes found on review): stream names in another case, a template path behind quotes or control characters,
// and an NT path to a network share.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'fflate';
import { cleanForOffice } from '../src/tools/convert/office-clean';
import { docTemplate, elsewhere } from '../src/tools/convert/office-doc';

const FREE = 0xffffffff, END = 0xfffffffe;

/** A compound file (version 3, 512-byte sectors) with these streams in its root, each at least 4096 bytes so none
 *  is in the mini stream. */
function cfb(streams: { name: string; data: Uint8Array }[]): Uint8Array {
  const pad = (d: Uint8Array) => { const n = Math.max(4096, Math.ceil(d.length / 512) * 512), o = new Uint8Array(n); o.set(d); return o; };
  const parts = streams.map(s => ({ ...s, data: pad(s.data) }));
  const total = 2 + parts.reduce((n, p) => n + p.data.length / 512, 0);
  const out = new Uint8Array(512 * (total + 1)), v = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  v.setUint16(0x18, 0x3e, true); v.setUint16(0x1a, 3, true); v.setUint16(0x1c, 0xfffe, true);
  v.setUint16(0x1e, 9, true); v.setUint16(0x20, 6, true);
  v.setUint32(0x2c, 1, true); v.setUint32(0x30, 1, true); v.setUint32(0x38, 4096, true);
  v.setUint32(0x3c, END, true); v.setUint32(0x44, END, true);
  for (let k = 0; k < 109; k++) v.setUint32(0x4c + 4 * k, k ? FREE : 0, true);
  const fat = (s: number, n: number) => v.setUint32(512 + 4 * s, n, true);
  for (let s = 0; s < 128; s++) fat(s, FREE);
  fat(0, 0xfffffffd); fat(1, END);
  const entry = (i: number, name: string, type: number, right: number, child: number, start: number, size: number) => {
    const o = 1024 + 128 * i;
    for (let k = 0; k < name.length; k++) v.setUint16(o + 2 * k, name.charCodeAt(k), true);
    v.setUint16(o + 64, 2 * name.length + 2, true); out[o + 66] = type; out[o + 67] = 1;
    v.setUint32(o + 68, FREE, true); v.setUint32(o + 72, right, true); v.setUint32(o + 76, child, true);
    v.setUint32(o + 116, start, true); v.setUint32(o + 120, size, true);
  };
  for (let i = 0; i < 4; i++) entry(i, '', 0, FREE, FREE, 0, 0);
  entry(0, 'Root Entry', 5, FREE, parts.length ? 1 : FREE, END, 0);
  let s = 2;
  parts.forEach((p, i) => {
    const n = p.data.length / 512;
    entry(i + 1, p.name, 2, i + 1 < parts.length ? i + 2 : FREE, FREE, s, p.data.length);
    for (let k = 0; k < n; k++) fat(s + k, k + 1 < n ? s + k + 1 : END);
    out.set(p.data, 512 * (s + 1)); s += n;
  });
  return out;
}

/** A Word 97 file whose attached template is `template` (none when undefined). */
function doc(template?: string, opts: { table?: string; flags?: number; word?: string; extra?: { name: string; data: Uint8Array }[] } = {}): Uint8Array {
  const table = opts.table ?? '1Table';
  const wd = new Uint8Array(4096), w = new DataView(wd.buffer);
  w.setUint16(0, 0xa5ec, true); w.setUint16(2, 0xc1, true);
  w.setUint16(0x0a, (/^1table$/i.test(table) ? 0x0200 : 0) | (opts.flags ?? 0), true);
  w.setUint16(0x20, 14, true); w.setUint16(0x3e, 22, true); w.setUint16(0x98, 0x5d, true);
  const tb: number[] = new Array(64).fill(0);
  if (template !== undefined) {
    const sttb = [0xff, 0xff, 18, 0, 0, 0];
    for (let k = 0; k < 18; k++) {
      const text = k === 1 ? template : '';
      sttb.push(text.length & 0xff, text.length >> 8);
      for (const c of text) sttb.push(c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8);
    }
    w.setUint32(0x19a, tb.length, true); w.setUint32(0x19e, sttb.length, true);
    tb.push(...sttb);
  }
  return cfb([{ name: opts.word ?? 'WordDocument', data: wd }, { name: table, data: new Uint8Array(tb) }, ...(opts.extra ?? [])]);
}


/* ---------- PowerPoint records ---------- */

const u16 = (n: number) => [n & 0xff, n >> 8];
const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const utf16 = (s: string, zero = true) => [...s].flatMap(c => u16(c.charCodeAt(0))).concat(zero ? [0, 0] : []);
/** A record: version and instance, type, then its data. */
const rec = (ver: number, inst: number, type: number, body: number[]) => [...u16(ver | (inst << 4)), ...u16(type), ...u32(body.length), ...body];
const box = (type: number, ...kids: number[][]) => rec(0xf, 0, type, kids.flat());
const cstring = (s: string, inst = 0) => rec(0, inst, 0x0fba, utf16(s, false));
/** A drawing property table: simple (id, value) pairs and complex (id, data) ones, the data after the table. */
function fopt(props: [number, number | number[]][], type = 0xf00b): number[] {
  const table: number[] = [], extra: number[] = [];
  for (const [id, v] of props) {
    if (typeof v === 'number') table.push(...u16(id), ...u32(v));
    else { table.push(...u16(id | 0x8000), ...u32(v.length)); extra.push(...v); }
  }
  return rec(3, props.length, type, [...table, ...extra]);
}
/** A picture shape whose picture names this file (pibName). */
const picture = (name: string) => box(0x040c, box(0xf002, box(0xf004, fopt([[0x4104, 1], [0x0105, utf16(name)], [0x0106, 0x0e]]))));

/** A .ppt: the document (with what is given inside it), a persist directory and an edit pointing to them. */
function ppt(inside: number[][], opts: { token?: number; persistAt?: number; stream?: string; lastEdit?: number } = {}): Uint8Array {
  const document = box(0x03e8, ...inside);
  const persist = rec(0, 0, 0x1772, [...u32(1 | (1 << 20)), ...u32(opts.persistAt ?? 0)]);
  const at = document.length, editAt = at + persist.length;
  const edit = rec(0, 0, 0x0ff5, [...u32(256), ...u16(0), 0, 3, ...u32(opts.lastEdit ?? 0), ...u32(at), ...u32(1), ...u32(1), ...u16(1), ...u16(0)]);
  const stream = new Uint8Array([...document, ...persist, ...edit]);
  const current = new Uint8Array(rec(0, 0, 0x0ff6, [...u32(0x14), ...u32(opts.token ?? 0xe391c05f), ...u32(editAt), ...u16(0), ...u16(1012), 3, 0, ...u16(0)]));
  return cfb([{ name: opts.stream ?? 'PowerPoint Document', data: stream }, { name: 'Current User', data: current }]);
}

const refused = (b: Uint8Array, name = 'deck.ppt') => expect(cleanForOffice(name, b)).rejects.toThrow(/linked from another computer or a website/);
const passes = async (b: Uint8Array, name = 'deck.ppt') => expect(await cleanForOffice(name, b)).toBe(b);
const cannot = (b: Uint8Array) => expect(cleanForOffice('deck.ppt', b)).rejects.toThrow(/cannot check/);

describe('A binary PowerPoint file with something linked from elsewhere is not converted (T27-2)', () => {
  it('a picture linked from a network share or a website is refused', async () => {
    for (const p of ['\\\\attacker\\share\\a.png', '//attacker/share/a.png', 'https://example.org/a.png', 'http://192.0.2.1/a.png', 'file://attacker/share/a.png', 'file:///C:/a.png']) {
      await refused(ppt([picture(p)]));
    }
    /* the name does not matter: what the file is decides */
    await refused(ppt([picture('\\\\attacker\\s\\a.png')]), 'deck.pps');
    await refused(ppt([picture('\\\\attacker\\s\\a.png')]), 'deck.rtf');
  });

  it("a shape filled or outlined with a picture from elsewhere, or a picture store entry naming one, is refused", async () => {
    await refused(ppt([box(0x040c, box(0xf002, box(0xf004, fopt([[0x0180, 3], [0x0187, utf16('\\\\attacker\\s\\fill.png')]]))))]));
    await refused(ppt([box(0x040c, box(0xf002, box(0xf004, fopt([[0x01c6, utf16('https://example.org/line.png')]], 0xf121))))]));
    const name = utf16('\\\\attacker\\s\\b.png');
    const bse = rec(2, 5, 0xf007, [5, 5, ...new Array(16).fill(0), ...u16(0xff), ...u32(0), ...u32(1), ...u32(0), 0, name.length, 0, 0, ...name]);
    await refused(ppt([box(0x040b, box(0xf000, box(0xf001, bse)))]));
  });

  it('a linked video or sound from elsewhere, and any linked object, are refused', async () => {
    await refused(ppt([box(0x0409, box(0x1006, rec(0, 0, 0x0fd3, u32(1)), cstring('https://example.org/v.avi')))]));
    await refused(ppt([box(0x0409, box(0x100e, cstring('\\\\attacker\\s\\a.wav')))]));
    await refused(ppt([box(0x0409, box(0x0fce, rec(0, 0, 0x0fd1, u32(0)), cstring('Excel.Sheet.8', 2)))]));
  });

  it('hyperlinks, web addresses written on a slide, and pictures named from this PC convert as before', async () => {
    await passes(ppt([box(0x0409, box(0x0fd7, rec(0, 0, 0x0fd3, u32(1)), cstring('https://example.org/'), cstring('\\\\server\\share\\doc.pdf', 1)))]));
    await passes(ppt([rec(0, 0, 0x0fa0, utf16('see https://example.org', false)), picture('C:\\pics\\a.png'), picture('../a.png'), picture('')]));
    /* an array of points whose first values read as \\ (written with and without its header in its length) */
    const points = [...u16(3), ...u16(3), ...u16(4), 92, 0, 92, 0, 0, 0, 1, 0, 2, 0, 3, 0];
    await passes(ppt([box(0x040c, box(0xf002, box(0xf004, fopt([[0x0144, 0], [0x0145, points]]))))]));
    const shortLen = rec(3, 2, 0xf00b, [...u16(0x8145), ...u32(12), ...u16(0x0105 | 0x8000), ...u32(4), ...points, ...utf16('a')]);
    await passes(ppt([box(0x040c, box(0xf002, box(0xf004, shortLen)))]));
    /* (and the name after such an array is still read) */
    const thenName = rec(3, 2, 0xf00b, [...u16(0x8145), ...u32(12), ...u16(0x8105), ...u32(utf16('//x/a').length), ...points, ...utf16('//x/a')]);
    await refused(ppt([box(0x040c, box(0xf002, box(0xf004, thenName)))]));
  });

  it('a PowerPoint file that cannot be read in full is refused', async () => {
    /* a record longer than what holds it */
    const b = ppt([picture('a.png')]);
    const bad = b.slice(); new DataView(bad.buffer).setUint32(512 * 3 + 4, 0x7fffffff, true);
    await cannot(bad);
    /* a persist directory pointing inside another record's data, where something can hide */
    await cannot(ppt([picture('a.png')], { persistAt: 8 }));
    /* an edit chain pointing nowhere */
    await cannot(ppt([picture('a.png')], { lastEdit: 3 }));
    /* encrypted, also with PowerPoint's built-in password, which opens without asking */
    await cannot(ppt([picture('a.png')], { token: 0xf3d1c4df }));
    await passes(ppt([picture('a.png')]));
  });

  it('a stream name in another case is read all the same', async () => {
    await refused(ppt([picture('\\\\attacker\\s\\a.png')], { stream: 'POWERPOINT DOCUMENT' }));
  });

  it('a real .ppt made by LibreOffice (a picture, a hyperlink, a web address in its text) converts as before', async () => {
    const b = gunzipSync(new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'binary-office', 'libreoffice.ppt.gz'))));
    await passes(b);
    /* the same file with its picture's name pointing to a network share (same length) */
    const at = Buffer.from(b).indexOf(Buffer.from('../p.png', 'utf16le'));
    expect(at).toBeGreaterThan(0);
    const linked = b.slice(); linked.set(utf16('\\\\s\\p.pn', false), at);
    await refused(linked);
  });
});

describe('A binary Word file with a template elsewhere: holes found on review (T27-3)', () => {
  it('stream names in another case are read all the same', async () => {
    await expect(cleanForOffice('letter.doc', doc('\\\\attacker\\s\\t.dot', { word: 'WORDDOCUMENT', table: '1TABLE' }))).rejects.toThrow(/template/);
    await expect(cleanForOffice('letter.doc', doc('\\\\attacker\\s\\t.dot', { word: 'worddocument', table: '0table' }))).rejects.toThrow(/template/);
  });

  it('two streams told apart only by case cannot be checked', async () => {
    await expect(cleanForOffice('letter.doc', doc('Normal.dotm', { extra: [{ name: 'WORDDOCUMENT', data: new Uint8Array(4096) }] }))).rejects.toThrow(/cannot check/);
  });

  it('a template path behind quotes or control characters, or an NT path to a share, is elsewhere', async () => {
    for (const p of ['"\\\\srv\\s\\t.dot"', "'//srv/s/t.dot'", '\u0001\\\\srv\\s', '\\??\\UNC\\srv\\s\\t.dot', '\u201chttps://x/t.dot']) {
      expect(elsewhere(p)).toBe(true);
      expect(docTemplate(doc(p))).toBe(p);
      await expect(cleanForOffice('letter.doc', doc(p))).rejects.toThrow(/template/);
    }
    for (const p of ['C:\\t.dotm', '"C:\\t.dotm"', '\\Templates\\t.dotm']) expect(elsewhere(p)).toBe(false);
  });
});
