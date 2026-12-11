// Backlog round 3, decided (secsan group): a binary Word file whose attached template is on another computer or a
// website is not converted, as Word would fetch the template on opening it (T27-3).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
function doc(template?: string, opts: { table?: '0Table' | '1Table'; flags?: number } = {}): Uint8Array {
  const table = opts.table ?? '1Table';
  const wd = new Uint8Array(4096), w = new DataView(wd.buffer);
  w.setUint16(0, 0xa5ec, true); w.setUint16(2, 0xc1, true);
  w.setUint16(0x0a, (table === '1Table' ? 0x0200 : 0) | (opts.flags ?? 0), true);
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
  return cfb([{ name: 'WordDocument', data: wd }, { name: table, data: new Uint8Array(tb) }]);
}

describe('A binary Word file with a template elsewhere is not converted (T27-3)', () => {
  it('a template on a network share or a website is refused', async () => {
    for (const tpl of ['\\\\attacker\\share\\Normal.dotm', 'https://example.org/t.dotm', '//attacker/share/t.dot', 'file://attacker/share/t.dot']) {
      expect(docTemplate(doc(tpl))).toBe(tpl);
      await expect(cleanForOffice('letter.doc', doc(tpl))).rejects.toThrow(/template/);
    }
    /* the name does not matter: Office is told what it is by its content */
    await expect(cleanForOffice('letter.xls', doc('\\\\attacker\\share\\t.dot', { table: '0Table' }))).rejects.toThrow(/template/);
  });

  it('a template on this PC, or none, converts as before', async () => {
    for (const b of [doc('C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Templates\\Normal.dotm'), doc('Normal.dotm', { table: '0Table' }), doc(''), doc()]) {
      expect(await cleanForOffice('letter.doc', b)).toBe(b);
    }
  });

  it('an encrypted file is passed on: Word cannot read its template without the password', async () => {
    const b = doc('\\\\attacker\\share\\t.dot', { flags: 0x0100 });
    expect(await cleanForOffice('letter.doc', b)).toBe(b);
  });

  it('a Word file that cannot be read is refused', async () => {
    const b = doc('\\\\attacker\\share\\t.dot');
    await expect(cleanForOffice('letter.doc', b.subarray(0, 1536))).rejects.toThrow(/cannot check/);
    const old = doc('\\\\attacker\\share\\t.dot');
    /* (an older layout than Word 97's: not read) */
    new DataView(old.buffer).setUint16(512 * 3 + 0x20, 0, true);
    await expect(cleanForOffice('letter.doc', old)).rejects.toThrow(/cannot check/);
  });

  it('real files made by LibreOffice (a .doc, an .xls with its streams in the mini stream) convert as before', async () => {
    for (const f of ['libreoffice.doc', 'libreoffice.xls']) {
      const b = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'binary-office', f)));
      expect(await cleanForOffice(f, b)).toBe(b);
    }
    expect(docTemplate(new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'binary-office', 'libreoffice.doc'))))).toBe('');
  });

  it('what counts as elsewhere', () => {
    for (const p of ['\\\\srv\\s\\t.dot', '//srv/s/t.dot', ' \\\\srv\\s', 'https://x/t.dot', 'file:///C:/t.dot', 'ms-word:ofe|u|https://x']) expect(elsewhere(p)).toBe(true);
    for (const p of ['C:\\t.dotm', 'c:/t.dotm', 'Normal.dotm', '']) expect(elsewhere(p)).toBe(false);
  });
});
