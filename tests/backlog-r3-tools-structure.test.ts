/* Round-3 backlog, a PDF's own bytes: cross-reference streams with a TIFF predictor, many deleted objects, junk after
   the last %%EOF, and text inside a stream that reads like an object's start. */
import { describe, it, expect } from 'vitest';
import { zlibSync } from 'fflate';
import { scanFile } from '../src/inspect/structure-scan';
import { sizeOfFile } from '../src/inspect/size';
import { unpredict } from '../src/inspect/stream';

const latin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
const file = (objs: string[], extra = '') => {
  let text = '%PDF-1.7\n';
  const offs = objs.map(o => { const at = text.length; text += o; return at; });
  const x = text.length;
  text += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return text + extra;
};

describe('cross-reference stream with a TIFF predictor (T39-5)', () => {
  it('is read', () => {
    /* entries: W [1 2 1]: 0 free, 1 in use, 2 free (deleted), 3 in use, 4 the stream itself, 5 free and packed away
       (no start of its own: its generation, 3, is read from the stream) */
    const rows = [[0, 0, 0, 255], [1, 0, 9, 0], [0, 0, 0, 1], [1, 0, 30, 0], [1, 0, 60, 0], [0, 0, 7, 3]];
    const diff = rows.flatMap(r => r.map((v, i) => (i ? (v - r[i - 1]) & 255 : v)));
    const data = zlibSync(new Uint8Array(diff));
    let text = '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n<< >>\nendobj\n3 0 obj\n<< >>\nendobj\n';
    const x = text.length;
    text += `4 0 obj\n<< /Type /XRef /Size 6 /W [1 2 1] /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Predictor 2 /Columns 4 >> /Length ${data.length} >>\nstream\n`;
    const bytes = new Uint8Array([...latin(text), ...data, ...latin(`\nendstream\nendobj\nstartxref\n${x}\n%%EOF\n`)]);
    expect([...scanFile(bytes).freed].sort()).toEqual(['2 0', '5 2']);
  });
  it('the predictor itself (and PNG rows two bytes a pixel)', () => {
    expect([...unpredict(new Uint8Array([10, 1, 1, 5, 250, 10]), 2, 1, 8, 3)!]).toEqual([10, 11, 12, 5, 255, 9]);
    expect([...unpredict(new Uint8Array([1, 1, 2, 3, 4]), 11, 2, 8, 2)!]).toEqual([1, 2, 4, 6]);
    expect(unpredict(new Uint8Array(4), 2, 1, 4, 8)).toBeNull();
  });
});

describe('many deleted objects (T129-1)', () => {
  it('are read without a pass over every object for each one', () => {
    const make = (live: number, dead: number) => {
      let text = '%PDF-1.7\n';
      const offs: number[] = [];
      for (let i = 1; i <= live; i++) { offs.push(text.length); text += `${i} 0 obj\n<<>>\nendobj\n`; }
      const x = text.length;
      text += `xref\n0 ${live + dead + 1}\n0000000000 65535 f \n${offs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}${'0000000000 00001 f \n'.repeat(dead)}trailer\n<< /Size ${live + dead + 1} >>\nstartxref\n${x}\n%%EOF\n`;
      return latin(text);
    };
    const time = (b: Uint8Array) => { const t0 = performance.now(); const s = scanFile(b); return { s, ms: performance.now() - t0 }; };
    /* (measured against the same file with nothing deleted, so a busy machine does not decide) */
    const none = time(make(30000, 0)), many = time(make(30000, 4000));
    expect(many.s.freed.size).toBe(4000);
    expect(many.ms).toBeLessThan(none.ms * 3 + 300);
  });
});

describe('junk after the last %%EOF (T98-3)', () => {
  it('is no earlier version', () => {
    const one = file(['1 0 obj\n<< /Type /Catalog >>\nendobj\n']);
    expect(scanFile(latin(one)).versions).toEqual([]);
    expect(scanFile(latin(one + 'hello\n')).versions).toEqual([]);
  });
  it('a real second save still is', () => {
    const one = file(['1 0 obj\n<< /Type /Catalog >>\nendobj\n']), at = one.length;
    const two = one + `1 0 obj\n<< /Type /Catalog /Lang (en) >>\nendobj\nxref\n1 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<< /Size 2 /Root 1 0 R /Prev ${one.indexOf('xref')} >>\nstartxref\n${at + 50}\n%%EOF\n`;
    expect(scanFile(latin(two)).versions).toHaveLength(1);
  });
});

describe('earlier saves in the Size report (T98-4)', () => {
  it('do not count text inside a stream as another copy', async () => {
    const content = 'q\n5 0 obj\nQ';
    const objs = ['1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 5 0 R >>\nendobj\n', '4 0 obj\n<< >>\nendobj\n', `5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`];
    const one = file(objs), at = one.length, again = `5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n`;
    const two = one + again + `xref\n5 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R /Prev ${one.indexOf('xref')} >>\nstartxref\n${at + again.length}\n%%EOF\n`;
    const first = one.indexOf('\n5 0 obj'), trueEarlier = one.indexOf('endobj', first) - first;
    const r = await sizeOfFile(latin(two));
    expect(r.parts.earlier).toBe(trueEarlier);
  });
});
