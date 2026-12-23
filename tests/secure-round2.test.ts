// Round 2 of the 1.1 hunt, security and forms: pictures inside page content, hidden layers, words in attachments and
// metadata, signature kinds, and form rules.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFRef, PDFRawStream } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { inlineImageEnd } from '../src/core/inline-image';
import { withoutInvisibleText, withoutLayers, secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { inAttached, blankElsewhere, leftElsewhere } from '../src/secure/find-elsewhere';
import { decodeWhole } from '../src/inspect/stream';
import { certifiedRule, enclosingDict } from '../src/secure/sign-pdf';
import { OID, verifyWith, type Cert } from '../src/secure/certs';
import { judge } from '../src/secure/sig-words';
import { matchWhole } from '../src/forms/pattern';
import { calculate, renameRef } from '../src/forms/expr';
import { applyEdits, check, formulaProblem } from '../src/forms/model';
import { readAnswers, toCsv } from '../src/forms/data';

const N = (s: string) => PDFName.of(s);

describe('a picture inside page content', () => {
  const after = (s: string) => s.slice(inlineImageEnd(s, s.indexOf('BI') + 2));
  it('ends where its size says, whatever its bytes are', () => {
    expect(after('BI /W 8 /H 1 /BPC 8 /CS /G ID ab EI cd EI Q (x) Tj')).toBe(' Q (x) Tj');
  });
  it('ends where its length says', () => { expect(after('BI /W 9 /H 9 /F /Fl /L 8 ID ab EI cd\nEI Q')).toBe(' Q'); });
  it('a packed one ends at the EI that page content follows', () => {
    expect(after('BI /W 9 /H 9 /F /DCT ID \u0001\u0002 EI \u0003\u0099zz EI q 1 0 0 1 0 0 cm')).toBe(' q 1 0 0 1 0 0 cm');
    expect(after('BI /W 9 /H 9 /F /DCT ID ab EI 3 Tz9 xx\nEI\nQ')).toBe('\nQ');
    expect(after('BI /W 1 /H 1 ID ab')).toBe('');
  });
  it('visible text after it stays', () => {
    const s = 'BI /W 11 /H 1 /BPC 8 /CS /G ID a EI 3 Tr b EI BT (shown) Tj ET';
    expect(withoutInvisibleText(s)).toBe(s);
  });
});

describe('switched-off layers', () => {
  const off = new Set(['L1']);
  it('a layer\'s words in a text do not end it early', () => { expect(withoutLayers('a /OC /L1 BDC (EMC) Tj /P BMC (BDC) Tj EMC EMC (kept) Tj', off).replace(/\s+/g, ' ')).toBe('a (kept) Tj'); });
  it('layers that are on, nested and never closed ones', () => {
    expect(withoutLayers('/OC /L2 BDC 1 g EMC', off)).toBe('/OC /L2 BDC 1 g EMC');
    expect(withoutLayers('/OC /L2 BDC /OC /L1 BDC 1 g EMC 2 w EMC', off)).toBe('/OC /L2 BDC  2 w EMC');
    expect(withoutLayers('/O#43 /L#31 BDC 1 g /OC /L1 BDC 2 g EMC EMC Q', off)).toBe(' Q');
    expect(withoutLayers('/OC /L1 BDC (rest) Tj', off)).toBe('/OC /L1 BDC (rest) Tj');
  });
  it('invisible text in a pattern and in a drawn letter goes too', async () => {
    const d = await PDFDocument.create(), ctx = d.context, p = d.addPage();
    const raw = (dict: object) => ctx.register(PDFRawStream.of(ctx.obj(dict as never) as unknown as PDFDict, strToU8('BT 3 Tr (secret) Tj ET')));
    const pat = raw({ PatternType: 1 }), glyph = raw({}), font = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type3', CharProcs: { a: glyph } }));
    p.node.set(N('Resources'), ctx.obj({ Pattern: { P1: pat }, Font: { F1: font } }));
    const out = await PDFDocument.load((await secureClean(await d.save(), CLEAN_DEFAULTS)).out);
    for (const [, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) expect(new TextDecoder('latin1').decode(decodeWhole(o))).not.toContain('secret');
  });
});

describe('words outside the page', () => {
  const withFile = async (b: Uint8Array) => { const d = await PDFDocument.create(); d.addPage(); await d.attach(b, 'a.zip'); return PDFDocument.load(await d.save()); };
  const png = Uint8Array.of(0x89, 0x50, 0, 1);
  it('in a zip beside a picture, and in a document inside a zip', async () => {
    expect(inAttached(await withFile(zipSync({ 'x.png': png, 'y.txt': strToU8('Jane Roe') })), ['jane roe']).holding).toEqual(['a.zip']);
    expect(inAttached(await withFile(zipSync({ 'in.docx': zipSync({ '[Content_Types].xml': strToU8('<T/>'), 'word/document.xml': strToU8('<w:t>Jane</w:t><w:t> Roe</w:t>') }) })), ['jane roe']).holding).toEqual(['a.zip']);
    expect(inAttached(await withFile(zipSync({ 'x.png': png })), ['jane roe'])).toEqual({ holding: [], unread: ['a.zip'] });
  });
  it('in a file whose description is written in the list itself', async () => {
    const d = await PDFDocument.create(), ctx = d.context; d.addPage();
    const s = ctx.register(ctx.flateStream('Jane Roe'));
    d.catalog.set(N('Names'), ctx.obj({ EmbeddedFiles: { Names: [PDFString.of('n'), { F: PDFString.of('direct.txt'), EF: { F: s } }] } }));
    expect(inAttached(await PDFDocument.load(await d.save()), ['jane roe']).holding).toEqual(['direct.txt']);
  });
  it('written with letter numbers in the metadata', async () => {
    const d = await PDFDocument.create(), ctx = d.context; d.addPage();
    d.catalog.set(N('Metadata'), ctx.register(ctx.stream('<x>S&#101;cret</x>')));
    const e = await PDFDocument.load(await d.save());
    expect(leftElsewhere(e, ['secret'])).toBe(true); expect(blankElsewhere(e, ['secret'])).toBe(1); expect(leftElsewhere(e, ['secret'])).toBe(false);
  });
});

describe('signatures', () => {
  it('RSA-PSS is checked', async () => {
    const k = await crypto.subtle.generateKey({ name: 'RSA-PSS', modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const data = strToU8('signed'), sig = new Uint8Array(await crypto.subtle.sign({ name: 'RSA-PSS', saltLength: 32 }, k.privateKey, data));
    const cert = { keyAlg: OID.rsa, spki: new Uint8Array(await crypto.subtle.exportKey('spki', k.publicKey)), curve: '' } as Cert, pss = { hash: 'SHA-256', salt: 32 };
    expect(await verifyWith(cert, 'SHA-256', sig, data, OID.rsaPss, pss)).toBe(true);
    expect(await verifyWith(cert, 'SHA-256', sig, strToU8('other'), OID.rsaPss, pss)).toBe(false);
    expect(await verifyWith(cert, 'SHA-256', sig, data, OID.rsaPss, { hash: '', salt: 0 })).toBeNull();
  });
  it('a document certified as final is known as one', async () => {
    const d = await PDFDocument.create(), ctx = d.context; d.addPage();
    expect(certifiedRule(d)).toBeNull();
    const set = (P?: number) => d.catalog.set(N('Perms'), ctx.obj({ DocMDP: { Type: 'Sig', Reference: [{ TransformMethod: 'DocMDP', TransformParams: P ? { P } : {} }] } }));
    set(1); expect(certifiedRule(d)).toBe(1); set(); expect(certifiedRule(d)).toBe(2);
  });
  it('changed after a signature with a rule is not called intact', () => {
    const s = { digestOk: true, signatureOk: true, signingTime: new Date(), signer: { notBefore: new Date(0), notAfter: new Date(4e12), issuer: 'x' }, changedAfter: true, attached: true } as never;
    expect(judge({ ...(s as object), mdp: 2 } as never).result).toBe('Changed since it was signed'); expect(judge({ ...(s as object), mdp: null } as never).result).toBe('Changed since it was signed');
  });
  it('a << in a text does not move the dictionary', () => {
    const t = '1 0 obj << /Reason (a << /Name (Fake) ) /ByteRange [0 1 2 3] /Name (Real >> one) >> endobj';
    expect(enclosingDict(t, t.indexOf('/ByteRange'))).toContain('/Name (Real >> one)');
  });
});

describe('form rules', () => {
  it('a pattern that cannot be read is said when it is made', () => {
    expect(matchWhole('[z-a]', 'b')).toBeNull();
    expect(formulaProblem({ accept: 'pattern', pattern: '(a)\\1' }, [])).toContain('Pattern'); expect(formulaProblem({ accept: 'pattern', pattern: '\\d{3}' }, [])).toBeNull();
  });
  it('a long answer does not keep the window busy', () => {
    const t0 = performance.now(); matchWhole('(a|b|c|d){0,900}x', 'a'.repeat(20000)); expect(performance.now() - t0).toBeLessThan(5000);
  });
  it('a phone number has digits', () => { expect(check({ accept: 'phone' }, '.......')).not.toBeNull(); expect(check({ accept: 'phone' }, '555-1234')).toBeNull(); expect(check({ accept: 'phone' }, '+880 ১৭১২ ৩৪৫')).toBeNull(); });
  it('a result too large is an error, not the word Infinity', () => { const r = calculate({ T: '10^400' }, {}); expect(r.values.T).toBe(''); expect(r.errors.T).toBeTruthy(); });
  it('formulas follow a renamed field', () => {
    expect(renameRef('SUM(Qty, [qty], "Qty") + Qty2 + QTY(1)', 'Qty', 'Amount')).toBe('SUM(Amount, Amount, "Qty") + Qty2 + QTY(1)');
    expect(renameRef('[form1[0].Q] * 2e3', 'form1[0].Q', 'Unit price')).toBe('[Unit price] * 2e3');
  });
  it('the form\'s own order of totals stays', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), form = d.getForm(), ctx = d.context;
    for (const n of ['A', 'B', 'Own', 'T']) form.createTextField(n).addToPage(p);
    const own = form.getTextField('Own').acroField; own.dict.set(N('AA'), ctx.obj({ C: { S: 'JavaScript', JS: PDFString.of('x') } }));
    form.acroForm.dict.set(N('CO'), ctx.obj([own.ref]));
    const order = async (b: Uint8Array) => { const f = (await PDFDocument.load(b)).getForm(), co = f.acroForm.dict.lookup(N('CO')); return co instanceof PDFArray ? co.asArray().map(r => f.getFields().find(x => x.ref === (r as PDFRef))?.getName()) : null; };
    const e = { add: [], remove: [], change: [], rules: { T: { calc: 'A+B' } } }, on = await applyEdits(await d.save(), { ...e, readerTotals: true });
    expect(await order(on)).toEqual(['Own', 'T']); expect(await order(await applyEdits(on, { ...e, readerTotals: false }))).toEqual(['Own']);
  });
  it('answers: a formula after a space is guarded, and comes back as it was', () => {
    const csv = toCsv([{ a: ' =2+2', b: ' -5' }]); expect(csv).toContain("' =2+2"); expect(readAnswers('x.csv', strToU8(csv))).toEqual({ a: ' =2+2', b: ' -5' });
  });
  it('FDF: the word trailer in an answer is an answer', () => {
    expect(readAnswers('x.fdf', strToU8('%FDF-1.2\n1 0 obj\n<< /FDF << /Fields [ << /T (a) /V (see trailer x) >> ] >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF'))).toEqual({ a: 'see trailer x' });
  });
});
