// Draw: art removed from a page whose contents list is stored by reference; Lock holds for text, notes and the
// stacking order (backlog round 3).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRef } from 'pdf-lib';
import { withoutArt } from '../src/draw/pdf';
import { align, restack, setFlag } from '../src/draw/arrange';
import { scaleItems } from '../src/draw/features';
import { emptyPage, type DPage } from '../src/draw/model';

describe('art on a page with an indirect contents array (T127-3)', () => {
  it('the art stream leaves the array before it is deleted', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage();
    const own = doc.context.register(doc.context.stream('0 0 m'));
    const art = doc.context.register(doc.context.stream('1 1 m'));
    const arr = doc.context.obj([own, art]), arrRef = doc.context.register(arr);
    page.node.set(PDFName.of('Contents'), arrRef);
    doc.catalog.set(PDFName.of('PDFBrickArt'), doc.context.obj([page.ref, art]));
    const out = await PDFDocument.load(await withoutArt(await doc.save()));
    const c = out.getPage(0).node.lookup(PDFName.of('Contents')) as PDFArray;
    const refs = c.asArray().filter((x): x is PDFRef => x instanceof PDFRef);
    expect(refs.every(r => out.context.lookup(r) !== undefined)).toBe(true);
    expect(refs.length).toBe(1);
  });
});

describe('Lock on text and notes (T47-2, T48-3)', () => {
  const page = (): DPage => { const p = emptyPage(); p.texts.push({ id: 't', text: 'T', x: 0, y: 0, size: 12 }, { id: 'u', text: 'U', x: 100, y: 50 }); p.notes.push({ id: 'n', text: 'N', x: 10, y: 10 }); return p; };
  it('a locked text or note is not moved by align or scaled', () => {
    const p = page(); setFlag(p, new Set(['t', 'n']), 'lock', true);
    align(p, ['t', 'u', 'n'], 'right');
    scaleItems(p, new Set(['t', 'n']), { x: 50, y: 50 }, 2);
    expect([p.texts[0].x, p.texts[0].size, p.notes[0].x]).toEqual([0, 12, 10]);
  });
  it('a locked item keeps its place in the stack', () => {
    const p = page(); setFlag(p, new Set(['t']), 'lock', true);
    restack(p, new Set(['t', 'u']), 'back');
    expect(p.texts.map(x => x.id)).toEqual(['u', 't']);
    const q = page(); setFlag(q, new Set(['u']), 'lock', true);
    restack(q, new Set(['u']), 'back');
    expect(q.texts.map(x => x.id)).toEqual(['t', 'u']);
  });
});
