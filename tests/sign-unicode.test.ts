// @vitest-environment happy-dom
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

it('the signature box shows a reason in any language, and the signature still checks out', async () => {
  const { readIdentity } = await import('../src/secure/certs');
  const { signPdf, checkSignatures } = await import('../src/secure/sign-pdf');
  const d = await PDFDocument.create(); d.addPage([595, 842]);
  const signed = await signPdf(await d.save({ useObjectStreams: false }), readIdentity(new Uint8Array(fs.readFileSync('tests/fixtures/sign/signer-aes.p12')), 'test-only'), { reason: 'অনুমোদিত', location: 'ঢাকা', visible: 'bottom-right' });
  const fonts = (await PDFDocument.load(signed)).context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('BaseFont')) ?? '') : '')).join(' ');
  expect(fonts).toMatch(/NotoSansBengali/);
  expect((await checkSignatures(signed))[0]).toMatchObject({ digestOk: true, signatureOk: true });
  fs.writeFileSync('/tmp/pdfbrick-signed-bn.pdf', signed);
  try { expect(execFileSync('pdfsig', ['-nocert', '/tmp/pdfbrick-signed-bn.pdf']).toString()).toMatch(/Signature is Valid/); } catch (e) { if (!String(e).includes('ENOENT')) throw e; }
});
