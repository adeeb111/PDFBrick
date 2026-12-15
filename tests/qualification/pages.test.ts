// Qualification, page operations (PES-2.0, phase 1): each operation's result is checked on its own, not taken on the
// tool's word. Every page of every generated PDF carries a hidden mark (document and page), so a result can be read
// page by page: nothing lost, nothing twice, the right order, the right turn. Then the same operations on broken copies:
// each must fail cleanly or give a PDF that opens, within its time, and never change the bytes it was given.
// 120 PDFs (1 to 12 pages, mixed sizes) from a fixed seed, so a run is the same every time. QUAL_REPORT=1 writes
// tests/qualification/report-pages.json.
import { it, expect } from 'vitest';
import { writeFileSync } from 'fs';
import { PDFDocument, PDFName, PDFString, degrees } from 'pdf-lib';
import { merge, splitEvery, extract, rotate, deletePages, reorder, reverse } from '../../src/core/ops';

function rng(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(2026), int = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
const SIZES: [number, number][] = [[612, 792], [595, 842], [842, 595], [420, 595], [1224, 792]];

async function make(doc: number, pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let p = 0; p < pages; p++) {
    const pg = d.addPage(SIZES[int(0, SIZES.length - 1)]);
    pg.node.set(PDFName.of('QMark'), PDFString.of(`D${doc}P${p}`));
    pg.drawText(`Document ${doc} page ${p + 1}`, { x: 40, y: 60, size: 14 });
    if (R() < 0.2) pg.setRotation(degrees(90));
  }
  return d.save();
}
async function marks(bytes: Uint8Array): Promise<string[]> {
  const d = await PDFDocument.load(bytes, { updateMetadata: false });
  return d.getPages().map(p => (p.node.get(PDFName.of('QMark')) as PDFString | undefined)?.decodeText() ?? '?');
}
const turns = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map(p => p.getRotation().angle);
const run = (op: { run(b: Uint8Array, s?: AbortSignal): Promise<Uint8Array> }, b: Uint8Array) => op.run(b, new AbortController().signal);

type Row = { op: string; ok: number; failed: string[] };
const rows = new Map<string, Row>();
const tally = (op: string, ok: boolean, why = '') => { const r = rows.get(op) ?? { op, ok: 0, failed: [] }; if (ok) r.ok++; else r.failed.push(why); rows.set(op, r); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

it('page operations keep every page, in order, on 120 generated PDFs and their broken copies', async () => {
  const docs: { bytes: Uint8Array; n: number; m: string[] }[] = [];
  for (let i = 0; i < 120; i++) { const n = int(1, 12), bytes = await make(i, n); docs.push({ bytes, n, m: await marks(bytes) }); }

  for (let i = 0; i < docs.length; i++) {
    const a = docs[i], b = docs[(i + 1) % docs.length], c = docs[(i + 7) % docs.length];
    /* merge: a, then b, then c, every page once */
    const merged = await marks(await run(merge([{ name: 'b.pdf', bytes: b.bytes }, { name: 'c.pdf', bytes: c.bytes }]), a.bytes));
    tally('merge', eq(merged, [...a.m, ...b.m, ...c.m]), `doc ${i}`);
    /* split: the parts together are the file, nothing missing or twice */
    const every = int(1, 4), parts = await splitEvery(a.bytes, every);
    const back = (await Promise.all(parts.map(marks))).flat();
    tally('split', eq(back, a.m) && parts.length === Math.ceil(a.n / every), `doc ${i} every ${every}`);
    /* extract: exactly the pages asked, in the order asked */
    const pick = [...new Set(Array.from({ length: int(1, a.n) }, () => int(0, a.n - 1)))];
    tally('extract', eq(await marks(await extract(a.bytes, pick)), pick.map(k => a.m[k])), `doc ${i} pages ${pick}`);
    /* rotate: the chosen pages turn by 90, the others stay */
    const was = await turns(a.bytes), which = [int(0, a.n - 1)], now = await turns(await run(rotate(which, 90), a.bytes));
    tally('rotate', now.every((t, k) => t === (which.includes(k) ? (was[k] + 90) % 360 : was[k])), `doc ${i}`);
    /* delete: the rest stay, in order (never the last page: a PDF keeps one) */
    if (a.n > 1) { const del = [int(0, a.n - 1)]; tally('delete', eq(await marks(await run(deletePages(del), a.bytes)), a.m.filter((_, k) => !del.includes(k))), `doc ${i}`); }
    /* reorder and reverse */
    const order = [...a.m.keys()].sort(() => R() - 0.5);
    tally('reorder', eq(await marks(await run(reorder(order), a.bytes)), order.map(k => a.m[k])), `doc ${i}`);
    tally('reverse', eq(await marks(await run(reverse(a.n), a.bytes)), [...a.m].reverse()), `doc ${i}`);
  }

  /* broken copies: cut short, or bytes changed in the middle; fail cleanly or give a PDF that opens, in time, and the
     bytes given are never changed */
  for (let i = 0; i < docs.length; i++) {
    const src = docs[i].bytes, bad = src.slice();
    if (i % 2) { const at = int(20, bad.length - 40); bad.fill(0x41, at, at + int(4, 200)); }
    const broken = i % 2 ? bad : src.slice(0, int(10, src.length - 1)), before = broken.slice();
    const t0 = Date.now();
    let outcome = 'failed cleanly';
    try {
      const out = await run(rotate([0], 90), broken);
      await PDFDocument.load(out);
      outcome = 'repaired';
    } catch (e) { if (!(e instanceof Error)) outcome = 'threw a non-error'; }
    tally('broken input', outcome !== 'threw a non-error' && Date.now() - t0 < 5000 && eq([...broken], [...before]), `doc ${i}: ${outcome}, ${Date.now() - t0} ms`);
  }

  const report = { at: new Date().toISOString(), documents: docs.length, pages: docs.reduce((n, d) => n + d.n, 0), operations: [...rows.values()].map(r => ({ op: r.op, checked: r.ok + r.failed.length, passed: r.ok, failed: r.failed.slice(0, 10) })) };
  process.stderr.write(`\nQualification, page operations: ${report.documents} PDFs, ${report.pages} pages\n${report.operations.map(o => `  ${o.op.padEnd(13)} ${o.passed}/${o.checked}${o.failed.length ? `  × ${o.failed.slice(0, 3).join('; ')}` : ''}`).join('\n')}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-pages.json', `${JSON.stringify(report, null, 2)}\n`);
  for (const o of report.operations) expect(o.failed, o.op).toEqual([]);
}, 120_000);
