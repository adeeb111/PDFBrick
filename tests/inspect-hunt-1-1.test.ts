// @vitest-environment happy-dom
/* Fixes from the 1.1 bug hunt in Inspect and form answers. */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { preflight, drawnOf } from '../src/inspect/preflight';
import { myers } from '../src/inspect/diff';
import { toXfdf, readAnswers } from '../src/forms/data';
import { xfaAnswers } from '../src/forms/xfa';

const enc = (s: string) => new TextEncoder().encode(s);

describe('preflight', () => {
  it('a form drawn on a page has the line width set before it', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([200, 200]), c = doc.context;
    const form = c.register(c.stream('0 0 m 50 50 l S', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 100] }));
    page.node.set(PDFName.of('Resources'), c.obj({ XObject: { F: form } }));
    page.node.set(PDFName.of('Contents'), c.register(c.stream('0.1 w /F Do')));
    const again = await PDFDocument.load(await doc.save());
    expect([...(await drawnOf(again)).thin]).toEqual([1]);
  });
  it('an XFA form is said for archiving, and its scripts are found', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const part = doc.context.register(doc.context.stream('<template><script contentType="application/x-javascript">app.alert(1)</script></template>'));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], XFA: part }));
    const r = await preflight(await doc.save(), 'archive');
    expect(r.checks.find(x => x.id === 'xfa')?.level).toBe('fail');
    expect(r.checks.find(x => x.id === 'scripts')?.level).toBe('fail');
  });
});

describe('form answers', () => {
  it('XFDF: a list with several chosen has one value each, and no control characters', () => {
    const x = toXfdf({ langs: 'French\nBangla', notes: 'a\nb\u0001' }, '', ['langs']);
    expect(x).toContain('<value>French</value><value>Bangla</value>');
    expect(x).toContain('<value>a\nb</value>');
    expect(readAnswers('a.xfdf', enc(x))).toEqual({ langs: 'French\nBangla', notes: 'a\nb' });
  });
  it('JSON: a list of answers is one a line', () => {
    expect(readAnswers('a.json', enc('{"langs":["French","Bangla"]}'))).toEqual({ langs: 'French\nBangla' });
  });
  it('XFA answers are found whatever the prefix', async () => {
    for (const p of ['', 'x:']) {
      const doc = await PDFDocument.create(); doc.addPage();
      const ns = `xmlns${p ? ':x' : ''}="http://www.xfa.org/schema/xfa-data/1.0/"`;
      const part = doc.context.register(doc.context.stream(`<${p}datasets ${ns}><${p}data><form1><Name>Ann</Name></form1></${p}data></${p}datasets>`));
      doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], XFA: part }));
      expect(xfaAnswers(await PDFDocument.load(await doc.save()))).toEqual({ 'form1.Name': 'Ann' });
    }
  });
});

describe('comparing', () => {
  it('gives an edit that turns one text into the other, short or very different', () => {
    const check = (a: string[], b: string[]) => {
      const parts = myers(a, b);
      expect(parts.filter(p => p.k !== 'add').map(p => p.s)).toEqual(a);
      expect(parts.filter(p => p.k !== 'del').map(p => p.s)).toEqual(b);
      return parts;
    };
    expect(check('a b c d e'.split(' '), 'a x c e f'.split(' ')).filter(p => p.k === 'same').length).toBe(3);
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let k = 0; k < 60; k++) check(Array.from({ length: 1 + Math.floor(rnd() * 30) }, () => 'abcd'[Math.floor(rnd() * 4)]), Array.from({ length: 1 + Math.floor(rnd() * 30) }, () => 'abcd'[Math.floor(rnd() * 4)]));
    check(Array.from({ length: 4000 }, (_, i) => `a${i}`), Array.from({ length: 4000 }, (_, i) => `b${i}`));
  });
});

describe('forms from elsewhere', () => {
  const xfaDoc = async (parts: string[]) => {
    const doc = await PDFDocument.create(); doc.addPage();
    const list = parts.flatMap((p, i) => [doc.context.obj(`p${i}`), doc.context.register(doc.context.flateStream(p))]);
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], XFA: list } as never));
    return doc.save();
  };
  it('check --no-javascript finds the scripts of an XFA form', async () => {
    const { checkPdf, readConditions } = await import('../src/terminal/check');
    const bytes = await xfaDoc(['<template><script>x</script></template>']);
    expect((await checkPdf(bytes, readConditions(['--no-javascript']).want, null as never))[0].ok).toBe(false);
  });
  it('the parts of an XFA form are kept to 64 MB together', async () => {
    const { xfaParts } = await import('../src/forms/xfa');
    const doc = await PDFDocument.load(await xfaDoc(Array(4).fill(' '.repeat(30 << 20))));
    expect([...xfaParts(doc).values()].reduce((n, x) => n + x.length, 0)).toBeLessThanOrEqual(64 << 20);
  }, 30000);
  it('a JSON answer that is not text or a list is refused; a box answered "no" is off in FDF', async () => {
    expect(() => readAnswers('a.json', enc('{"Name":{"first":"A"}}'))).toThrow(/field names and answers/);
    const { toFdf } = await import('../src/forms/xfa');
    expect(toFdf({ ok: 'false' }, '', { ok: { kind: 'check', on: 'Yes' } })).toContain('/V /Off');
  });
});
