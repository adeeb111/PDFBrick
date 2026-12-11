// @vitest-environment happy-dom
// Round-3 backlog, phase 2: in flows, an HTML file becomes the page it shows, not a PDF of its markup (T25-3).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

/* what Write is given to lay out; the layout itself needs a worker, so it is stood in for here */
const H = vi.hoisted(() => ({ html: [] as string[] }));
vi.mock('../src/office/flow', async (real) => {
  const m = await real<typeof import('../src/office/flow')>();
  return { ...m, blankDocument: (paper: 'a4' | 'letter', html?: string, land?: boolean) => { H.html.push(html ?? ''); return m.blankDocument(paper, html, land); } };
});
vi.mock('../src/office/newfile', () => ({ layOut: async (_p: unknown, pdf: Uint8Array) => pdf }));

import { asPdf } from '../src/workflow/inputs';
import { checkFile } from '../src/bricks/dryrun';

/* every content stream of the PDF, decoded, as one string */
async function streams(bytes: Uint8Array) {
  const d = await PDFDocument.load(bytes);
  let all = '';
  for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) { try { all += new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()); } catch { /* not decodable */ } }
  return all;
}
const enc = (s: string) => new TextEncoder().encode(s);
beforeEach(() => { H.html.length = 0; });

describe('asPdf with a web page (T25-3)', () => {
  it('hands Write the page body, with scripts, styles, the title and web pictures taken out', async () => {
    const page = '<html><head><title>T</title><style>h1{color:red}</style></head><body><h1>Hello</h1><p>Some text.</p><script>alert(1)</script><img src="https://example.org/x.png"></body></html>';
    const r = await asPdf({ name: 'page.html', bytes: enc(page) });
    expect(typeof r, String(r)).not.toBe('string');
    expect((r as { name: string }).name).toBe('page.pdf');
    expect(H.html).toHaveLength(1);
    expect(H.html[0]).toContain('<h1>Hello</h1>');
    expect(H.html[0]).toContain('Some text.');
    for (const s of ['alert', '<script', 'example.org', 'color:red', '<title']) expect(H.html[0], s).not.toContain(s);
  });
  it('.htm too; plain text still becomes monospaced pages of its own text', async () => {
    expect(typeof await asPdf({ name: 'page.HTM', bytes: enc('<p>Only a paragraph</p>') })).not.toBe('string');
    expect(H.html).toEqual(['<p>Only a paragraph</p>']);
    const txt = await asPdf({ name: 'note.txt', bytes: enc('<p>kept as typed</p>') });
    expect(H.html).toHaveLength(1);
    expect((await streams((txt as { bytes: Uint8Array }).bytes)).length).toBeGreaterThan(0);
  });
});

describe('the dry run says what happens to a web page (T25-3)', () => {
  const item = (html: string) => ({ id: 'p.html', name: 'p.html', kind: 'html', size: html.length, read: async () => enc(html), sources: [], losses: [] });
  const make = { brick: 'topdf', params: {} } as never;
  it('a page with its own styles is marked partial and says why', async () => {
    const r = await checkFile(item('<html><head><style>h1{color:red}</style></head><body><h1>Hi</h1></body></html>') as never, {}, make);
    expect(r.mark).toBe('partial');
    expect(r.why.join(' ')).toMatch(/own styles are not kept/);
    const l = await checkFile(item('<link rel="stylesheet" href="a.css"><p>Hi</p>') as never, {}, make);
    expect(l.why.join(' ')).toMatch(/own styles are not kept/);
  });
  it('a plain page reads fully, as it now is laid out as the page it shows', async () => {
    expect((await checkFile(item('<html><body><h1>Hello</h1><p>Text.</p></body></html>') as never, {}, make)).mark).toBe('full');
  });
});
