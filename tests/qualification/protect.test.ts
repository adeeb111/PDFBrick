// Qualification, Add password (PES-2.0, phase 1): the file is encrypted with the same PDFium call the tool makes
// (EPDF_SetEncryption, then saved as a copy), and the result is checked on its own:
//   - it does not open with no password, nor with a wrong one (PDFium says: password needed);
//   - it opens with the open password and with the permissions password, every page there and its words the same;
//   - the limits chosen are the limits it reports when opened with the open password;
//   - it is AES (not RC4), and none of its words can be read in its bytes;
//   - passwords in Bengali, Chinese and with accents work, up to 127 bytes;
//   - the file it was made from is not changed.
// 40 PDFs from a fixed seed. QUAL_REPORT=1 writes tests/qualification/report-protect.json.
import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFNumber, StandardFonts } from 'pdf-lib';

vi.mock('../../src/app/state', () => ({ renderer: {} }));
const { useWasm, pdfium } = await import('../../src/engine/text-read');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

function rng(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(4242), int = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), pick = <T>(xs: T[]) => xs[int(0, xs.length - 1)];
/* PDF permission bits (PDF 32000, table 22), as the tool sets them */
const PRINT = 1 << 2, MODIFY = 1 << 3, COPY = 1 << 4, ANNOT = 1 << 5, FORMS = 1 << 8, ACCESS = 1 << 9, ASSEMBLE = 1 << 10, PRINT_HQ = 1 << 11;
const PASSWORDS = ['Correct-Horse-9', 'pässwörd-éèê', 'গোপন-পাসওয়ার্ড', '秘密密码测试', 'x'.repeat(127), 'ক'.repeat(42)];

type M = Awaited<ReturnType<typeof pdfium>>;
const P = (m: M) => m.pdfium as unknown as { wasmExports: { malloc(n: number): number; free(p: number): void }; HEAPU8: Uint8Array; getValue(p: number, t: string): number };
function open(m: M, bytes: Uint8Array, pw: string): { doc: number; ptr: number; err: number } {
  const ptr = P(m).wasmExports.malloc(bytes.length);
  P(m).HEAPU8.set(bytes, ptr);
  const doc = m.FPDF_LoadMemDocument(ptr, bytes.length, pw) as number;
  return { doc, ptr, err: doc ? 0 : (m.FPDF_GetLastError() as number) };
}
const close = (m: M, o: { doc: number; ptr: number }) => { if (o.doc) m.FPDF_CloseDocument(o.doc); P(m).wasmExports.free(o.ptr); };
function save(m: M, doc: number): Uint8Array {
  const w = m.PDFiumExt_OpenFileWriter() as number;
  m.PDFiumExt_SaveAsCopy(doc, w);
  const n = m.PDFiumExt_GetFileWriterSize(w) as number, at = P(m).wasmExports.malloc(n);
  m.PDFiumExt_GetFileWriterData(w, at, n);
  const out = P(m).HEAPU8.slice(at, at + n);
  P(m).wasmExports.free(at); m.PDFiumExt_CloseFileWriter(w);
  return out;
}
function words(m: M, doc: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < (m.FPDF_GetPageCount(doc) as number); i++) {
    const page = m.FPDF_LoadPage(doc, i) as number, text = m.FPDFText_LoadPage(page) as number, n = m.FPDFText_CountChars(text) as number;
    let s = '';
    for (let k = 0; k < n; k++) s += String.fromCodePoint(m.FPDFText_GetUnicode(text, k) as number);
    out.push(s.replace(/\s+/g, ''));
    m.FPDFText_ClosePage(text); m.FPDF_ClosePage(page);
  }
  return out;
}

it('a protected copy opens only with its passwords, keeps every page, and hides its words, on 40 generated PDFs', async () => {
  const m = await pdfium();
  const fails: Record<string, string[]> = { 'no or wrong password refused': [], 'opens with its passwords': [], 'pages and words kept': [], 'limits as chosen': [], 'AES, words unreadable in the bytes': [], 'original unchanged': [] };
  const kinds = new Map<string, number>();
  for (let i = 0; i < 40; i++) {
    /* a PDF with a word that can be looked for in the bytes */
    const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica), mark = `Qsecret${i}word`;
    for (let p = 0; p < int(1, 5); p++) d.addPage([612, 792]).drawText(`${mark} page ${p + 1}`, { x: 40, y: 700, size: 14, font });
    const bytes = await d.save({ useObjectStreams: false }), before = bytes.slice();
    const user = pick(PASSWORDS), owner = R() < 0.5 ? `${pick(PASSWORDS).slice(0, 40)}-own` : user;
    const allow = { print: R() < 0.5, copy: R() < 0.5, edit: R() < 0.5 };
    let flags = ACCESS;
    if (allow.print) flags |= PRINT | PRINT_HQ;
    if (allow.copy) flags |= COPY;
    if (allow.edit) flags |= MODIFY | ANNOT | FORMS | ASSEMBLE;
    const plain = open(m, bytes, ''), want = words(m, plain.doc);
    const ok = m.EPDF_SetEncryption(plain.doc, user, owner, flags);
    const out = ok ? save(m, plain.doc) : new Uint8Array();
    close(m, plain);
    if (!ok || !out.length) { fails['opens with its passwords'].push(`file ${i}: encryption failed`); continue; }

    /* refused without the password, and with a wrong one (error 4: password) */
    for (const pw of ['', 'wrong-password', user.slice(0, -1)]) {
      const o = open(m, out, pw);
      if (o.doc || o.err !== 4) fails['no or wrong password refused'].push(`file ${i}: "${pw.slice(0, 12)}" ${o.doc ? 'opened' : `error ${o.err}`}`);
      close(m, o);
    }
    /* opens with each real password; every page, the same words; the limits as chosen with the open password */
    for (const pw of new Set([user, owner])) {
      const o = open(m, out, pw);
      if (!o.doc) { fails['opens with its passwords'].push(`file ${i}: ${pw === user ? 'open' : 'permissions'} password refused (error ${o.err})`); close(m, o); continue; }
      if (JSON.stringify(words(m, o.doc)) !== JSON.stringify(want)) fails['pages and words kept'].push(`file ${i}`);
      if (pw === user && owner !== user) {
        const perms = (m.FPDF_GetDocPermissions(o.doc) as number) >>> 0, has = (b: number) => (perms & b) !== 0;
        if (has(PRINT) !== allow.print || has(COPY) !== allow.copy || has(MODIFY) !== allow.edit) fails['limits as chosen'].push(`file ${i}: ${JSON.stringify(allow)} → ${perms.toString(2)}`);
      }
      close(m, o);
    }
    /* AES, and the word not in the bytes */
    const shut = await PDFDocument.load(out, { ignoreEncryption: true }), enc = shut.context.lookup(shut.context.trailerInfo.Encrypt, PDFDict);
    const v = (enc?.get(PDFName.of('V')) as PDFNumber | undefined)?.asNumber(), r = (enc?.get(PDFName.of('R')) as PDFNumber | undefined)?.asNumber();
    const cf = enc?.lookup(PDFName.of('CF'), PDFDict), cfm = cf ? [...cf.entries()].map(([, x]) => String((x as PDFDict).get(PDFName.of('CFM')))) : [];
    kinds.set(`V${v} R${r} ${cfm.join(',')}`, (kinds.get(`V${v} R${r} ${cfm.join(',')}`) ?? 0) + 1);
    const aes = (v === 4 || v === 5) && cfm.some(x => /AESV[23]/.test(x));
    if (!aes || Buffer.from(out).toString('latin1').includes(mark)) fails['AES, words unreadable in the bytes'].push(`file ${i}: V${v} R${r} ${cfm.join(',')}`);
    if (Buffer.compare(Buffer.from(bytes), Buffer.from(before)) !== 0) fails['original unchanged'].push(`file ${i}`);
  }
  const report = { at: new Date().toISOString(), documents: 40, encryption: Object.fromEntries(kinds), checks: Object.entries(fails).map(([check, f]) => ({ check, count: f.length, failed: f.slice(0, 10) })) };
  process.stderr.write(`\nQualification, Add password: 40 PDFs, encryption ${[...kinds].map(([k, n]) => `${k} ×${n}`).join('; ')}\n${report.checks.map(c => `  ${c.check.padEnd(36)} ${c.count ? `× ${c.count}: ${c.failed.slice(0, 3).join('; ')}` : 'passed'}`).join('\n')}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-protect.json', `${JSON.stringify(report, null, 2)}\n`);
  for (const c of report.checks) expect(c.failed, c.check).toEqual([]);
}, 180_000);
