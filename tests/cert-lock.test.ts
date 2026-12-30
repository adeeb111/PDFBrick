/* A PDF locked for certain people's certificates opens with theirs, and with nobody else's. (That another program opens
   it too was checked by hand with pyHanko; it is not part of the tests, which need nothing installed.) */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import forge from 'node-forge';
import { PDFDict, PDFDocument, PDFHexString, PDFInvalidObject, PDFName, PDFRawStream, PDFString, StandardFonts } from 'pdf-lib';
import { lockAgain, lockForCertificates, recipientOf } from '../src/secure/cert-lock';
import { certLocked, openWithCertificate } from '../src/secure/cert-unlock';
import { nodeRenderer } from './helpers/node-pdfium';

const read = (p: string) => new Uint8Array(readFileSync(p)), latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const crt = read('tests/fixtures/sign/signer.crt'), ec = read('tests/fixtures/sign/ec.crt');
const mine = read('tests/fixtures/sign/signer-aes.p12'), other = read('tests/fixtures/cert-locked/other.p12');
let done = 0;
const PW = 'test-only', N = PDFName.of, SLOW = 120_000;
/** The second person's certificate, as a DER file (.cer). */
const otherCer = (() => {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(latin(other)), PW), bag = forge.pki.oids.certBag;
  return new Uint8Array(Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(p12.getBags({ bagType: bag })[bag]![0].cert!)).getBytes(), 'latin1'));
})();
async function plan(packed: boolean) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const i of [1, 2]) d.addPage([595, 842]).drawText(`Garden plan page ${i}`, { x: 60, y: 760, size: 18, font: f });
  d.setTitle('Garden plan (draft)');
  d.catalog.set(N('TestNote'), PDFString.of('a\\(b\\)\\\\c\\r\\351'));
  d.catalog.set(N('TestSig'), d.context.register(d.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Contents: PDFHexString.of('30820102'), Reason: PDFString.of('Agreed') })));
  await d.attach(new TextEncoder().encode('Seed list: beans, peas'), 'seeds.txt', { mimeType: 'text/plain' });
  return d.save({ useObjectStreams: packed });
}
type Engine = { getPageTextRuns(d: unknown, p: unknown): { toPromise(): Promise<{ runs: { text: string }[] }> } };
const R = nodeRenderer() as unknown as { withDoc<T>(b: Uint8Array, f: (e: Engine, d: { pages: unknown[] }) => Promise<T>): Promise<T> };
const words = (b: Uint8Array) => R.withDoc(b, async (e, d) => { const out: string[] = []; for (const p of d.pages) out.push((await e.getPageTextRuns(d, p).toPromise()).runs.map(r => r.text).join(' ')); return out; });

describe('locking a PDF for certificates', () => {
  it.each([true, false])('opens for each person it was made for, and hides everything else (packed: %s)', async packed => {
    const locked = await lockForCertificates(await plan(packed), [crt, otherCer, crt], -1), s = latin(locked);
    expect(await certLocked(locked)).toBe(true);
    expect(s).toMatch(/\/SubFilter \/adbe\.pkcs7\.s5/); expect(s).toMatch(/\/CFM \/AESV3/);
    expect(s).not.toMatch(/Garden|seeds\.txt|Seed list|Agreed/);
    expect(s).toContain('<30820102>');
    for (const p12 of [mine, other]) {
      const out = await openWithCertificate(locked, p12, PW), d = await PDFDocument.load(out.bytes, { updateMetadata: false });
      expect(out.permissions).toBe(-1);
      expect(await words(out.bytes)).toEqual([expect.stringContaining('Garden plan page 1'), expect.stringContaining('Garden plan page 2')]);
      expect(d.getTitle()).toBe('Garden plan (draft)');
      expect(latin((d.catalog.lookup(N('TestNote')) as PDFHexString).asBytes())).toBe('a(b)\\c\r\xe9');
      expect(((d.catalog.lookup(N('TestSig')) as PDFDict).lookup(N('Reason')) as PDFHexString).decodeText()).toBe('Agreed');
      expect(d.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFRawStream && o.dict.get(N('Type')) === N('EmbeddedFile'))).toBe(true);
    }
  }, SLOW);

  it('a changed copy is locked again for the same people, whoever of them made it, whatever the old lock was', async () => {
    const locked = await lockForCertificates(await plan(true), [crt, otherCer], 4 | 16), first = await openWithCertificate(locked, mine, PW);
    const d = await PDFDocument.load(first.bytes); d.addPage([100, 100]); const again = await lockAgain(await d.save(), first.lock!);
    expect(latin(again)).not.toMatch(/Garden|seeds\.txt/);
    for (const p12 of [mine, other]) { const o = await openWithCertificate(again, p12, PW); expect((await PDFDocument.load(o.bytes)).getPageCount()).toBe(3); expect(o.permissions! & 0x0f3e).toBe(4 | 16); }
    for (const f of readdirSync('tests/fixtures/cert-locked').filter(f => /\.pdf$/.test(f))) {
      const was = await openWithCertificate(read(`tests/fixtures/cert-locked/${f}`), mine, PW).catch(() => null); if (!was?.lock) continue;
      const o = await openWithCertificate(await lockAgain(was.bytes, was.lock), mine, PW); expect(o.permissions, f).toBe(was.permissions); expect(await words(o.bytes), f).toEqual(await words(was.bytes)); done++;
    }
    expect(done).toBeGreaterThan(1);
  }, SLOW);

  it('nobody else opens it, and the permissions are kept', async () => {
    const locked = await lockForCertificates(await plan(true), [otherCer], 4 | 16);
    await expect(openWithCertificate(locked, mine, PW)).rejects.toMatchObject({ code: 'not-recipient' });
    const p = (await openWithCertificate(locked, other, PW)).permissions!;
    expect(p & 0x0f3e).toBe(4 | 16);
    expect(p | 0x0f3e).toBe(-1);
  }, SLOW);

  it('a certificate it cannot use is refused in plain words', async () => {
    const pdf = await plan(false);
    await expect(lockForCertificates(pdf, [], -1)).rejects.toThrow(/at least one certificate/);
    await expect(lockForCertificates(pdf, [crt, ec], -1)).rejects.toThrow(/does not have an RSA key/);
    for (const not of [mine, new Uint8Array([1, 2, 3]), new TextEncoder().encode('hello')]) await expect(lockForCertificates(pdf, [not], -1)).rejects.toThrow(/not a certificate file/);
    expect(() => recipientOf(crt, new Date('2999-01-01'))).toThrow(/Test Signer expired on \d{4}-/);
    expect(() => recipientOf(crt, new Date('2001-01-01'))).toThrow(/not valid until/);
    expect(recipientOf(otherCer).subject).toBe('Second Reader');
  }, SLOW);

  it('takes the person out of a file with several certificates, whatever their order, and out of a .p7b', async () => {
    const pair = () => forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 }), office = pair(), her = pair();
    const cert = (name: string, by: string, key: forge.pki.rsa.KeyPair, n: string) => { const c = forge.pki.createCertificate(); c.publicKey = key.publicKey; c.serialNumber = n; c.validity.notBefore = new Date('2020-01-01'); c.validity.notAfter = new Date('2090-01-01'); c.setSubject([{ name: 'commonName', value: name }]); c.setIssuer([{ name: 'commonName', value: by }]); c.sign(office.privateKey, forge.md.sha256.create()); return c; };
    const ca = cert('Example office', 'Example office', office, '01'), she = cert('Reader', 'Example office', her, '02'), pem = (c: forge.pki.Certificate) => forge.pki.certificateToPem(c), bytes = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
    for (const file of [pem(ca) + pem(she), pem(she) + pem(ca)]) expect(recipientOf(bytes(file)).subject).toBe('Reader');
    const p7 = forge.pkcs7.createSignedData(); p7.addCertificate(ca); p7.addCertificate(she);
    expect(recipientOf(bytes(forge.pkcs7.messageToPem(p7))).subject).toBe('Reader');
    expect(recipientOf(bytes(forge.asn1.toDer(p7.toAsn1()).getBytes())).subject).toBe('Reader');
    /* a file with two keys: whichever of them the document was locked for opens it */
    const a = forge.pkcs12.toPkcs12Asn1(office.privateKey, ca, PW), b = forge.pkcs12.toPkcs12Asn1(her.privateKey, she, PW);
    const { readIdentities } = await import('../src/secure/certs');
    expect([a, b].map(x => readIdentities(bytes(forge.asn1.toDer(x).getBytes()), PW).map(i => i.info.subject))).toEqual([['Example office'], ['Reader']]);
  }, SLOW);

  it('many short pieces come back as they were, and a part that cannot be read stops the lock', async () => {
    const d = await PDFDocument.create(); d.addPage([200, 200]);
    const said = Array.from({ length: 3000 }, (_, i) => 'x'.repeat(i % 40) + i); d.catalog.set(N('Many'), d.context.obj(said.map(s => PDFString.of(s))));
    const back = await PDFDocument.load((await openWithCertificate(await lockForCertificates(await d.save(), [crt], -1), mine, PW)).bytes);
    expect((back.catalog.lookup(N('Many')) as unknown as { asArray(): PDFHexString[] }).asArray().map(s => latin(s.asBytes()))).toEqual(said);
    d.context.register(PDFInvalidObject.of(new TextEncoder().encode('<< /Secret (left open')));
    await expect(lockForCertificates(await d.save({ useObjectStreams: false }), [crt], -1)).rejects.toThrow(/damaged/);
  }, SLOW);

  it('a locked or damaged document is refused', async () => {
    await expect(lockForCertificates(read('tests/fixtures/cert-locked/aes256.pdf'), [crt], -1)).rejects.toThrow(/locked already/);
    await expect(lockForCertificates(read('tests/fixtures/damaged/08-password-open-qa1234.pdf'), [crt], -1)).rejects.toThrow(/locked already/);
    await expect(lockForCertificates(new TextEncoder().encode('no pdf'), [crt], -1)).rejects.toThrow(/damaged/);
  }, SLOW);
});

it('a text kept as an object of its own is locked too, and reads the same again; a signature\u2019s own bytes are left as they are', async () => {
  const d = await PDFDocument.load(await plan(false)), c = d.context;
  d.catalog.set(N('Apart'), c.register(PDFString.of('Plot number seven')));
  d.catalog.set(N('ApartSig'), c.register(c.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Contents: c.register(PDFHexString.of('30820199')) })));
  const locked = await lockForCertificates(await d.save({ useObjectStreams: false }), [crt], -1), s = latin(locked);
  expect(s).not.toMatch(/Plot number seven/); expect(s).toContain('<30820199>');
  const o = await PDFDocument.load((await openWithCertificate(locked, mine, PW)).bytes, { updateMetadata: false });
  expect((o.catalog.lookup(N('Apart')) as PDFHexString).decodeText()).toBe('Plot number seven');
  expect(latin((o.catalog.lookup(N('ApartSig'), PDFDict).lookup(N('Contents')) as PDFHexString).asBytes())).toBe('0\x82\x01\x99');
}, SLOW);
