/* A table without rules whose rows are set far apart (Word's and LibreOffice's usual paragraph spacing) is one table,
   with its heading and its total, whatever letters its rows have. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { extract, type Table } from '../src/rebuild/extract';

const R = nodeRenderer();
type Put = [text: string, x: number, y: number, right?: boolean];
async function read(puts: Put[]) {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
  for (const [s, x, y, right] of puts) p.drawText(s, { x: right ? x - f.widthOfTextAtSize(s, 10) : x, y, size: 10, font: f });
  return (await extract(R, await pdf.save(), { pictures: false, pageImages: false })).pages[0].blocks;
}
const table = (rows: string[][], pitch: number, from = 640): Put[] => rows.flatMap((r, i) => r.flatMap((c, k): Put[] => (c ? [[c, k ? 72 + k * 130 : 72, from - i * pitch, k > 0]] : [])));

describe('tables whose rows are far apart', () => {
  for (const first of ['Page', 'Name']) for (const pitch of [18, 24, 26, 30.75, 36, 44]) it(`${first}, a row every ${pitch} points: one table`, async () => {
    const rows = [[first, 'Jan', 'Feb', 'March'], ['Rent', '1,000', '1000', '1000'], ['Food', '250', '', '30'], ['Gas and power', '90', '80', ''], ['Total', '1,340', '1080', '1030']];
    const blocks = await read([['Expenses by month', 72, 700], ...table(rows, pitch), ['A line of words after the table.', 72, 640 - 4 * pitch - 60]]);
    expect(blocks.map(b => b.kind)).toEqual(['para', 'table', 'para']);
    expect((blocks[1] as Table).rows).toEqual(rows);
  });
  it('words set in two places far apart, at uneven steps or in other places, are still no table', async () => {
    expect((await read([['Left one', 72, 700], ['Right one', 400, 700], ['Left two', 72, 660], ['Right two', 400, 660], ['Left three', 72, 590], ['Right three', 400, 590]])).map(b => b.kind)).not.toContain('table');
    expect((await read([['Left one', 72, 700], ['Right one', 400, 700], ['Left two', 100, 660], ['Right two', 300, 660], ['Left three', 72, 620], ['Right three', 450, 620]])).map(b => b.kind)).not.toContain('table');
  });
});
