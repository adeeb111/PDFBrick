// Performance and memory budgets: each reader gets a large synthetic file of its format (no real data), is timed and
// its memory measured, and must stay inside a budget set well above what it needs today, so a regression that makes
// it several times slower or hungrier fails the build. The numbers go to bench/results.md and bench/results.json.
import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import { zipSync, strToU8 } from 'fflate';
import { readHar, readGraph, readGedcom, readCamt, readOpml, harRows } from '../src/formats/cheap';
import { graphClip, treeClip, harWaterfall } from '../src/formats/cheap-draw';
import { parseDelimited, writeXlsx, readXlsx, newSheet, key } from '../src/office/sheet-io';
import { readCbz } from '../src/formats/cbz';
import { parseXml } from '../src/formats/xmlite';
import { readPaper } from '../src/paper/table';
import { packProject } from '../src/project/manifest';

type Result = { name: string; size: string; ms: number; mb: number; budgetMs: number; budgetMb: number; rssMb: number };
const results: Result[] = [];
const gc = () => (globalThis as { gc?: () => void }).gc?.();
// the JavaScript heap plus the byte buffers (file contents live in ArrayBuffers, outside the heap)
const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };

async function measure(name: string, size: string, budgetMs: number, budgetMb: number, run: () => unknown) {
  gc();
  // the process's own peak (resident memory, as the OS counts it) is never missed by sampling: it only rises, so a
  // new high during this step shows as growth (a step that stays under an earlier peak shows 0)
  const rssBefore = process.resourceUsage().maxRSS;
  const before = used(), t0 = performance.now();
  let peak = before;
  const tick = setInterval(() => { peak = Math.max(peak, used()); }, 5);
  const out = await run();
  const ms = performance.now() - t0;
  clearInterval(tick);
  peak = Math.max(peak, used());
  const mb = Math.max(0, (peak - before) / 1048576);
  void out;
  const rssMb = Math.round((process.resourceUsage().maxRSS - rssBefore) / 1024 * 10) / 10;
  results.push({ name, size, ms: Math.round(ms), mb: Math.round(mb * 10) / 10, budgetMs, budgetMb, rssMb });
  expect(ms, `${name} took ${Math.round(ms)} ms (budget ${budgetMs})`).toBeLessThan(budgetMs);
  expect(mb, `${name} used ${mb.toFixed(1)} MB (budget ${budgetMb})`).toBeLessThan(budgetMb);
}

const kb = (s: string | Uint8Array) => `${((typeof s === 'string' ? s.length : s.length) / 1024 / 1024).toFixed(1)} MB`;

describe('Format readers stay fast and light on big files', () => {
  it('CSV: 200,000 rows', async () => {
    const csv = Array.from({ length: 200_000 }, (_, i) => `${i},router-${i % 500},${(i * 1.7).toFixed(2)},"Kanata, ON",${i % 3 ? 'up' : 'down'}`).join('\n');
    await measure('CSV parse', `${kb(csv)}, 200k rows`, 4000, 400, () => parseDelimited(csv, ','));
  });
  it('Excel: 100,000 cells written and read back', async () => {
    const s = newSheet('Data');
    for (let r = 0; r < 10_000; r++) for (let c = 0; c < 10; c++) s.cells.set(key(r, c), c === 0 ? `row ${r}` : String(r * c));
    let x = new Uint8Array();
    await measure('Excel write', '100k cells', 6000, 500, () => { x = writeXlsx([s], 'Bench'); });
    await measure('Excel read', `${kb(x)}, 100k cells`, 2500, 300, () => readXlsx(x));
  });
  it('HAR: 20,000 requests, the sheet rows and the waterfall', async () => {
    const entries = Array.from({ length: 20_000 }, (_, i) => ({ startedDateTime: new Date(1.7e12 + i * 37).toISOString(), time: 120, request: { method: 'GET', url: `https://cdn${i % 9}.example.com/a/${i}.js?v=${i}`, headers: [] }, response: { status: i % 50 ? 200 : 503, content: { size: 2048, mimeType: 'application/javascript' }, bodySize: 2048 }, timings: { blocked: 1, dns: 2, connect: 3, ssl: 4, send: 1, wait: 90, receive: 19 } }));
    const src = JSON.stringify({ log: { entries } });
    await measure('HAR read + rows + waterfall', `${kb(src)}, 20k requests`, 5000, 600, () => { const h = readHar(src); harRows(h); harWaterfall('x', h); });
  });
  it('GraphML: 3,000 nodes and 6,000 edges laid out', async () => {
    const n = 3000, nodes = Array.from({ length: n }, (_, i) => `<node id="n${i}"><data key="l">Router ${i}</data></node>`).join(''), edges = Array.from({ length: 2 * n }, (_, i) => `<edge source="n${i % n}" target="n${(i * 7 + 1) % n}"/>`).join('');
    const src = `<?xml version="1.0"?><graphml><key id="l" for="node" attr.name="label"/><graph edgedefault="undirected">${nodes}${edges}</graph></graphml>`;
    await measure('GraphML read + layout', `${kb(src)}, 3k nodes`, 6000, 400, () => graphClip('x', readGraph(src)));
    const small = `<?xml version="1.0"?><graphml><graph>${Array.from({ length: 300 }, (_, i) => `<node id="n${i}"/>`).join('')}${Array.from({ length: 600 }, (_, i) => `<edge source="n${i % 300}" target="n${(i * 7 + 1) % 300}"/>`).join('')}</graph></graphml>`;
    await measure('GraphML spring layout', '300 nodes, 600 edges', 8000, 300, () => graphClip('x', readGraph(small)));
  });
  it('GEDCOM: 20,000 people and the tree', async () => {
    const lines = ['0 HEAD', '1 CHAR UTF-8'];
    for (let i = 1; i <= 20_000; i++) lines.push(`0 @I${i}@ INDI`, `1 NAME Person${i} /Family${i % 300}/`, `1 SEX ${i % 2 ? 'M' : 'F'}`, '1 BIRT', `2 DATE ${1900 + (i % 120)}`, ...(i > 2 ? [`1 FAMC @F${Math.floor(i / 3)}@`] : []), `1 FAMS @F${i}@`);
    for (let i = 1; i <= 20_000; i++) lines.push(`0 @F${i}@ FAM`, `1 HUSB @I${i}@`, `1 CHIL @I${i * 3}@`);
    const src = lines.join('\n');
    await measure('GEDCOM read + tree', `${kb(src)}, 20k people`, 6000, 500, () => treeClip('x', readGedcom(src)));
  });
  it('CAMT.053: 20,000 entries', async () => {
    const e = (i: number) => `<Ntry><Amt Ccy="EUR">${(i % 997) + 0.5}</Amt><CdtDbtInd>${i % 3 ? 'DBIT' : 'CRDT'}</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-11-0${(i % 9) + 1}</Dt></BookgDt><NtryDtls><TxDtls><RmtInf><Ustrd>Payment ${i}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
    const src = `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>XX00TEST</IBAN></Id><Ccy>EUR</Ccy></Acct>${Array.from({ length: 20_000 }, (_, i) => e(i)).join('')}</Stmt></BkToCstmrStmt></Document>`;
    await measure('CAMT.053 read', `${kb(src)}, 20k entries`, 5000, 600, () => readCamt(src));
  });
  it('OPML and XML: 50,000 outline items', async () => {
    const src = `<?xml version="1.0"?><opml><body>${Array.from({ length: 5000 }, (_, i) => `<outline text="Item ${i} &amp; more">${Array.from({ length: 9 }, (_, j) => `<outline text="Sub ${j}"/>`).join('')}</outline>`).join('')}</body></opml>`;
    await measure('OPML read', `${kb(src)}, 50k items`, 3000, 300, () => readOpml(src));
    await measure('XML parse', kb(src), 2000, 300, () => parseXml(src));
  });
  it('CBZ: 300 pages', async () => {
    const pages: Record<string, Uint8Array> = {};
    for (let i = 0; i < 300; i++) pages[`p/${i}.png`] = new Uint8Array(40_000).fill(i % 255);
    const z = zipSync(pages, { level: 1 });
    await measure('CBZ read', `${kb(z)}, 300 pages`, 3000, 400, () => readCbz(z));
  });
  it('Paper to Data: a 2,000-line printed table', async () => {
    const words = Array.from({ length: 2000 }, (_, r) => [{ s: `Item${r}`, x: 10, y: r * 14, w: 40, h: 10, c: 90 }, { s: `${r}.50`, x: 200, y: r * 14, w: 30, h: 10, c: 90 }, { s: 'CAD', x: 260, y: r * 14, w: 20, h: 10, c: 90 }]).flat();
    await measure('Paper to Data table', '2k lines, 6k words', 3000, 200, () => readPaper(words));
  });
  it('Project packing: 20 documents of 5 MB', async () => {
    const files: Record<string, Uint8Array> = {};
    const docs = Array.from({ length: 20 }, (_, i) => ({ file: `docs/${i + 1}.pdf`, name: `${i}.pdf` }));
    // PDF contents are mostly already compressed: random bytes stand in for them (zeros would look like a zip bomb)
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) & 255;
    for (const d of docs) { const b = new Uint8Array(5 * 1048576); for (let k = 0; k < b.length; k++) b[k] = rnd(); b.set(strToU8('%PDF-1.7'), 0); files[d.file] = b; }
    files['manifest.json'] = strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'B', docs, books: [], story: '' }));
    await measure('Project pack + check', '100 MB in 20 documents', 15000, 900, () => { const r = packProject(files); if ('error' in r) throw new Error(r.error); });
  });
});

afterAll(() => {
  const md = ['# PDFBrick benchmarks', '', `Made ${new Date().toISOString().slice(0, 10)} on ${process.platform} (Node ${process.version}). Synthetic files only. Memory is the rise in the JavaScript heap and byte buffers while the step ran (sampled every 5 ms, so a short peak can be missed). New process peak is how far the step raised the process's highest resident memory, as the OS records it: never missed, but 0 when the step stayed under an earlier step's peak.`, '',
    '| Step | Input | Time | Budget | Memory | Budget | New process peak |', '|---|---|---:|---:|---:|---:|---:|',
    ...results.map(r => `| ${r.name} | ${r.size} | ${r.ms} ms | ${r.budgetMs} ms | ${r.mb} MB | ${r.budgetMb} MB | ${r.rssMb} MB |`)].join('\n');
  fs.writeFileSync('bench/results.md', `${md}\n`);
  fs.writeFileSync('bench/results.json', JSON.stringify(results, null, 2));
});
