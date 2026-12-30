// 0.7.1 production-grade test, secure: signing a PDF with no form, checking a signature after the file was rewritten,
// Secure Export (metadata on every part, invisible text in reused parts), redaction leaving nothing behind, and
// Add password (long passwords, limits without a permissions password).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFStream, PDFString, PDFHexString, StandardFonts, decodePDFRawStream, degrees } from 'pdf-lib';
import { readIdentity } from '../src/secure/certs';
import { signPdf, checkSignatures } from '../src/secure/sign-pdf';
import { judge } from '../src/secure/sig-words';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { redact } from '../src/secure/redact';
import type { Renderer } from '../src/engine/pdfium';

const id = readIdentity(new Uint8Array(fs.readFileSync('tests/fixtures/sign/signer-aes.p12')), 'test-only');
const plain = async () => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([595, 842]).drawText('Report', { x: 60, y: 760, size: 18, font: f }); return d.save(); };
const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
/** Every object's text: dictionaries as written, streams decoded. */
async function everything(b: Uint8Array) {
  const d = await PDFDocument.load(b, { updateMetadata: false });
  return [...d.context.enumerateIndirectObjects()].map(([, o]) => o instanceof PDFRawStream ? `${o.dict.toString()} ${(() => { try { return latin(decodePDFRawStream(o).decode()); } catch { return ''; } })()}` : o.toString()).join('\n');
}

describe('signing', () => {
  it('a PDF with no form gets its form linked from the catalog (PT-038)', async () => {
    const signed = await signPdf(await plain(), id, { visible: 'none' });
    const d = await PDFDocument.load(signed);
    expect(d.catalog.get(PDFName.of('AcroForm'))).toBeDefined();
    expect(d.getForm().getFields().map(f => f.getName())).toEqual(['Signature 1']);
    const twice = await signPdf(signed, id, { visible: 'none' });
    expect((await PDFDocument.load(twice)).getForm().getFields()).toHaveLength(2);
    expect((await checkSignatures(twice)).map(s => s.digestOk)).toEqual([true, true]);
  });
  it('a signed file rewritten by a later edit shows as no longer matching, not unreadable (PT-279)', async () => {
    const signed = await signPdf(await plain(), id, { visible: 'none' });
    const d = await PDFDocument.load(signed);
    d.getPage(0).setRotation(degrees(90));
    const rewritten = await d.save();
    const sigs = await checkSignatures(rewritten);
    expect(sigs).toHaveLength(1);
    expect(sigs[0].signer?.subject).toBe('Test Signer');
    expect(sigs[0].digestOk).toBe(false);
    expect(judge(sigs[0])).toMatchObject({ verdict: 'bad', result: 'Not valid' });
  });
});

describe('Secure Export', () => {
  it('metadata and private data go from every part, not only the catalog and pages (PT-043)', async () => {
    const d = await PDFDocument.create(), p = d.addPage([300, 300]), ctx = d.context;
    const xmp = ctx.register(ctx.stream('<x:xmpmeta>IMAGEXMPCAMERAOWNER</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' }));
    const img = ctx.register(ctx.stream(new Uint8Array([0, 0, 0]), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Metadata: xmp }));
    const form = ctx.register(ctx.stream('0 0 1 rg 0 0 10 10 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], PieceInfo: { App: { Private: PDFString.of('FORMPIECEINFO') } } }));
    p.node.setXObject(PDFName.of('Im1'), img); p.node.setXObject(PDFName.of('Fx'), form);
    const content = ctx.register(ctx.stream('q 10 0 0 10 0 0 cm /Im1 Do Q /Fx Do'));
    p.node.set(PDFName.of('Contents'), content);
    const { out, removed } = await secureClean(await d.save(), CLEAN_DEFAULTS);
    const all = await everything(out);
    expect(all).not.toContain('IMAGEXMPCAMERAOWNER');
    expect(all).not.toContain('FORMPIECEINFO');
    expect(removed.join(' ')).toMatch(/2 pictures or other parts/);
  });
  it('text made invisible by the page is removed from the reused part it draws; visible uses keep it (PT-046)', async () => {
    const d = await PDFDocument.create(), ctx = d.context;
    const font = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }));
    const form = ctx.register(ctx.stream('BT /F1 12 Tf 10 10 Td (FORMXOHIDDENTEXT) Tj ET 0 0 1 rg 0 0 5 5 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 50], Resources: { Font: { F1: font } } }));
    const [p1, p2] = [d.addPage([300, 300]), d.addPage([300, 300])];
    for (const p of [p1, p2]) p.node.setXObject(PDFName.of('Fx'), form);
    p1.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('q 3 Tr /Fx Do Q')));
    p2.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('q /Fx Do Q')));
    const { out, removed } = await secureClean(await d.save(), CLEAN_DEFAULTS);
    const back = await PDFDocument.load(out);
    const drawn = (i: number) => {
      const page = back.getPage(i), contents = page.node.lookup(PDFName.of('Contents'), PDFStream) as PDFRawStream;
      const name = /\/(\S+)\s+Do/.exec(latin(decodePDFRawStream(contents).decode()))![1];
      const xo = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).lookup(PDFName.of(name)) as PDFRawStream;
      return latin(decodePDFRawStream(xo).decode());
    };
    expect(drawn(0)).not.toContain('FORMXOHIDDENTEXT');
    expect(drawn(0)).toContain('re f');
    expect(drawn(1)).toContain('FORMXOHIDDENTEXT');
    expect(removed.join(' ')).toMatch(/Invisible text in 1 /);
  });
  it('a hidden layer alone is not reported as invisible text (PT-046)', async () => {
    const d = await PDFDocument.create(), ctx = d.context, p = d.addPage([300, 300]);
    const ocg = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFHexString.fromText('Off') }));
    d.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [ocg], D: { OFF: [ocg] } }));
    p.node.Resources()!.set(PDFName.of('Properties'), ctx.obj({ L1: ocg }));
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('/OC /L1 BDC 0 0 1 rg 0 0 5 5 re f EMC')));
    const { removed } = await secureClean(await d.save(), CLEAN_DEFAULTS);
    expect(removed.join(' ')).toMatch(/1 hidden layer/);
    expect(removed.join(' ')).not.toMatch(/Invisible text/);
  });
});

describe('redaction', () => {
  /** PDFium stood in for: text runs are empty, and the redacted copy is the file as given. */
  const fake = { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({
    getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }),
    redactTextInRects: () => ({ toPromise: async () => true }),
    saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }),
  }, { pages: [{ index: 0 }] }) } as unknown as Renderer;
  it('a comment on the mark is dropped from the file, with its pop-up and replies (PT-047)', async () => {
    const d = await PDFDocument.create(), ctx = d.context, p = d.addPage([600, 800]);
    const note = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [100, 680, 120, 700], Contents: PDFString.of('ANNOTSECRET') }));
    const popup = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [400, 100, 500, 200], Parent: note }));
    ctx.lookup(note, PDFDict).set(PDFName.of('Popup'), popup);
    const reply = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 300, 420, 320], IRT: note, Contents: PDFString.of('REPLYSECRET') }));
    const keep = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 500, 420, 520], Contents: PDFString.of('ELSEWHERE') }));
    p.node.set(PDFName.of('Annots'), ctx.obj([note, popup, reply, keep]));
    const res = await redact(fake, await d.save(), new Map([[0, [{ x: 90, y: 90, w: 50, h: 40 }]]]), false);
    const all = await everything(res.out);
    expect(all).not.toContain('ANNOTSECRET');
    expect(all).not.toContain('REPLYSECRET');
    expect(all).toContain('ELSEWHERE');
  });
});

describe('Add password', () => {
  async function protect(answers: Record<string, unknown>) {
    const { run } = await import('../src/tools/protect/protect');
    const calls: { user: string; owner: string }[] = [], toasts: string[] = [];
    const ctx = {
      docId: 'd', controller: { current: () => ({ bytes: new Uint8Array() }) }, docName: () => 'a.pdf',
      form: async () => ({ user: '', again: '', owner: '', print: true, copy: true, edit: false, ...answers }),
      toast: (s: string) => { toasts.push(s); }, download: () => {},
      /* (the copy is opened again to prove its lock: without the password it does not) */
      renderer: { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>, pw?: string) => { if (b.length && !pw) throw new Error('password'); return fn({
        isOwnerUnlocked: () => ({ toPromise: async () => false }),
        setDocumentEncryption: (_d: unknown, user: string, owner: string) => { calls.push({ user, owner }); return { toPromise: async () => true }; },
        saveAsCopy: () => ({ toPromise: async () => new ArrayBuffer(1) }),
      }, { pages: [1] }); } },
    };
    await run(ctx as unknown as Parameters<typeof run>[0]);
    return { calls, toasts };
  }
  it('a password over 127 bytes is refused (PT-026)', async () => {
    const long = 'L'.repeat(200);
    expect((await protect({ user: long, again: long })).calls).toEqual([]);
    const cjk = '密'.repeat(43);
    const r = await protect({ user: cjk, again: cjk });
    expect(r.calls).toEqual([]);
    expect(r.toasts[0]).toMatch(/too long/);
    expect((await protect({ user: '密'.repeat(42), again: '密'.repeat(42) })).calls).toHaveLength(1);
  });
  it('limits without a permissions password use a random one, not the open password (PT-049)', async () => {
    const { calls } = await protect({ user: 'abcdef12', again: 'abcdef12', print: false, copy: false });
    expect(calls[0].user).toBe('abcdef12');
    expect(calls[0].owner).not.toBe('abcdef12');
    expect(calls[0].owner.length).toBeGreaterThanOrEqual(32);
    const all = await protect({ user: 'abcdef12', again: 'abcdef12', print: true, copy: true, edit: true });
    expect(all.calls[0].owner).toBe('abcdef12');
    const own = await protect({ user: 'abcdef12', again: 'abcdef12', owner: 'Owner-pass-99', print: false });
    expect(own.calls[0].owner).toBe('Owner-pass-99');
  });
});
