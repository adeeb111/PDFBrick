// @vitest-environment happy-dom
// Comments through Word and back settle: replies stay with the words of the comment they answer, and comments on the
// same words keep their order.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';

const again = (r: ReturnType<typeof docxToHtml>) => docxToHtml(htmlToDocx(r.html, { ...r.page, margin: 72 }, 'T'));
const bare = (h: string) => h.replace(/ style="[^"]*"/g, '');

describe('comments through Word and back', () => {
  it('a thread (a reply, a reply to it) stays on its comment\'s words and settles', () => {
    const r0 = docxToHtml(new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/comment-edge.docx'))));
    const r1 = again(r0), r2 = again(r1), r3 = again(r2);
    expect(bare(r2.html)).toBe(bare(r1.html)); expect(bare(r3.html)).toBe(bare(r2.html));
    expect(r1.html).not.toMatch(/data-c="c[23]"/);
    expect(r3.page.comments?.map(c => [c.id, c.parent ?? ''])).toEqual(r0.page.comments?.map(c => [c.id, c.parent ?? '']));
  });
  it('two comments on the same words keep their order', () => {
    const page = { w: 595, h: 842, margin: 72, comments: [{ id: 'a', author: 'A', html: '<p>one</p>' }, { id: 'b', author: 'B', html: '<p>two</p>' }] };
    const r1 = docxToHtml(htmlToDocx('<p><span data-c="a"><span data-c="b">words</span></span></p>', page, 'T'));
    const r2 = again(r1), r3 = again(r2);
    const order = (h: string) => [...h.matchAll(/data-c="([^"]+)"/g)].map(m => m[1]);
    expect(order(r2.html)).toEqual(order(r1.html)); expect(order(r3.html)).toEqual(order(r1.html));
    expect(order(r1.html)).toEqual(['c0', 'c1']);
  });
});
