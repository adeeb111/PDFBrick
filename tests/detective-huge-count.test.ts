import { describe, it, expect } from 'vitest';
import { investigate } from '../src/inspect/detective';

/** A file whose page tree lists one page `n` times (and claims far more), as a hostile file can (PT-347). */
function hugeCount(n: number): Uint8Array {
  const content = 'BT /F1 12 Tf 72 720 Td (count) Tj ET';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${'3 0 R '.repeat(n)}] /Count 2147483647 >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let s = '%PDF-1.7\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(s);
}

/* a reader that finds no scripts or attachments, and counts how often it opens the file */
let opened = 0;
const none = { toPromise: async () => [] };
const renderer = { withDoc: async (_b: unknown, fn: (e: unknown, d: unknown) => unknown) => { opened++; return fn({ getDocumentJavaScriptActions: () => none, getAttachments: () => none }, {}); } } as never;

describe('Detective: a page listed many times (PT-347)', () => {
  it('scans each page object once and finishes quickly', async () => {
    const t0 = Date.now();
    const out = await investigate(hugeCount(300000), renderer);
    const ms = Date.now() - t0;
    console.log(`investigate, one page listed 300,000 times: ${ms} ms`);
    /* about 12 s before (57 s with the real renderer), under 1 s after */
    expect(ms).toBeLessThan(6000);
    expect(out.find(s => s.id === 'images')?.rows).toEqual([]);
    expect(out.find(s => s.id === 'hidden')).toBeTruthy();
    /* opening the file in the reader takes seconds for this one: it is opened once, not once per question */
    expect(opened).toBe(1);
  }, 120000);
});
