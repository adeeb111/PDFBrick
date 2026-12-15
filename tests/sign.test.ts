import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { execFileSync } from 'child_process';
import os from 'os';
import path from 'path';
import { PDFDocument, StandardFonts, PDFName, PDFHexString, PDFString } from 'pdf-lib';
import { readIdentity } from '../src/secure/certs';
import { signPdf, checkSignatures } from '../src/secure/sign-pdf';

const F = (n: string) => new Uint8Array(fs.readFileSync(`tests/fixtures/sign/${n}`));
async function sample(objectStreams: boolean) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 2; i++) d.addPage([595, 842]).drawText(`Site survey page ${i + 1}`, { x: 60, y: 760, size: 18, font: f });
  return d.save({ useObjectStreams: objectStreams });
}
const has = (cmd: string) => { try { execFileSync('which', [cmd]); return true; } catch { return false; } };
/** Poppler's pdfsig, an independent checker, when it is installed. */
function pdfsig(b: Uint8Array) { fs.writeFileSync(path.join(os.tmpdir(), 'pdfbrick-signed.pdf'), b); return execFileSync('pdfsig', ['-nocert', path.join(os.tmpdir(), 'pdfbrick-signed.pdf')]).toString(); }

describe('Certificate signing', () => {
  const id = readIdentity(F('signer-aes.p12'), 'test-only');

  it('reads a .p12 (modern and legacy encryption) and says who it is', () => {
    expect(id.info.subject).toBe('Test Signer');
    expect(id.info.issuer).toBe('PDFBrick Test CA');
    expect(readIdentity(F('signer-legacy.p12'), 'test-only').info.subject).toBe('Test Signer');
    expect(() => readIdentity(F('signer-aes.p12'), 'wrong')).toThrow(/password/);
    expect(() => readIdentity(F('signer-ec.p12'), 'test-only')).toThrow(/elliptic-curve/);
  });

  for (const streams of [false, true]) it(`signs as an added update, and the signature checks out (${streams ? 'cross-reference stream' : 'classic table'})`, async () => {
    const before = await sample(streams);
    const signed = await signPdf(before, id, { reason: 'Approved', location: 'Ottawa', visible: 'bottom-right' });
    expect(signed.subarray(0, before.length)).toEqual(before); /* nothing before changes */
    const [s] = await checkSignatures(signed);
    expect(s).toMatchObject({ digestOk: true, signatureOk: true, coversAll: true, changedAfter: false, issuedByIncluded: true, reason: 'Approved', location: 'Ottawa', attached: true });
    expect(s.signer?.subject).toBe('Test Signer');
    expect((await PDFDocument.load(signed)).getPageCount()).toBe(2);
    if (has('pdfsig')) expect(pdfsig(signed)).toMatch(/Signature Validation: Signature is Valid/);
    if (has('qpdf')) { fs.writeFileSync(path.join(os.tmpdir(), 'pdfbrick-signed.pdf'), signed); expect(execFileSync('qpdf', ['--check', path.join(os.tmpdir(), 'pdfbrick-signed.pdf')]).toString()).toMatch(/No syntax or stream encoding errors/); }
  }, 30_000); /* signing with a fresh key can pass 5 s on a busy build runner */

  it('a second signature keeps the first one valid, and the first is marked as followed by changes', async () => {
    const once = await signPdf(await sample(false), id, { reason: 'Checked' });
    const twice = await signPdf(once, readIdentity(F('signer-legacy.p12'), 'test-only'), { reason: 'Approved', visible: 'bottom-left' });
    const [a, b] = await checkSignatures(twice);
    expect(a).toMatchObject({ signatureOk: true, digestOk: true, changedAfter: true });
    expect(b).toMatchObject({ signatureOk: true, digestOk: true, coversAll: true });
    if (has('pdfsig')) expect(pdfsig(twice).match(/Signature is Valid/g)?.length).toBe(2);
  });

  it('says each check on its own line, trust and revocation included', async () => {
    const { checks, judge } = await import('../src/secure/sig-words');
    const [s] = await checkSignatures(await signPdf(await sample(false), id, {}));
    const lines = checks(s);
    expect(lines).toContain('Unchanged since signing: yes');
    expect(lines).toContain('Revocation: not checked (that needs the internet)');
    expect(lines.join()).toMatch(/Issuer: PDFBrick Test CA; not checked against trusted authorities/);
    expect(judge(s).result).toBe('Intact');
  });

  it('bytes that only look like a signature are not taken for one of the document\u2019s', async () => {
    const signed = await signPdf(await sample(false), id, {});
    const t = new TextDecoder('latin1').decode(signed), i = t.indexOf('/FT /Sig');
    const loose = signed.slice(); loose.set(new TextEncoder().encode('/FT /Xyz'), i);
    const [s] = await checkSignatures(loose);
    expect(s.attached).toBe(false);
  });

  it('a certifying signature that allows no changes flags a later change', async () => {
    const { judge, checks } = await import('../src/secure/sig-words');
    const [s] = await checkSignatures(await signPdf(await sample(false), id, {}));
    const certified = { ...s, mdp: 1, changedAfter: true, coversAll: false };
    expect(judge(certified)).toMatchObject({ verdict: 'bad', result: 'Changed against the signer\u2019s rule' });
    expect(checks(certified)).toContain('Signer allowed after signing: no changes');
    /* (what changed is not checked against the rule, so it is not called intact) */
    expect(judge({ ...s, mdp: 2, changedAfter: true })).toMatchObject({ verdict: 'warn', result: 'Changed since it was signed' });
  });

  it('notices a change to signed bytes', async () => {
    const signed = await signPdf(await sample(false), id, {});
    const i = new TextDecoder('latin1').decode(signed).indexOf('/Type /Page');
    const bad = signed.slice(); bad[i + 1] = 'X'.charCodeAt(0);
    const [s] = await checkSignatures(bad);
    expect(s.digestOk).toBe(false);
  });
});

describe('Signature display fields', () => {
  it('reads the name from the signature dictionary itself, not a nested one', async () => {
    const { enclosingDict } = await import('../src/secure/sign-pdf');
    const t = '1 0 obj << /Type /Sig /Prop_Build << /App << /Name (Fake App) >> >> /ByteRange [0 10 20 30] /Name (Real Person) >> endobj';
    const d = enclosingDict(t, t.indexOf('/ByteRange'));
    expect(d).toContain('/Name (Real Person)');
    expect(d).not.toContain('Fake App');
  });
});

describe('broken hashes', () => {
  it('a signature made with SHA-1 is checked but never shown as trusted', async () => {
    const { judge, checks } = await import('../src/secure/sig-words');
    const base = { name: '', reason: '', location: '', when: '', range: [0, 1, 2, 3], coversAll: true, changedAfter: false, attached: true, mdp: null, hash: 'SHA-1', signer: { subject: 'A', issuer: 'B', notBefore: new Date(0), notAfter: new Date(4e12) } as never, chain: [], digestOk: true, signatureOk: true, signingTime: new Date(), issuedByIncluded: true, selfSigned: false };
    expect(judge(base).verdict).toBe('ok');
    const weak = { ...base, weak: 'SHA-1 in the document hash' };
    expect(judge(weak)).toMatchObject({ verdict: 'bad', result: 'Broken hash (not trusted)' });
    expect(checks(weak).join('\n')).toMatch(/SHA-1.*broken/);
  });
});

describe('a signed file carried inside another', () => {
  it('a signature whose range names the carried copy, not the file, is not valid', async () => {
    const id = readIdentity(F('signer-aes.p12'), 'test-only');
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    d.addPage().drawText('ORIGINAL', { x: 60, y: 760, size: 18, font: f });
    const A = await signPdf(await d.save({ useObjectStreams: false }), id, { reason: 'Approved' });
    const [sa] = await checkSignatures(A);
    // B carries A's bytes in a stream, and a signature field whose range points at them, with A's signature
    const b = await PDFDocument.create();
    b.addPage().drawText('FORGED', { x: 60, y: 760, size: 18, font: await b.embedFont(StandardFonts.Helvetica) });
    b.context.register(b.context.stream(A, {}));
    const cms = Buffer.from(A).toString('latin1').slice(sa.range[1] + 1, sa.range[2] - 1);
    const v = b.context.register(b.context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [11111111111, 22222222222, 33333333333, 44444444444], Contents: PDFHexString.of(cms) }));
    const fld = b.context.register(b.context.obj({ FT: 'Sig', T: PDFString.of('S'), V: v, Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 0, 0] }));
    b.catalog.set(PDFName.of('AcroForm'), b.context.obj({ Fields: [fld], SigFlags: 3 }));
    let s = Buffer.from(await b.save({ useObjectStreams: false })).toString('latin1');
    const at = s.indexOf(Buffer.from(A.subarray(0, 200)).toString('latin1'));
    const r = sa.range.map((n, i) => (i === 3 ? n : n + at));
    s = s.replace('[ 11111111111 22222222222 33333333333 44444444444 ]', `[${r.join(' ')}]`.padEnd(53, ' '));
    const sigs = await checkSignatures(new Uint8Array(Buffer.from(s, 'latin1')));
    const { judge } = await import('../src/secure/sig-words');
    expect(sigs.length).toBeGreaterThan(0);
    for (const x of sigs) expect(judge(x).verdict).toBe('bad');
  }, 30_000);
});

describe('signature field names', () => {
  it('each signature gets a field name of its own, even beside a field already called Signature 1', async () => {
    const id = readIdentity(F('signer-aes.p12'), 'test-only');
    const d = await PDFDocument.create(), p = d.addPage();
    d.getForm().createTextField('Signature 1').addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
    const once = await signPdf(await d.save(), id), twice = await signPdf(once, id);
    const names = (await PDFDocument.load(twice)).getForm().getFields().map(f => f.getName());
    expect(names).toEqual(['Signature 1', 'Signature 2', 'Signature 3']);
    expect((await checkSignatures(twice)).every(s => s.digestOk && s.signatureOk)).toBe(true);
  }, 30_000);
});
