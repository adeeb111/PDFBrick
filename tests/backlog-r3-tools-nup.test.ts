import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { run } from '../src/tools/organize/n-up';
import { readOutline, writeOutline } from '../src/core/carry';
import type { ToolContext } from '../src/tools/types';

describe('Pages per sheet', () => {
  it('keeps bookmarks (on the sheet of their page) and the title (T15-2)', async () => {
    const d = await PDFDocument.create();
    for (let i = 0; i < 4; i++) d.addPage([612, 792]).drawRectangle({ x: 10 + i, y: 10, width: 5, height: 5 });
    d.setTitle('Annual report'); d.setAuthor('Finance');
    writeOutline(d, [0, 3].map(p => ({ title: `P${p}`, page: p, view: [], open: false, kids: [] })));
    const bytes = await d.save();
    let made: Uint8Array | undefined;
    const ctx = {
      docId: 'a', controller: { current: () => ({ bytes }) }, docName: () => 'a.pdf', toast: () => undefined,
      form: async () => ({ n: '2', paper: 'a4', order: 'row', margin: 18, border: false }),
      openAsNew: async (_n: string, b: Uint8Array) => { made = b; },
    } as unknown as ToolContext;
    await run(ctx);
    const out = await PDFDocument.load(made!);
    expect(out.getPageCount()).toBe(2);
    expect(readOutline(out).map(m => [m.title, m.page])).toEqual([['P0', 0], ['P3', 1]]);
    expect(out.getTitle()).toBe('Annual report');
    expect(out.getAuthor()).toBe('Finance');
  });
});
