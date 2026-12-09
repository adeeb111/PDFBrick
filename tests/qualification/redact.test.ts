// Qualification, redaction (PES-2.0, phase 1): after the words under the marks are taken out, they must not be found
// again by any route, checked independently of the code that removed them:
//   1. PDFium (the engine that draws the page) reads every letter of every page: no secret, nor half of one;
//   2. every stream of the file, decoded, and the raw bytes: no secret, as text or as the hex pdf-lib writes;
//   3. the title, subject, keywords, bookmarks and comments: no secret;
// and nothing else is lost: the words around the marks still read, every page still opens.
// 60 PDFs from a fixed seed: three fonts, sizes 8 to 20, secrets 1 to 3 times a page, some also in the file's
// properties, a bookmark and a comment. QUAL_REPORT=1 writes tests/qualification/report-redact.json.
import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFHexString, PDFString, StandardFonts, decodePDFRawStream } from 'pdf-lib';

vi.mock('../../src/app/state', () => ({ renderer: {} }));
const { useWasm, readPage, closeFile } = await import('../../src/engine/text-read');
const { redactPageText } = await import('../../src/secure/redact-text');
const { blankElsewhere } = await import('../../src/secure/find-elsewhere');
const { collectGarbage } = await import('../../src/core/gc');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

function rng(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(1207), int = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), pick = <T>(xs: T[]) => xs[int(0, xs.length - 1)];
const FONTS = [StandardFonts.Helvetica, StandardFonts.TimesRoman, StandardFonts.Courier];
const KEEP = 'Keepsake';

type Box = { x: number; y: number; w: number; h: number };
async function make(i: number) {
  const secret = pick(['Jane Roe', 'ACCT-7731-0042', 'Project Falcon', 'S1N 4B7', 'Zeltrax']) + (i % 3 ? '' : ` ${int(100, 999)}`);
  const doc = await PDFDocument.create(), marks = new Map<number, Box[]>();
  for (let p = 0; p < int(1, 3); p++) {
    const page = doc.addPage([612, 792]), font = await doc.embedFont(pick(FONTS)), boxes: Box[] = [];
    let y = 740;
    for (let l = 0; l < int(3, 8); l++) {
      const size = int(8, 20), before = `${KEEP} line ${l} `, hasSecret = l < int(1, 3);
      page.drawText(before, { x: 40, y, size, font });
      if (hasSecret) {
        const x = 40 + font.widthOfTextAtSize(before, size), w = font.widthOfTextAtSize(secret, size);
        page.drawText(secret, { x, y, size, font });
        page.drawText(' after', { x: x + w, y, size, font });
        boxes.push({ x: x - 0.5, y: y - size * 0.3, w: w + 1, h: size * 1.3 });
      }
      y -= size * 2.2;
    }
    marks.set(p, boxes);
  }
  /* the secret also in the file's properties, a bookmark and a comment (every other file) */
  if (i % 2) {
    doc.setTitle(`Notes on ${secret}`); doc.setSubject(secret); doc.setKeywords([secret]);
    const ctx = doc.context, outlines = ctx.register(ctx.obj({ Type: 'Outlines' }));
    const item = ctx.register(ctx.obj({ Title: PDFHexString.fromText(`About ${secret}`), Parent: outlines, Dest: [doc.getPage(0).ref, PDFName.of('Fit')] }));
    ctx.lookup(outlines, PDFDict).set(PDFName.of('First'), item);
    doc.catalog.set(PDFName.of('Outlines'), outlines);
    doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of(`see ${secret}`) }))]));
  }
  return { bytes: await doc.save(), secret, marks };
}

/* what redact() does to remove the words (src/secure/redact.ts): the page's own text, then everywhere else */
async function remove(bytes: Uint8Array, marks: Map<number, Box[]>, secret: string) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let unfollowed = 0;
  for (const [i, boxes] of marks) {
    const page = doc.getPage(i), res = redactPageText(doc, page, boxes);
    if (!res) { unfollowed++; continue; }
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(res.content)));
  }
  blankElsewhere(doc, [secret.toLowerCase()] as never);
  /* (the page's old content, no longer used, is taken out of the file, as redact() does) */
  collectGarbage(doc);
  return { out: await doc.save(), unfollowed };
}

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const hex = (s: string) => [...s].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
async function engineText(bytes: Uint8Array, n: number, key: string) {
  const all: string[] = [];
  for (let p = 0; p < n; p++) all.push((await readPage({ id: p, key, bytes, page: p })).page?.chars.map(c => String.fromCodePoint(c.u)).join('') ?? '');
  await closeFile(key);
  return all;
}
function streamsOf(doc: PDFDocument): string[] {
  const out: string[] = [];
  for (const [, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) { try { out.push(Buffer.from(decodePDFRawStream(o).decode()).toString('latin1')); } catch { out.push(Buffer.from(o.contents).toString('latin1')); } }
  return out;
}
function elsewhere(doc: PDFDocument): string {
  const parts = [doc.getTitle(), doc.getSubject(), doc.getKeywords()].map(x => x ?? '');
  for (const [, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFDict) for (const k of ['Title', 'Contents', 'Alt', 'ActualText']) {
    const v = o.get(PDFName.of(k));
    if (v instanceof PDFString || v instanceof PDFHexString) parts.push(v.decodeText());
  }
  return parts.join(' ');
}

it('redacted words are found by no route, and the rest is kept, on 60 generated PDFs', async () => {
  const fails: Record<string, string[]> = { 'engine text': [], 'streams and bytes': [], 'properties, bookmarks, comments': [], 'words kept': [], 'opens, same pages': [] };
  let pages = 0, unfollowed = 0;
  /* a control: before redacting, the same checks find the secret (so a pass means it is gone, not that the checks are blind) */
  {
    const c = await make(999), d = await PDFDocument.load(c.bytes);
    expect(flat((await engineText(c.bytes, c.marks.size, 'control')).join(''))).toContain(flat(c.secret));
    expect([Buffer.from(c.bytes).toString('latin1'), ...streamsOf(d)].join('\n').toLowerCase()).toMatch(new RegExp(`${c.secret.toLowerCase()}|${hex(c.secret)}`));
    expect(elsewhere(d).toLowerCase()).toContain(c.secret.toLowerCase());
  }
  for (let i = 0; i < 60; i++) {
    const { bytes, secret, marks } = await make(i);
    const r = await remove(bytes, marks, secret);
    unfollowed += r.unfollowed;
    const n = marks.size; pages += n;
    const doc = await PDFDocument.load(r.out, { updateMetadata: false }).catch(() => null);
    if (!doc || doc.getPageCount() !== n) { fails['opens, same pages'].push(`file ${i}`); continue; }
    /* 1. the engine's own reading, and half a secret too (the first and the last half) */
    const text = await engineText(r.out, n, `q${i}`), s = flat(secret), halves = [s.slice(0, Math.ceil(s.length / 2)), s.slice(Math.floor(s.length / 2))].filter(h => h.length >= 4);
    if (text.some(t => flat(t).includes(s) || halves.some(h => flat(t).includes(h)))) fails['engine text'].push(`file ${i}: ${secret}`);
    /* 2. every stream decoded, and the bytes: as text, and as the hex pdf-lib writes for these fonts */
    const raw = Buffer.from(r.out).toString('latin1'), hay = [raw, ...streamsOf(doc)].join('\n').toLowerCase();
    if (hay.includes(secret.toLowerCase()) || hay.includes(hex(secret))) fails['streams and bytes'].push(`file ${i}: ${secret}`);
    /* 3. properties, bookmarks, comments */
    if (elsewhere(doc).toLowerCase().includes(secret.toLowerCase())) fails['properties, bookmarks, comments'].push(`file ${i}: ${secret}`);
    /* the words around the marks still read, on every page */
    if (!text.every(t => flat(t).includes(flat(KEEP)) && flat(t).includes('after'))) fails['words kept'].push(`file ${i}`);
  }
  const report = { at: new Date().toISOString(), documents: 60, pages, unfollowed, checks: Object.entries(fails).map(([check, f]) => ({ check, failed: f.slice(0, 10), count: f.length })) };
  process.stderr.write(`\nQualification, redaction: 60 PDFs, ${pages} pages${unfollowed ? `, ${unfollowed} page(s) the text step could not follow (PDFium's turn in the app)` : ''}\n${report.checks.map(c => `  ${c.check.padEnd(32)} ${c.count ? `× ${c.count}: ${c.failed.slice(0, 3).join('; ')}` : 'passed'}`).join('\n')}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-redact.json', `${JSON.stringify(report, null, 2)}\n`);
  for (const c of report.checks) expect(c.failed, c.check).toEqual([]);
  expect(unfollowed).toBe(0);
}, 180_000);
