/* PDFs locked for certificate holders, made by another program (tests/fixtures/cert-locked/README.txt), opened with the
   holder's own certificate file. What comes out is read with PDFium, not with the code that unlocked it. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import forge from 'node-forge';
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFString } from 'pdf-lib';
import { certLocked, openWithCertificate } from '../src/secure/cert-unlock';
import { nodeRenderer } from './helpers/node-pdfium';

const read = (p: string) => new Uint8Array(readFileSync(p));
const fx = (n: string) => read(`tests/fixtures/cert-locked/${n}.pdf`);
const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1'), raw = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
const mine = read('tests/fixtures/sign/signer-aes.p12'), other = read('tests/fixtures/cert-locked/other.p12'), ec = read('tests/fixtures/sign/signer-ec.p12');
const PW = 'test-only', N = PDFName.of, SLOW = 120_000;
const open = (n: string, p12 = mine) => openWithCertificate(fx(n), p12, PW);

type Run = { text: string };
type Engine = { getPageTextRuns(d: unknown, p: unknown): { toPromise(): Promise<{ runs: Run[] }> } };
type Pages = { pages: unknown[] };
const R = nodeRenderer() as unknown as { withDoc<T>(b: Uint8Array, f: (e: Engine, d: Pages) => Promise<T>): Promise<T>; pixels(e: Engine, d: Pages, i: number, s: number): Promise<{ data: Uint8ClampedArray }> };
/** Each page's words, and how many dots of page 1 are not white, as PDFium sees them. */
const seen = (b: Uint8Array) => R.withDoc(b, async (e, d) => {
  const words: string[] = [];
  for (const p of d.pages) words.push((await e.getPageTextRuns(d, p).toPromise()).runs.map(r => r.text).join(' '));
  const { data } = await R.pixels(e, d, 0, 1);
  let ink = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 128) ink++;
  return { words, ink };
});
const text = (o: unknown) => (o as PDFString | PDFHexString).asBytes();
const attached = (d: PDFDocument) => d.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(N('Type')) === N('EmbeddedFile')).map(o => latin(o.contents));

const OPEN = ['rc4-40-s4', 'rc4-128-s4', 'rc4-128', 'rc4-128-packed', 'aes128', 'aes128-packed', 'aes256', 'aes256-packed', 'aes128-open-metadata-packed', 'aes256-open-metadata', 'aes256-no-changes',
  'aes256-three-readers', 'aes256-two-envelopes', 'attachment-only', 'envelope-3des', 'envelope-aes128-stream', 'envelope-aes192'];

describe('a PDF locked for certificate holders', () => {
  it.each(OPEN)('%s opens with its holder\'s certificate file', async name => {
    expect(await certLocked(fx(name))).toBe(true);
    const out = await open(name);
    expect(latin(out.bytes)).not.toMatch(/\/Encrypt\b|\/Crypt\b|PubSec/);
    expect(await certLocked(out.bytes)).toBe(false);
    const { words, ink } = await seen(out.bytes);
    expect(words).toHaveLength(2);
    expect(words[0]).toContain('Garden plan page 1'); expect(words[1]).toContain('Garden plan page 2'); expect(words[1]).toContain('Row 74: seeds, water and light');
    expect(ink).toBeGreaterThan(100);

    const d = await PDFDocument.load(out.bytes, { updateMetadata: false });
    expect(d.isEncrypted).toBe(false);
    expect(latin(text(d.catalog.lookup(N('TestNote'))))).toBe('a(b)\\c\r\nd\xe9');
    expect((d.catalog.lookup(N('TestText')) as PDFString).decodeText()).toBe('Garden plan (draft)');
    if (/packed|two-envelopes/.test(name)) expect(((d.catalog.lookup(N('TestPacked')) as PDFDict).lookup(N('Note')) as PDFString).decodeText()).toBe('Packed note');
    expect(attached(d)).toEqual(['Seed list: beans, peas']);
    const meta = d.catalog.lookup(N('Metadata'));
    if (/metadata/.test(name)) expect(meta).toBeInstanceOf(PDFRawStream);
    if (meta instanceof PDFRawStream) expect(latin(meta.contents)).toContain('Garden plan');
    else expect(d.getTitle()).toBe('Garden plan');
  }, SLOW);

  it('says what the author allows this person, highest byte first', async () => {
    const all = (await open('aes128')).permissions!, limited = (await open('aes256-no-changes')).permissions!;
    expect([all & 8, all & 2, all & 4]).toEqual([8, 2, 4]);
    expect([limited & 8, limited & 2, limited & 4, limited & 16]).toEqual([0, 0, 4, 16]);
    expect(limited >>> 16).toBe(0xffff);
    expect((await open('aes256-two-envelopes')).permissions! & 8).toBe(0);
    expect((await open('aes256-two-envelopes', other)).permissions! & 8).toBe(8);
    expect((await open('attachment-only')).permissions).toBeNull();
  }, SLOW);

  it('opens for the second person of several', async () => {
    for (const n of ['aes256-three-readers', 'aes256-two-envelopes']) expect((await seen((await open(n, other)).bytes)).words[0]).toContain('Garden plan page 1');
  }, SLOW);

  it('is refused in plain words, each case its own', async () => {
    const says = (code: string, message: RegExp) => expect.objectContaining({ code, message: expect.stringMatching(message) });
    await expect(open('aes256', other)).rejects.toEqual(says('not-recipient', /not locked for this certificate/));
    await expect(openWithCertificate(fx('aes256'), mine, 'wrong')).rejects.toEqual(says('certificate-file', /password is wrong/));
    await expect(openWithCertificate(fx('aes256'), raw('not a certificate'), PW)).rejects.toEqual(says('certificate-file', /certificate file/));
    await expect(open('aes256-three-readers', ec)).rejects.toEqual(says('certificate-file', /elliptic-curve key. PDFBrick can open/));
    await expect(open('aesgcm')).rejects.toEqual(says('unsupported', /AESV4/));
    await expect(open('aes256-oaep')).rejects.toEqual(says('unsupported', /cannot open yet/));
    await expect(open('envelope-camellia')).rejects.toEqual(says('unsupported', /cannot open yet/));
  }, SLOW);

  it('a publisher\'s DRM, a password lock and a plain file are not this lock', async () => {
    const drm = raw(latin(fx('aes256')).replace('/Adobe.PubSec', '/Some.Handler'));
    const plain = (await open('aes256')).bytes;
    for (const b of [drm, plain, read('tests/fixtures/damaged/08-password-open-qa1234.pdf')]) {
      expect(await certLocked(b)).toBe(false);
      await expect(openWithCertificate(b, mine, PW)).rejects.toMatchObject({ code: 'not-certificate-lock' });
    }
    expect(await certLocked(raw('Adobe.PubSec, but not a PDF'))).toBe(false);
  }, SLOW);

  it('a length written elsewhere, a wrong ending and a signature\'s own bytes', async () => {
    /* The lock is pyHanko's; these odd parts are added here, locked with the same key found from the envelope. */
    const src = fx('aes256'), key = keyOf(src);
    const lockIt = (plain: string, pad: string, last?: number) => {
      for (;;) {
        const iv = forge.random.getBytesSync(16), c = forge.cipher.createCipher('AES-CBC', key);
        c.start({ iv }); c.update(forge.util.createBuffer(plain + pad)); (c.finish as (pad: () => boolean) => boolean)(() => true);
        const out = iv + c.output.getBytes();
        if (last === undefined || out.charCodeAt(out.length - 1) === last) return out;
      }
    };
    const long = 'Long line. '.repeat(400).slice(0, 4096), short = 'Short piece text';
    const cut = lockIt(long, '\x10'.repeat(16), 10), bad = lockIt(long, ''), badShort = lockIt(short, '');
    const note = Buffer.from(lockIt('Signed note', '\x05'.repeat(5)), 'latin1').toString('hex');
    const more = `900 0 obj\n<< /Length 901 0 R >>\nstream\n${cut}\nendstream\nendobj\n901 0 obj\n${cut.length}\nendobj\n902 0 obj\n<< /Length ${bad.length} >>\nstream\n${bad}\nendstream\nendobj\n`
      + `903 0 obj\n<< /Length ${badShort.length} >>\nstream\n${badShort}\nendstream\nendobj\n904 0 obj\n<< /Type /Sig /ByteRange [0 1 2 3] /Contents <30820102> /Reason <${note}> >>\nendobj\n905 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n`;
    const s = latin(src), at = s.lastIndexOf('xref\n', s.lastIndexOf('trailer'));
    const d = await PDFDocument.load((await openWithCertificate(raw(s.slice(0, at) + more + s.slice(at)), mine, PW)).bytes);
    const stream = (n: number) => latin((d.context.lookup(PDFRef.of(n)) as PDFRawStream).contents);
    expect(stream(900)).toBe(long); expect(stream(902)).toBe(long); expect(stream(903)).toBe(short); expect(stream(905)).toBe('');
    const sig = d.context.lookup(PDFRef.of(904)) as PDFDict;
    expect((sig.lookup(N('Contents')) as PDFHexString).asString()).toBe('30820102');
    expect(latin(text(sig.lookup(N('Reason'))))).toBe('Signed note');
  }, SLOW);
});

/** The key of a one-envelope AES-256 file, worked out with forge alone. */
function keyOf(b: Uint8Array): string {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(latin(mine)), PW), bag = forge.pki.oids.pkcs8ShroudedKeyBag;
  const der = /\/Recipients\s*\[\s*<([0-9a-fA-F]+)>/.exec(latin(b))![1], bytes = forge.util.hexToBytes(der);
  const m = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(bytes)) as unknown as { recipients: unknown[]; content: { getBytes(): string }; decrypt(r: unknown, k: unknown): void };
  m.decrypt(m.recipients[0], p12.getBags({ bagType: bag })[bag]![0].key);
  return forge.md.sha256.create().update(m.content.getBytes().slice(0, 20) + bytes).digest().getBytes();
}
