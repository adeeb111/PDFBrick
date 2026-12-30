// @vitest-environment happy-dom
// The 1.4 hunt's findings about signatures, clean copies, limits and what a file still says of a person.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import forge from 'node-forge';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, type PDFContext } from 'pdf-lib';

const io = vi.hoisted(() => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  return { copy: null as null | Record<string, unknown>, shared: 0 };
});
vi.mock('../src/core/recovery', async o => ({ ...await o<object>(), recovery: { get: async () => io.copy, list: async () => [] } }));
vi.mock('../src/app/sign', async o => ({ ...await o<object>(), shareBytes: async () => { io.shared++; return new Uint8Array([9]); } }));

import { checkCms, readIdentity } from '../src/secure/certs';
import { judge } from '../src/secure/sig-words';
import type { SigReport } from '../src/secure/sign-pdf';
import { secureClean, CLEAN_DEFAULTS, cleanInlinePhotos } from '../src/secure/clean';
import { dropPageScripts } from '../src/core/page-scripts';
import { xmpWith } from '../src/tools/edit/metadata';
import { insistTool } from '../src/tools/allowed';
import { forgetRights, setRights, FULL } from '../src/core/rights';
import { checkPdf } from '../src/terminal/check';
import { extract } from '../src/core/ops';
import { nodeRenderer } from './helpers/node-pdfium';

const N = PDFName.of, latin = (b: Uint8Array) => Buffer.from(b).toString('latin1'), bin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
type Ext = Record<string, unknown>;
const person = (name: string, serial: string, ext: Ext[] = [], by?: { name: string; key: forge.pki.rsa.PrivateKey }) => {
  const k = forge.pki.rsa.generateKeyPair(1024), c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = serial; c.validity.notBefore = new Date(Date.now() - 864e5); c.validity.notAfter = new Date(Date.now() + 864e7);
  c.setSubject([{ name: 'commonName', value: name }]); c.setIssuer([{ name: 'commonName', value: by?.name ?? name }]); c.setExtensions(ext); c.sign(by?.key ?? k.privateKey, forge.md.sha256.create());
  return { c, key: k.privateKey };
};
const data = new TextEncoder().encode('signed bytes');
/** Signed with `key`, naming `says` as the signer, with only `holds` in it. */
const cms = (key: forge.pki.rsa.PrivateKey, says: forge.pki.Certificate, holds: forge.pki.Certificate) => {
  const p = forge.pkcs7.createSignedData(); p.content = forge.util.createBuffer(latin(data)); p.addCertificate(holds);
  p.addSigner({ key, certificate: says, digestAlgorithm: forge.pki.oids.sha256, authenticatedAttributes: [{ type: forge.pki.oids.contentType, value: forge.pki.oids.data }, { type: forge.pki.oids.messageDigest }, { type: forge.pki.oids.signingTime, value: new Date() as never }] });
  p.sign({ detached: true }); return bin(forge.asn1.toDer(p.toAsn1()).getBytes());
};
const p12 = (x: { c: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey }) => bin(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(x.key, [x.c], 'made', { algorithm: '3des' })).getBytes());

describe('who signed', () => {
  it('is the one the signature names, not whoever\'s certificate is in it', async () => {
    const ann = person('Ann', '01'), ben = person('Ben', '02');
    const r = await checkCms(cms(ben.key, ann.c, ben.c), [data]);
    expect(r.signer).toBeNull(); expect(r.signatureOk).toBeNull(); expect(r.problem).toMatch(/not in the file/);
    expect((await checkCms(cms(ben.key, ben.c, ben.c), [data])).signer?.subject).toBe('Ben');
  });
  it('a certificate made for something else, or whose issuer is not there, is never simply intact', async () => {
    const top = person('Top', '09'), use = (o: Ext) => [{ name: 'keyUsage', ...o }];
    const locks = person('Locks only', '03', use({ keyEncipherment: true }), { name: 'Top', key: top.key }), signs = person('Signs', '04', use({ digitalSignature: true }), { name: 'Top', key: top.key });
    const of = async (x: typeof locks) => ({ ...await checkCms(cms(x.key, x.c, x.c), [data]), attached: true, changedAfter: false }) as unknown as SigReport;
    const a = judge(await of(locks)), b = judge(await of(signs));
    expect(a.verdict).toBe('warn'); expect(a.meaning).toMatch(/not made for signing/);
    expect(b.result).toBe('Intact, with notes'); expect(b.meaning).toMatch(/its certificate is not in the file/); expect(b.meaning).not.toMatch(/not made for signing/);
    expect(() => readIdentity(p12(locks), 'made')).toThrow(/not made for signing/); expect(readIdentity(p12(signs), 'made').info.subject).toBe('Signs');
  }, 30_000);
});

/** A photo that says where it was taken, as small as the reader of its parts takes it. */
const PHOTO = (() => { const seg = (m: number, b: string) => `\xff${String.fromCharCode(m)}${String.fromCharCode((b.length + 2) >> 8, (b.length + 2) & 255)}${b}`; return `\xff\xd8${seg(0xe1, 'Exif\0\0GPS 45.4 N')}${seg(0xdb, '\0'.repeat(65))}${seg(0xc0, '\x08\0\x01\0\x01\x01\x01\x11\0')}${seg(0xda, '\x01\x01\0\0?\0')}\x12\x34\xff\xd9`; })();
const doc = async (f: (d: PDFDocument, ctx: PDFContext) => void | Promise<void>) => { const d = await PDFDocument.create({ updateMetadata: false }); d.addPage([300, 300]); await f(d, d.context); return d.save({ useObjectStreams: false }); };
const only = { ...CLEAN_DEFAULTS, metadata: false, scripts: false, attachments: false, layers: false, hiddenText: false, pdfbrick: false };
/** Everything in a file, unpacked. */
const all = async (b: Uint8Array) => { const { decodePDFRawStream } = await import('pdf-lib'); const d = await PDFDocument.load(b, { updateMetadata: false }); return d.context.enumerateIndirectObjects().map(([, o]) => { let s = o.toString(); if (o instanceof PDFRawStream) try { s += latin(decodePDFRawStream(o).decode()); } catch { s += latin(o.contents); } return s; }).join('\n'); };

describe('a clean copy', () => {
  it('has no camera details of a photo written inside the page', async () => {
    const page = `q 10 0 0 10 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 /F /DCT /L ${PHOTO.length} ID ${PHOTO} EI Q BT (Hello) Tj ET`, clean = cleanInlinePhotos(page)!;
    expect(clean).not.toContain('GPS'); expect(clean).toMatch(/^q 10 0 0 10 0 0 cm BI .*\/L \d+ ID \xff\xd8/s); expect(clean).toMatch(/\xff\xd9 EI Q BT \(Hello\) Tj ET$/);
    expect(Number(/\/L (\d+)/.exec(clean)![1])).toBe(clean.indexOf(' EI Q') - clean.indexOf(' ID ') - 4); expect(cleanInlinePhotos(clean)).toBeNull();
    const b = await doc((d, ctx) => { d.getPage(0).node.set(N('Contents'), ctx.register(ctx.flateStream(bin(page)))); }), r = await secureClean(b, { ...only, metadata: true });
    expect(await all(b)).toContain('GPS'); expect(await all(r.out)).not.toContain('GPS'); expect(r.removed.join()).toMatch(/Camera details in 1 photo/);
  });
  it('says nothing of who signed, or of a comment\'s subject and number', async () => {
    const b = await doc((d, ctx) => {
      const sig = ctx.register(ctx.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Contents: PDFString.of('certificate of Ann'), Name: PDFString.of('Ann Signer'), Location: PDFString.of('Ottawa') }));
      const field = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('S1'), V: sig, Rect: [0, 0, 0, 0] })), note = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: PDFString.of('Stays'), Subj: PDFString.of('Approved by Ann'), NM: PDFString.of('id-77') }));
      d.getPage(0).node.set(N('Annots'), ctx.obj([field, note])); d.catalog.set(N('AcroForm'), ctx.obj({ Fields: [field], SigFlags: 3 }));
    });
    const r = await secureClean(b, { ...only, metadata: true }), s = await all(r.out);
    for (const x of ['Ann Signer', 'Ottawa', 'certificate of Ann', 'Approved by', 'id-77']) { expect(await all(b)).toContain(x); expect(s).not.toContain(x); }
    expect(s).toContain('Stays'); expect(r.removed.join()).toMatch(/signer.s details in 1 signature/);
    expect((await PDFDocument.load(r.out)).getForm().getFields()).toHaveLength(1);
  });
  it('has no answer in a field with no size, and no comment that is see-through or off the page', async () => {
    const b = await doc((d, ctx) => {
      const f = (name: string, v: string, Rect: number[]) => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of(name), V: PDFString.of(v), Rect })), c = (words: string, Rect: number[], more = {}) => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FreeText', Rect, Contents: PDFString.of(words), ...more }));
      const fields = [f('a', 'NoSize', [0, 0, 0, 0]), f('b', 'FarAway', [900, 900, 950, 950]), f('c', 'SeenAnswer', [10, 10, 90, 30])];
      d.getPage(0).node.set(N('Annots'), ctx.obj([...fields, c('SeeThrough', [10, 50, 90, 70], { CA: 0 }), c('OffPage', [-90, 50, -10, 70]), c('SeenNote', [10, 80, 90, 95])])); d.catalog.set(N('AcroForm'), ctx.obj({ Fields: fields }));
    });
    const r = await secureClean(b, { ...only, hiddenText: true }), s = await all(r.out);
    for (const x of ['NoSize', 'FarAway', 'SeeThrough', 'OffPage']) expect(s).not.toContain(x);
    for (const x of ['SeenAnswer', 'SeenNote']) expect(s).toContain(x);
  });
});

it('a check for personal details looks at photos, parts, comments and signatures too', async () => {
  const say = async (b: Uint8Array) => { const [r] = await checkPdf(b, new Map([['no-metadata', []]]), nodeRenderer() as never) as unknown as Record<string, unknown>[]; return { ok: Object.values(r).includes(true), said: JSON.stringify(r) }; };
  expect((await say(await doc(() => {}))).ok).toBe(true);
  const b = await doc((d, ctx) => {
    ctx.register(ctx.stream(bin(PHOTO), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, Filter: 'DCTDecode' }));
    d.getPage(0).node.set(N('PieceInfo'), ctx.obj({ X: 1 })); d.getPage(0).node.set(N('Annots'), ctx.obj([ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [1, 1, 9, 9], T: PDFString.of('Ann') })]));
  });
  const r = await say(b); expect(r.ok).toBe(false); expect(r.said).toMatch(/1 picture or other part.*1 photo.*1 comment/);
});

it('a script on a link, a comment or a page that closes does not go into another file; a form\'s own do', async () => {
  const js = { S: 'JavaScript', JS: PDFString.of('app.alert(1)') }, b = await doc((d, ctx) => {
    const p = d.getPage(0).node; p.set(N('AA'), ctx.obj({ C: js, O: { S: 'GoTo' } }));
    p.set(N('Annots'), ctx.obj([{ Subtype: 'Link', AA: { E: js, X: { S: 'GoTo' } } }, { Subtype: 'Square', AA: { E: js } }, { Subtype: 'Widget', AA: { K: js } }]));
  });
  const d = await PDFDocument.load(b), p = d.getPage(0).node; expect(dropPageScripts([d.getPage(0)])).toBe(4);
  const an = p.lookup(N('Annots'), PDFArray), aa = (i: number) => an.lookup(i, PDFDict).lookup(N('AA'));
  expect(p.has(N('AA'))).toBe(false); expect((aa(0) as PDFDict).keys().map(String)).toEqual(['/X']); expect(aa(1)).toBeUndefined(); expect(aa(2)).toBeInstanceOf(PDFDict);
});

describe('XMP that calls a namespace something else', () => {
  const x = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:q="http://ns.adobe.com/pdf/1.3/" xmlns:z="http://other.example/" q:Producer="Old"><d:creator><rdf:Seq><rdf:li>Secret Name</rdf:li></rdf:Seq></d:creator><z:creator>Theirs</z:creator></rdf:Description></rdf:RDF></x:xmpmeta>';
  it('loses the name, and gets a new value under the name it uses', () => {
    const gone = xmpWith(x, { author: '', producer: 'New' }); expect(gone).not.toContain('Secret Name'); expect(gone).toContain('<z:creator>Theirs'); expect(gone).toContain('q:Producer="New"');
    expect(xmpWith(x, { author: 'Ben' })).toMatch(/<d:creator><rdf:Seq><rdf:li>Ben<\/rdf:li><\/rdf:Seq><\/d:creator>/);
  });
  it('makes no claim to be PDF/A in a part of the file', async () => {
    const b = await doc((d, ctx) => { d.addPage(); d.catalog.set(N('Metadata'), ctx.register(ctx.stream('<x:xmpmeta><rdf:RDF><rdf:Description xmlns:a="http://www.aiim.org/pdfa/ns/id/" a:part="2"><a:conformance>B</a:conformance></rdf:Description></rdf:RDF></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' }))); });
    const s = await all(await extract(b, [0])); expect(s).toContain('rdf:Description'); expect(s).not.toMatch(/a:part|a:conformance/);
  });
});

it('a package with one part in it twice is packed anew from what was looked at', async () => {
  const { offlinePackage } = await import('../src/tools/convert/office-clean');
  const zip = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8('<w:document>clean</w:document>'), 'word/document.xmk': strToU8('<w:document>OTHER</w:document>') }, { level: 0 });
  const twice = bin(latin(zip).replaceAll('document.xmk', 'document.xml')), out = await offlinePackage(twice);
  expect(latin(twice)).toMatch(/clean[\s\S]*OTHER/); expect(latin(out).match(/word\/document\.xml/g)).toHaveLength(2); expect(Object.keys(unzipSync(out))).toHaveLength(2); expect(strFromU8(unzipSync(out)['word/document.xml'])).toMatch(/clean|OTHER/);
  const once = zipSync({ '[Content_Types].xml': strToU8('<Types/>') }); expect(await offlinePackage(once)).toBe(once);
});

describe('what an author does not allow', () => {
  beforeEach(() => { forgetRights('d'); io.shared = 0; });
  it('Document Factory makes no copies of a file that may not be copied', () => {
    setRights('d', { ...FULL, copy: false, source: 'pdf' }); expect(() => insistTool('factory', 'd', true)).toThrow();
    setRights('d', { ...FULL, source: 'pdf' }); expect(() => insistTool('factory', 'd', true)).not.toThrow();
  });
  it('a kept copy with limits is opened before the phone shares it, so they go with it', async () => {
    const { pdfOf } = await import('../src/phone/share'), open = vi.fn(async () => 'd');
    io.copy = { key: 'k', bytes: new Uint8Array([1]), rights: { ...FULL, copy: false, source: 'pdf' } };
    expect(await pdfOf({ name: 'a.pdf', kind: 'pdf', key: 'k', open } as never)).toEqual(new Uint8Array([9])); expect(open).toHaveBeenCalled(); expect(io.shared).toBe(1);
    io.copy = { key: 'k', bytes: new Uint8Array([1]) }; expect(await pdfOf({ name: 'a.pdf', kind: 'pdf', key: 'k', open } as never)).toEqual(new Uint8Array([1]));
  });
});

it('a certificate that opens the pages opens the file, whoever its attachments are for, when there are none', async () => {
  const { openWithCertificate } = await import('../src/secure/cert-unlock'), mine = new Uint8Array(readFileSync('tests/fixtures/sign/signer-aes.p12')), was = latin(new Uint8Array(readFileSync('tests/fixtures/cert-locked/aes128.pdf')));
  const theirs = was.replace(/\/StmF/, '/EFF /Gone /StmF'); expect(theirs).not.toBe(was);
  await expect(openWithCertificate(bin(theirs), mine, 'test-only')).rejects.toThrow();
  expect((await openWithCertificate(bin(theirs.replaceAll('/EmbeddedFile', '/EmbeddedFilX')), mine, 'test-only')).bytes.length).toBeGreaterThan(500);
}, 60_000);

it('PDF Detective says what it could not read instead of calling it clean', async () => {
  const { investigate } = await import('../src/inspect/detective');
  const b = await doc(d => { d.addPage([300, 300]); d.getPage(1).node.set(N('MediaBox'), PDFString.of('broken')); });
  const s = JSON.stringify(await investigate(b, nodeRenderer() as never)); expect(s).toMatch(/1 page could not be looked through/); expect(s).not.toMatch(/Nothing hidden found/);
}, 60_000);
