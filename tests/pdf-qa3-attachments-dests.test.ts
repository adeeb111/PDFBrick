// Split and extract make a smaller file out of part of one: the files attached to the whole document stay behind (one
// page shared must not send them), while a file attached by a comment on a kept page goes with it. Named destinations
// go with the pages they open, in every file of a merge (a clash gets a new name), and not past a split.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFString, PDFHexString, StandardFonts } from 'pdf-lib';
import { merge, extract, splitEvery, deletePages, rotate, reorder } from '../src/core/ops';
import { booklet, scaleTo, combineToOne, poster } from '../src/core/pages-more';

const text = (o: unknown) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

/** A file of `n` pages named `tag`: `tagFirst` in the catalog's /Dests (page 1) and `taglast` in the /Names /Dests
 *  tree (the last page), a link on page 1 to `taglast` by name, and optionally a file attached to the document and a
 *  file attached by a comment on page 1. */
async function sample(tag: string, n: number, opts: { attach?: boolean; clash?: string } = {}) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage([200, 300]).drawText(`${tag} ${i + 1}`, { x: 20, y: 100, size: 12, font });
  const ctx = doc.context, refs = doc.getPages().map(p => p.ref);
  doc.catalog.set(PDFName.of('Dests'), ctx.obj({ [`${tag}First`]: [refs[0], PDFName.of('Fit')] }));
  const tree: unknown[] = [PDFString.of(`${tag}last`), ctx.obj([refs[n - 1], PDFName.of('Fit')])];
  if (opts.clash) tree.unshift(PDFString.of(opts.clash), ctx.obj([refs[0], PDFName.of('Fit')]));
  doc.catalog.set(PDFName.of('Names'), ctx.obj({ Dests: ctx.register(ctx.obj({ Names: tree as never })) }));
  const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 60, 30], Border: [0, 0, 0], Dest: PDFString.of(`${tag}last`) }));
  const annots: PDFRef[] = [link];
  if (opts.attach) {
    await doc.attach(new TextEncoder().encode(`${tag} whole`), `${tag}.txt`, { mimeType: 'text/plain' });
    const ef = ctx.register(ctx.stream(`${tag} on page`, { Type: 'EmbeddedFile' }));
    const fs = ctx.obj({ Type: 'Filespec', F: PDFString.of('page.txt'), UF: PDFHexString.fromText('page.txt'), EF: { F: ef } });
    annots.push(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [100, 100, 120, 120], FS: fs, Contents: PDFString.of('note') })));
  }
  doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj(annots));
  return doc.save();
}

async function attached(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), names = doc.catalog.lookup(PDFName.of('Names'));
  const tree = names instanceof PDFDict ? names.lookup(PDFName.of('EmbeddedFiles')) : undefined;
  const list = tree instanceof PDFDict ? tree.lookup(PDFName.of('Names')) : undefined;
  const files = list instanceof PDFArray ? list.asArray().filter((_, k) => k % 2 === 0).map(text) : [];
  const onPages = doc.getPages().flatMap(p => { const a = p.node.lookup(PDFName.of('Annots')); return a instanceof PDFArray ? a.asArray().map(r => doc.context.lookup(r)) : []; })
    .filter(a => a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/FileAttachment').length;
  return { files, onPages };
}

/** The named destinations of a file (catalog /Dests and the /Names /Dests tree) with the page index each opens. */
async function dests(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), pageOf = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i]));
  const out: Record<string, number | undefined> = {};
  const at = (v: unknown) => { let d = v instanceof PDFRef ? doc.context.lookup(v) : v; if (d instanceof PDFDict) d = d.lookup(PDFName.of('D')); const f = d instanceof PDFArray ? d.get(0) : undefined; return f instanceof PDFRef ? pageOf.get(f.toString()) : undefined; };
  const old = doc.catalog.lookup(PDFName.of('Dests'));
  if (old instanceof PDFDict) for (const [k, v] of old.entries()) out[k.decodeText()] = at(v);
  const names = doc.catalog.lookup(PDFName.of('Names')), tree = names instanceof PDFDict ? names.lookup(PDFName.of('Dests')) : undefined;
  const list = tree instanceof PDFDict ? tree.lookup(PDFName.of('Names')) : undefined;
  if (list instanceof PDFArray) for (let k = 0; k + 1 < list.size(); k += 2) out[text(list.lookup(k))] = at(list.get(k + 1));
  return out;
}

describe('attachments: a part of a file does not carry the files attached to the whole', () => {
  it('split and extract leave the document attachment out and keep the one on a kept page', async () => {
    const a = await sample('Alpha', 3, { attach: true });
    expect(await attached(a)).toEqual({ files: ['Alpha.txt'], onPages: 1 });
    const parts = await splitEvery(a, 1);
    expect(parts).toHaveLength(3);
    expect(await attached(parts[0])).toEqual({ files: [], onPages: 1 });
    for (const p of parts.slice(1)) expect(await attached(p)).toEqual({ files: [], onPages: 0 });
    expect(await attached(await extract(a, [0, 2]))).toEqual({ files: [], onPages: 1 });
    expect(await attached(await extract(a, [1]))).toEqual({ files: [], onPages: 0 });
    /* nothing of the attached file's bytes is left in the part */
    const text1 = new TextDecoder('latin1').decode(parts[1]);
    expect(text1).not.toContain('Alpha whole');
  });

  it('merge, delete, rotate and reorder keep it', async () => {
    const a = await sample('Alpha', 3, { attach: true }), b = await sample('Beta', 2, { attach: true });
    expect(await attached(await merge([{ name: 'b.pdf', bytes: b }]).run(a))).toEqual({ files: ['Alpha.txt', 'Beta.txt'], onPages: 2 });
    expect((await attached(await deletePages([2]).run(a))).files).toEqual(['Alpha.txt']);
    expect((await attached(await rotate([0], 90).run(a))).files).toEqual(['Alpha.txt']);
    expect((await attached(await reorder([2, 1, 0]).run(a))).files).toEqual(['Alpha.txt']);
  });
});

describe('named destinations go with their pages', () => {
  it('merge keeps every input’s, renaming a clash, and its links still open their page', async () => {
    const a = await sample('Alpha', 3), b = await sample('Beta', 2, { clash: 'Alphalast' });
    const m = await merge([{ name: 'b.pdf', bytes: b }]).run(a);
    expect(await dests(m)).toEqual({ AlphaFirst: 0, Alphalast: 2, BetaFirst: 3, Betalast: 4, 'Alphalast-2': 3 });
    /* Beta's link (to "Betalast" by name) opens Beta's last page in the merged file */
    const doc = await PDFDocument.load(m), pageOf = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i]));
    const link = (doc.getPage(3).node.lookup(PDFName.of('Annots')) as PDFArray).lookup(0) as PDFDict;
    const d = link.lookup(PDFName.of('Dest'));
    const target = d instanceof PDFArray ? pageOf.get(d.get(0).toString()) : (await dests(m))[text(d)];
    expect(target).toBe(4);
  });

  it('extract and split keep those on included pages and drop the rest', async () => {
    const a = await sample('Alpha', 3);
    expect(await dests(await extract(a, [0, 2]))).toEqual({ AlphaFirst: 0, Alphalast: 1 });
    expect(await dests(await extract(a, [2]))).toEqual({ Alphalast: 0 });
    const parts = await splitEvery(a, 1);
    expect(await dests(parts[0])).toEqual({ AlphaFirst: 0 });
    expect(await dests(parts[1])).toEqual({});
    /* the link on page 1 to a page left out is gone rather than opening nothing */
    const one = await PDFDocument.load(parts[0]);
    expect(one.getPage(0).node.lookup(PDFName.of('Annots'))).toBeUndefined();
  });
});

describe('attachments: re-laid pages keep them, a poster of one page does not', () => {
  it('booklet, scale-to and combine-to-one keep the document attachment; poster leaves it behind', async () => {
    const a = await sample('Alpha', 3, { attach: true });
    /* the whole document, laid out anew: its attached file comes along */
    expect((await attached(await booklet(a, 'a4'))).files).toEqual(['Alpha.txt']);
    expect((await attached(await scaleTo(a, 'a4'))).files).toEqual(['Alpha.txt']);
    expect((await attached(await combineToOne(a))).files).toEqual(['Alpha.txt']);
    /* one page printed large is a part of the document, so the file attached to the whole stays behind */
    expect((await attached(await poster(a, 0, 'a4', 2))).files).toEqual([]);
  });
});
