// Backlog round 3, decided (secsan group): pages copied into a new file lose their page-open action and links that
// run JavaScript; everything else on them stays (T27-4, T28-1).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFString } from 'pdf-lib';
import { merge, extract, splitEvery } from '../src/core/ops';
import { collate, divide } from '../src/core/pages-more';
import { projectPdf } from '../src/project/manifest';

/** One page with a page-open script, a page-close action, a script link, a web link that runs a script after it, a
 *  plain web link and an attached-file comment. */
async function hostile(): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([300, 300]);
  p.node.set(PDFName.of('AA'), ctx.obj({ O: { S: 'JavaScript', JS: PDFString.of('app.alert(1)') }, C: { S: 'GoTo', D: [p.ref, 'Fit'] } }));
  const link = (a: Record<string, unknown>, y: number) => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, y, 100, y + 20], A: ctx.obj(a as never) }));
  const file = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [200, 200, 220, 220], FS: { Type: 'Filespec', F: PDFString.of('a.txt') } }));
  p.node.set(PDFName.of('Annots'), ctx.obj([
    link({ S: 'JavaScript', JS: PDFString.of('app.alert(2)') }, 10),
    link({ S: 'URI', URI: PDFString.of('https://example.org/a'), Next: { S: 'JavaScript', JS: PDFString.of('app.alert(3)') } }, 40),
    link({ S: 'URI', URI: PDFString.of('https://example.org/b') }, 70),
    file,
  ]));
  return doc.save();
}

/** What each page of a saved file still carries. */
async function what(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(p => {
    const aa = p.node.lookup(PDFName.of('AA')), annots = p.node.lookup(PDFName.of('Annots'));
    const list = annots instanceof PDFArray ? annots.asArray().map((_, k) => annots.lookup(k) as PDFDict) : [];
    return {
      open: aa instanceof PDFDict && aa.has(PDFName.of('O')),
      close: aa instanceof PDFDict && aa.has(PDFName.of('C')),
      linkActions: list.filter(a => a.get(PDFName.of('Subtype'))?.toString() === '/Link').map(a => a.lookup(PDFName.of('A')) instanceof PDFDict),
      files: list.filter(a => a.get(PDFName.of('Subtype'))?.toString() === '/FileAttachment').length,
    };
  });
}

const cleaned = { open: false, close: true, linkActions: [false, false, true], files: 1 };

describe('Pages copied into a new file lose page-open and JavaScript link actions (T27-4)', () => {
  it('Merge: the added file\'s page', async () => {
    const base = await PDFDocument.create(); base.addPage([300, 300]);
    const out = await merge([{ name: 'x.pdf', bytes: await hostile() }]).run(await base.save(), new AbortController().signal);
    expect((await what(out))[1]).toEqual(cleaned);
  });
  it('Extract and Split', async () => {
    const src = await hostile();
    expect((await what(await extract(src, [0])))[0]).toEqual(cleaned);
    expect((await what((await splitEvery(src, 1))[0]))[0]).toEqual(cleaned);
  });
  it('Mix fronts and backs, and Divide pages', async () => {
    const src = await hostile();
    expect(await what(await collate(src, src, false))).toEqual([cleaned, cleaned]);
    const pieces = await what(await divide(src, 1, 2));
    expect(pieces.every(p => !p.open && p.close)).toBe(true);
  });
});

describe('A project saved inside a PDF loses them too (T28-1)', () => {
  it('the copied pages keep everything but the page-open script and the script links', async () => {
    const out = await projectPdf('P', new Uint8Array([80, 75, 5, 6, ...new Array(18).fill(0)]), [await hostile()], '0 workbooks');
    expect((await what(out))[0]).toEqual(cleaned);
  });
});
