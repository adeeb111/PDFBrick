// @vitest-environment happy-dom
// Damaged-file regression tests: every reader is given cut-short and scrambled copies of its test files. Each must
// either read what it can or throw an Error with a reason; never hang, never throw a non-Error, never take seconds.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { readMesh } from '../src/formats/mesh';
import { readDxf } from '../src/formats/dxf';
import { readDicom, dicomPixels } from '../src/formats/dicom';
import { notebookToHtml } from '../src/formats/notebook';
import { readMessage, splitMbox } from '../src/formats/mail';
import { readParquet } from '../src/formats/parquet';
import { readPsd } from '../src/formats/psd';
import { jpegsIn } from '../src/formats/raw';
import { readSav, readDta } from '../src/formats/stats';
import { readMobi } from '../src/formats/mobi';
import { readVsdx } from '../src/draw/visio';
import { readExif, readTiffExif } from '../src/formats/exif';
import { records, headers } from '../src/packets/capread';
import { friendly } from '../src/formats/open';
import { readHar, readGraph, readOpml, readGedcom, gedcomRows, readCamt } from '../src/formats/cheap';
import { harWaterfall, graphClip, treeClip } from '../src/formats/cheap-draw';
import { readCbz } from '../src/formats/cbz';

const F = (p: string) => new Uint8Array(fs.readFileSync(`tests/fixtures/${p}`));
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

// a small seeded random, so a failure can be reproduced
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; }; }
/** Cut-short copies, and copies with bytes changed here and there (in the header and in the body). */
function damaged(b: Uint8Array, n = 24): Uint8Array[] {
  const out: Uint8Array[] = [new Uint8Array(0), b.subarray(0, 1), b.subarray(0, 16)];
  for (const f of [0.1, 0.33, 0.5, 0.9, 0.99]) out.push(b.slice(0, Math.floor(b.length * f)));
  const r = rng(b.length);
  for (let k = 0; k < n; k++) {
    const c = b.slice(), flips = 1 + Math.floor(r() * 8);
    for (let j = 0; j < flips; j++) { const at = k % 2 ? Math.floor(r() * Math.min(c.length, 512)) : Math.floor(r() * c.length); c[at] = Math.floor(r() * 256); }
    out.push(c);
  }
  return out;
}

async function survives(name: string, read: (b: Uint8Array) => unknown, inputs: Uint8Array[]) {
  for (const [i, x] of inputs.entries()) {
    const t = performance.now();
    try { const v = read(x); if (v instanceof Promise) await v; }
    catch (e) { expect(e, `${name} #${i} threw something that is not an Error`).toBeInstanceOf(Error); }
    expect(performance.now() - t, `${name} #${i} took too long`).toBeLessThan(3000);
  }
}

describe('Readers survive damaged files', () => {
  const cases: [string, string, (b: Uint8Array) => unknown][] = [
    ['STL', 'medium/cube-bin.stl', b => readMesh('x.stl', b)],
    ['STL text', 'medium/cube.stl', b => readMesh('x.stl', b)],
    ['OBJ', 'medium/tetra.obj', b => readMesh('x.obj', b)],
    ['GLB', 'medium/cube.glb', b => readMesh('x.glb', b)],
    ['DXF', 'medium/plan.dxf', b => readDxf(dec(b))],
    ['DICOM', 'medium/gradient.dcm', b => { const d = readDicom(b); if (d.image) dicomPixels(d.image); }],
    ['Jupyter', 'medium/latency.ipynb', b => notebookToHtml(dec(b), 'x')],
    ['Mail', 'medium/note.eml', b => readMessage(b)],
    ['Mailbox', 'medium/inbox.mbox', b => splitMbox(b)],
    ['Parquet', 'medium/routers.parquet', b => readParquet(b)],
    ['Photoshop', 'medium/poster.psd', b => readPsd(b)],
    ['RAW', 'medium/photo.nef', b => { jpegsIn(b); readTiffExif(b); }],
    ['SPSS', 'medium/survey.sav', b => readSav(b)],
    ['SPSS zlib', 'medium/survey.zsav', b => readSav(b)],
    ['Stata', 'medium/survey.dta', b => readDta(b)],
    ['MOBI', 'medium/book.mobi', b => readMobi(b)],
    ['HAR', 'medium/session.har', b => harWaterfall('x', readHar(dec(b)))],
    ['GraphML', 'medium/ring.graphml', b => graphClip('x', readGraph(dec(b)))],
    ['GEXF', 'medium/flows.gexf', b => graphClip('x', readGraph(dec(b)))],
    ['OPML', 'medium/plan.opml', b => readOpml(dec(b))],
    ['GEDCOM', 'medium/family.ged', b => { const g = readGedcom(dec(b)); gedcomRows(g); treeClip('x', g); }],
    ['CAMT.053', 'medium/statement.camt', b => readCamt(dec(b))],
    ['CBZ', 'medium/strip.cbz', b => readCbz(b)],
    ['Visio', 'drawings/core-design.vsdx', b => readVsdx(b)],
    ['JPEG details', 'photo.jpg', b => readExif(b)],
    ['Packet capture', 'pcap/core.pcap', b => { let n = 0; for (const r of records(b)) { if (r.k === 'pkt') headers(r.p.fr, r.p.link); if (++n > 5000) break; } }],
    ['Packet capture (ng)', 'pcap/syn.pcapng', b => { let n = 0; for (const r of records(b)) { if (r.k === 'pkt') headers(r.p.fr, r.p.link); if (++n > 5000) break; } }],
  ];
  for (const [name, file, read] of cases) it(name, async () => { await survives(name, read, damaged(F(file))); }, 60_000);
});

describe('Messages for damaged files', () => {
  it('turns slips inside a damaged file into a plain sentence, and keeps a reader\'s own reason', () => {
    expect(friendly(new RangeError('Offset is outside the bounds of the DataView'))).toBe('the file looks damaged or cut short');
    expect(friendly(new TypeError('Cannot read properties of undefined'))).toBe('the file looks damaged or cut short');
    expect(friendly(new Error('no messages in it'))).toBe('no messages in it');
  });
});
