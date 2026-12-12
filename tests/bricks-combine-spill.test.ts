import { it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import type { BrickCtx } from '../src/bricks/registry';
import { flowFromText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { safeUnzip } from '../src/formats/zip';
import { newSheet, readXlsx, writeXlsx, key } from '../src/office/sheet-io';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Spill', steps }));
const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `c${seq++}`, b.subarray(0, 8));

it('a formula whose answer spills stays a dynamic array in a combined workbook, with its values', async () => {
  const s = newSheet('Fruit');
  ['pear', 'apple', 'fig'].forEach((v, r) => s.cells.set(key(r, 0), v));
  s.cells.set(key(0, 1), '=SORT(A1:A3)');
  /* (as Excel and Sheets save it: a dynamic array over the block it fills) */
  const src = writeXlsx([s], 'a', undefined, (_s, r, c) => (r === 0 && c === 1 ? { rows: 3, cols: 1 } : undefined));
  expect(readXlsx(src)[0].cells.get(key(0, 1))).toBe('=SORT(A1:A3)');
  const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('a.xlsx', src),file('b.xlsx', writeXlsx([newSheet('B')], 'b'))], ctx());
  const out = await r.outputs[0].read();
  const xml = Object.entries(safeUnzip(out)).filter(([n]) => /^xl\/worksheets\//.test(n)).map(([, b]) => strFromU8(b)).join('');
  expect(xml).toMatch(/cm="1"[^>]*><f t="array" ref="B1:B3">_xlfn\._xlws\.SORT\(A1:A3\)<\/f>/);
  const book = readXlsx(out), sh = book.find(b => b.cells.get(key(0, 1))?.includes('SORT'))!;
  /* (read back as a spilling formula, not as =@(SORT(…)), which shows one value) */
  expect(sh.cells.get(key(0, 1))).toBe('=SORT(A1:A3)');
});
