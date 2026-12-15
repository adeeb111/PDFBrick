// @vitest-environment happy-dom
/* A Word file longer than a page opened as one blank page in Read, and Edit then Read said "page 2 changed though
   nothing was done to it": the checked save took the pages laid out from the flowing text for pages left as they were. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PDFDocument, PDFArray, PDFRawStream, PDFName, decodePDFRawStream } from 'pdf-lib';
import type { DPage } from '../src/draw/model';

/* a stand-in for the browser's layout: each paragraph a line 14 points high, drawn as a thin box (no fonts needed) */
vi.mock('../src/text/layout', async orig => ({
  ...(await orig<typeof import('../src/text/layout')>()),
  layoutPages: async (pages: Map<number, DPage>) => {
    const frames = new Map<string, unknown[]>();
    for (const p of pages.values()) for (const f of p.frames) {
      const prims: unknown[] = [], d = new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html');
      let y = f.y;
      for (const b of d.body.children) {
        if ((b as HTMLElement).dataset.break) prims.push({ t: 'rect', id: '__break', x: f.x, y, w: 0, h: 0, r: 0, stroke: null, fill: null, sw: 0 });
        prims.push({ t: 'rect', id: f.id, x: f.x, y: y + 2, w: 200, h: 10, r: 0, stroke: null, fill: '#000000', sw: 0 });
        y += 14;
      }
      frames.set(f.id, prims);
    }
    return { frames, fonts: new Map(), textRuns: new Map() };
  },
}));

import { docxToHtml } from '../src/office/docx-io';
import { blankDocument, documentOp } from '../src/office/flow';
import { useSaveCheck } from '../src/draw/pdf';
import { docx, p, SECT_A4 } from './office-make';

/* what a page draws: its content streams, unpacked and joined */
async function drawn(bytes: Uint8Array, i: number): Promise<string> {
  const doc = await PDFDocument.load(bytes), node = doc.getPage(i).node, c = node.get(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : c ? [c] : [];
  return refs.map(r => { const s = doc.context.lookup(r); return s instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(s).decode()) : ''; }).join('\n');
}

afterEach(() => useSaveCheck(null));

describe('a Word file running onto page 2', () => {
  it('is laid out over both pages, its second page not checked as one left as it was', async () => {
    /* as the app checks a save: the pages said to be untouched must draw as they did */
    const asked: number[][] = [];
    useSaveCheck(async (before, after, _n, same) => {
      asked.push(same);
      for (const i of same) if ((await drawn(before, i)) !== (await drawn(after, i))) return `page ${i + 1} changed though nothing was done to it`;
      return null;
    });
    const d = docxToHtml(docx(p('Meeting notes') + p('First page') + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + p('Second page') + SECT_A4));
    const b = blankDocument('a4', d.html);
    const op = await documentOp(new Map([[0, b.page]]), 'editable', { w: 595.28, h: 841.89 });
    const out = await op.run(await b.pdf, new AbortController().signal);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
    expect(asked.length).toBeGreaterThan(0);
    for (const same of asked) expect(same).not.toContain(1);
    /* the second page has the text after the break drawn on it */
    expect(await drawn(out, 1)).toMatch(/^f$/m);
  });
});
