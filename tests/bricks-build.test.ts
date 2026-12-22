// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { flowFromText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { dryRun } from '../src/bricks/dryrun';
import { appProbe } from '../src/bricks/probe';
import type { BrickCtx } from '../src/bricks/registry';

const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', n)));
let seq = 0;
const file = (name: string, bytes: Uint8Array) => itemFromFile(name, bytes.length, async () => bytes, `in${seq++}`, bytes.subarray(0, 8));
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'T', steps }));
const photo = fx('photo.jpg');
const mixed = () => [
  ...Array.from({ length: 10 }, (_, i) => file(`photo ${i + 1}.jpg`, photo)),
  file('budget.xlsx', fx('office-corpus/budget.xlsx')),
  file('orders.xlsx', fx('office-corpus/orders-table.xlsx')),
  file('letter.docx', fx('office-corpus/letter.docx')),
];

describe('Combine into: any files in, one file out', () => {
  it('10 pictures, 2 workbooks and a Word letter become one web page that works offline', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web', name: 'Report' } }]), mixed(), ctx());
    expect(r.review).toEqual([]);
    expect(r.outputs.map(o => o.name)).toEqual(['Report.html']);
    const html = new TextDecoder().decode(await r.outputs[0].read());
    expect(html.match(/<img /g)?.length).toBe(10);
    expect(html.match(/<table>/g)!.length).toBeGreaterThanOrEqual(2);
    expect(html).toMatch(/Pictures \(10\)/);
    expect(html).toMatch(/<section id="s4">/);
    expect(html).not.toMatch(/<section id="s5">/);
    expect(html).not.toMatch(/<script|src="http/);
    expect(html).not.toMatch(/#VALUE!|#NAME?/);
    expect(html).toMatch(/Content-Security-Policy/);
    expect(r.outputs[0].sources.map(s => s.file)).toContain('letter.docx');
  });
  it('hidden rows and columns of a workbook stay out of the page, and that is said', async () => {
    const { newSheet, writeXlsx } = await import('../src/office/sheet-io'), s = newSheet('Prices');
    [['Item', 'Cost', 'Price'], ['Bolt', '=2*3.5', '9'], ['Old item', '1', '2'], ['Nut', '4', '5']].forEach((r, i) => r.forEach((v, c) => s.cells.set(`${i},${c}`, v)));
    s.hiddenCols = [1]; s.hiddenRows = [2];
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web', name: 'Offer' } }]), [file('prices.xlsx', writeXlsx([s], 'x'))], ctx());
    const html = new TextDecoder().decode(await r.outputs[0].read());
    expect(html).toMatch(/Bolt[\s\S]*9[\s\S]*Nut/); expect(html).not.toMatch(/Cost|Old item/);
    expect(r.outputs[0].losses).toContain('prices.xlsx: 2 hidden rows and columns of Prices are left out');
  });
  it('a web page read in has its scripts and handlers taken out', async () => {
    const page = new TextEncoder().encode('<html><body><p onclick="steal()">Hi</p><script>steal()</script><img src=x onerror="steal()"></body></html>');
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web' } }]), [file('in.html', page)], ctx());
    const html = new TextDecoder().decode(await r.outputs[0].read());
    expect(html).toContain('Hi');
    expect(html).not.toMatch(/steal\(\)/);
  });
  it('into a workbook: each workbook keeps its formulas, sheets of the same name are told apart', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet', name: 'All' } }]), [file('budget.xlsx', fx('office-corpus/budget.xlsx')), file('budget copy.xlsx', fx('office-corpus/budget.xlsx'))], ctx());
    expect(r.outputs[0].name).toBe('All.xlsx');
    const { readXlsx } = await import('../src/office/sheet-io');
    const book = readXlsx(await r.outputs[0].read());
    const names = book.map(s => s.name);
    expect(new Set(names.map(n => n.toLowerCase())).size).toBe(names.length);
    const formulas = (i: number) => [...book[i].cells.values()].filter(v => v.startsWith('=')).length;
    expect(formulas(0)).toBeGreaterThan(0);
    expect(formulas(names.length - 1)).toBe(formulas(0));
  });
  it('into a Word document', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'word', name: 'Pack' } }]), [file('letter.docx', fx('office-corpus/letter.docx')), file('budget.xlsx', fx('office-corpus/budget.xlsx'))], ctx());
    expect(r.outputs[0].name).toBe('Pack.docx');
    const { docxToHtml } = await import('../src/office/docx-io');
    expect(docxToHtml(await r.outputs[0].read()).html).toMatch(/<table/);
  });
});

describe('the dry run on a mixed folder', () => {
  it('names what will not carry over, and suggests Make PDFs for a PDF-only brick', async () => {
    const d = await dryRun(flow([{ brick: 'compress', params: {} }]), [...mixed(), file('drawing.dwg', new Uint8Array([1, 2]))], appProbe);
    expect(d.counts.none).toBe(1);
    expect(d.counts.full + d.counts.partial).toBe(13);
    expect(d.suggestions.join(' ')).toMatch(/Make PDFs/);
  });
});
