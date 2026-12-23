/* What must stay private in a PDF, and what a copy of it must still say: each of these was wrong before its fix. */
import { describe, expect, it } from 'vitest';
import forge from 'node-forge';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, StandardFonts, type PDFPage } from 'pdf-lib';
import { streamText } from '../src/core/content';
import { maybeUnread, whyUnread } from '../src/secure/unread-pages';
import { onlySeen, secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';

const N = PDFName.of, bin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
const raw = (doc: PDFDocument, s: string, dict = {}) => doc.context.register(doc.context.stream(s, dict));
const words = (doc: PDFDocument) => doc.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFStream ? streamText(doc, o) : String(o))).join('\n');
/** A page with this content; `res`: more of its resources. */
async function page(content: string, res: (d: PDFDocument) => Record<string, unknown> = () => ({}), more: (d: PDFDocument, p: PDFPage) => void = () => {}) {
  const doc = await PDFDocument.create(), p = doc.addPage([400, 300]), f = await doc.embedFont(StandardFonts.Helvetica);
  p.node.set(N('Resources'), doc.context.obj({ Font: { F1: f.ref }, ...res(doc) } as never)); p.node.set(N('Contents'), raw(doc, content)); more(doc, p);
  return doc.save({ useObjectStreams: false });
}

/** A page written in a font of glyph numbers, its table giving `says` for each letter (none: not in the table). */
const W: Record<string, number> = { A: 667, a: 556, c: 500, e: 556, h: 556, i: 222, l: 222, m: 833, n: 556, o: 556, r: 333, t: 278, w: 722, ' ': 278 };
const coded = (text: string, says: (c: string) => string | undefined) => page(`BT /F9 20 Tf 40 200 Td <${[...text].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> Tj ET`, d => {
  const list = [...new Set(text)], hex = (s: string) => [...s].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  const cmap = raw(d, `beginbfchar ${list.flatMap(c => { const s = says(c); return s === undefined ? [] : [`<${hex(c)}> <${hex(s)}>`]; }).join(' ')} endbfchar`);
  const cid = d.context.register(d.context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'ABCDEF+Made', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, DW: 556, W: list.flatMap(c => [c.charCodeAt(0), [W[c] ?? 556]]) } as never));
  return { Font: { F9: d.context.register(d.context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'ABCDEF+Made', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: cmap } as never)) } };
});
const LONG = 'the client moon tiara all in one now ';

describe('a page whose letters cannot be trusted is named', () => {
  it('private codes, "not known" and control codes in a word, not a bullet', async () => {
    const plain = await page('BT /F1 12 Tf 40 200 Td (hello) Tj ET');
    expect(await maybeUnread(['\uf054\uf068\uf065 word'], plain)).toEqual([1]);
    expect(await maybeUnread(['of\ufffdce'], plain)).toEqual([1]);
    expect(await maybeUnread(['\u0003\u0004\u0005'], plain)).toEqual([1]);
    expect(await maybeUnread(['\uf0b7 first\n\uf0b7second'], plain)).toEqual([]);
  });
  it('a table that leaves out codes the page draws, or gives letters the widths deny', async () => {
    expect(await whyUnread([LONG], await coded(LONG, c => c))).toEqual([]);
    expect((await whyUnread([LONG], await coded(LONG, c => (c === 'm' ? undefined : c))))[0]?.[1]).toMatch(/^codes/);
    expect((await whyUnread([LONG], await coded(LONG, c => (c === ' ' ? c : String.fromCharCode(c.charCodeAt(0) + 1)))))[0]?.[1]).toBe('widths');
  });
  it('words in a pattern, in a soft mask, and nested past reading; not the same without words', async () => {
    const tile = (s: string) => page('/Pattern cs /P1 scn 0 0 200 200 re f BT /F1 9 Tf 40 250 Td (seen) Tj ET', d => ({ Pattern: { P1: raw(d, s, { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 90, 90], XStep: 90, YStep: 90, Resources: {} }) } }));
    expect(await maybeUnread(['seen'], await tile('BT /F1 9 Tf (secret) Tj ET'))).toEqual([1]);
    expect(await maybeUnread(['seen'], await tile('0 0 9 9 re f'))).toEqual([]);
    const mask = (s: string) => page('/G1 gs 0 0 200 200 re f', d => ({ ExtGState: { G1: { SMask: { S: 'Luminosity', G: raw(d, s, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 90, 90] }) } } } }));
    expect(await maybeUnread(['seen'], await mask('BT /F1 9 Tf (secret) Tj ET'))).toEqual([1]);
    expect(await maybeUnread(['seen'], await mask('0 0 9 9 re f'))).toEqual([]);
    const deep = await page('/X Do', d => { let x: PDFRef = raw(d, 'BT /F1 9 Tf (secret) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 90, 90] }); for (let i = 0; i < 30; i++) x = raw(d, '/X Do', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 90, 90], Resources: { XObject: { X: x } } }); return { XObject: { X: x } }; });
    expect(await maybeUnread([LONG.repeat(9)], deep)).toEqual([1]);
  });
});

describe('Secure Export', () => {
  const clean = async (b: Uint8Array, o = {}) => { const r = await secureClean(b, { ...CLEAN_DEFAULTS, ...o }); return { ...r, all: words(await PDFDocument.load(r.out)) }; };
  it('takes out words outside the visible page, and keeps those on its edge', async () => {
    const r = await clean(await page('BT /F1 12 Tf 60 200 Td (stays) Tj 0 -190 Td (goes) Tj 38 150 Td (edge) Tj ET', () => ({}), (_, p) => p.setCropBox(50, 50, 300, 200)));
    expect(r.all).toMatch(/stays/); expect(r.all).not.toMatch(/goes/); expect(r.removed.join()).toMatch(/outside the visible area/);
  });
  it('names a page where words outside it are in a reused part', async () => {
    const r = await clean(await page('/X Do', d => ({ XObject: { X: raw(d, 'BT /F1 12 Tf 5 5 Td (goes) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 400, 300] }) } }), (_, p) => p.setCropBox(50, 50, 300, 200)));
    expect(r.left.join()).toMatch(/Page 1: there may be text outside/);
  });
  it('takes out words drawn wholly see-through, also in a reused part', async () => {
    const gs = { ExtGState: { G0: { ca: 0, CA: 0 }, G1: { ca: 1 } } };
    const r = await clean(await page('q /G0 gs BT /F1 12 Tf 60 200 Td (clear) Tj ET /X Do Q BT /F1 12 Tf 60 100 Td (stays) Tj ET', d => ({ ...gs, XObject: { X: raw(d, 'BT /F1 12 Tf 60 80 Td (within) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 400, 300] }) } })));
    expect(r.all).toMatch(/stays/); expect(r.all).not.toMatch(/clear/); expect(r.all).not.toMatch(/within/);
  });
  it('takes the other text out of a named list written straight into the page, when that was asked', async () => {
    const r = await clean(await page('/Span /P0 BDC BT /F1 12 Tf 60 200 Td (shown) Tj ET EMC', () => ({ Properties: { P0: { ActualText: PDFString.of('secret words'), Alt: PDFString.of('secret too') } } })), { bookmarks: true });
    expect(r.all).toMatch(/shown/); expect(r.all).not.toMatch(/secret/);
  });
  it('takes out what a rule over layers hides, with every layer on', async () => {
    const r = await clean(await page('/OC /M0 BDC BT /F1 12 Tf 60 200 Td (goes) Tj ET EMC BT /F1 12 Tf 60 100 Td (stays) Tj ET', d => {
      const g = d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of('A') })); d.catalog.set(N('OCProperties'), d.context.obj({ OCGs: [g], D: { ON: [g] } } as never));
      return { Properties: { M0: d.context.register(d.context.obj({ Type: 'OCMD', OCGs: [g], VE: ['Not', g] } as never)) } };
    }));
    expect(r.all).toMatch(/stays/); expect(r.all).not.toMatch(/goes/);
  });
  it('takes out the answer of a hidden field and keeps the others', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage(), form = doc.getForm();
    for (const [n, v] of [['open', 'plain'], ['shut', 'secret']]) { const f = form.createTextField(n); f.setText(v); f.addToPage(p); if (n === 'shut') f.acroField.getWidgets()[0].dict.set(N('F'), PDFNumber.of(2)); }
    const r = await clean(await doc.save()), f = (await PDFDocument.load(r.out)).getForm();
    expect(f.getTextField('open').getText()).toBe('plain'); expect(f.getTextField('shut').getText()).toBeUndefined(); expect(r.removed.join()).toMatch(/hidden form field/);
  });
  it('onlySeen: the same bytes with nothing hidden; the words of a scan stay', async () => {
    const open = await page('BT /F1 12 Tf 60 200 Td (stays) Tj ET'); expect(await onlySeen(open)).toBe(open);
    const scan = await page('q 400 0 0 300 0 0 cm /I Do Q BT 3 Tr /F1 12 Tf 60 200 Td (scanned) Tj ET', d => ({ XObject: { I: raw(d, 'x', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' }) } })); expect(await onlySeen(scan)).toBe(scan);
    const shut = await onlySeen(await page('BT /F1 12 Tf 60 200 Td (stays) Tj 3 Tr (goes) Tj ET')); expect(words(await PDFDocument.load(shut))).not.toMatch(/goes/);
  });
});

describe('forms', () => {
  it('a list box: only the chosen lines are coloured, with no background of its own', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage(), l = doc.getForm().createOptionList('list');
    l.setOptions(['First', 'Second', 'Third']); l.enableMultiselect(); l.addToPage(p, { x: 50, y: 500, width: 200, height: 60, borderWidth: 0 });
    const mk = l.acroField.getWidgets()[0].dict.lookup(N('MK')); if (mk instanceof PDFDict) { mk.delete(N('BG')); mk.delete(N('BC')); }
    const { fillForm } = await import('../src/core/pages-tools');
    for (const pick of ['Second', 'Second\nThird']) {
      const out = await PDFDocument.load((await fillForm(await doc.save(), { list: pick })).bytes), w = out.getForm().getOptionList('list').acroField.getWidgets()[0].dict;
      const src = streamText(out, (w.lookup(N('AP')) as PDFDict).get(N('N')));
      /* (each part painted has one box: none starts while the outline before it is still open) */
      const painted = src.split(/\s(?:f|n|S|B)\s/).slice(0, -1).map(s => (s.match(/\sm\s/g) ?? []).length);
      expect(painted.length).toBeGreaterThan(pick.split('\n').length); expect(Math.max(...painted)).toBe(1);
      expect(src.match(/\sf\s/g)?.length).toBe(pick.split('\n').length);
    }
  });
  it('answers are pieces of the page\'s text, a tick as a ticked box, a hidden field not', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage([400, 300]), form = doc.getForm();
    const a = form.createTextField('name'); a.setText('Made Up'); a.addToPage(p, { x: 100, y: 200, width: 150, height: 18 });
    const h = form.createTextField('hid'); h.setText('secret'); h.addToPage(p, { x: 100, y: 20, width: 150, height: 18 }); h.acroField.getWidgets()[0].dict.set(N('F'), PDFNumber.of(2));
    for (const [n, y] of [['yes', 150], ['no', 120]] as const) { const c = form.createCheckBox(n); c.addToPage(p, { x: 100, y, width: 12, height: 12 }); if (n === 'yes') c.check(); }
    const { answerRuns } = await import('../src/rebuild/filled'), read = await PDFDocument.load(await doc.save());
    expect(answerRuns(read, 0, [], undefined, false).map(r => r.text)).toEqual(['Made Up', '\u2612', '\u2610']);
    expect(answerRuns(read, 0, [], undefined, true).map(r => r.text)).toEqual(['Made Up', '\u2714']);
    const at = answerRuns(read, 0, [], undefined, false)[0].rect; expect(at.origin.x).toBeGreaterThan(99); expect(at.origin.x).toBeLessThan(103); expect(at.origin.y).toBeGreaterThan(80); expect(at.origin.y).toBeLessThan(100);
  });
});

describe('signing', () => {
  const made = (value: string, kind: number) => {
    const k = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 }), c = forge.pki.createCertificate();
    c.publicKey = k.publicKey; c.serialNumber = '01'; c.validity.notBefore = new Date(Date.now() - 864e5); c.validity.notAfter = new Date(Date.now() + 864e7);
    const who = [{ name: 'commonName', value, valueTagClass: kind as never }]; c.setSubject(who); c.setIssuer(who); c.sign(k.privateKey, forge.md.sha256.create());
    return bin(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], 'made', { algorithm: '3des' })).getBytes());
  };
  it('a name in UTF-8 reads as it is; a second and third box take free places', async () => {
    const { readIdentity } = await import('../src/secure/certs'), { signPdf, checkSignatures } = await import('../src/secure/sign-pdf');
    const id = readIdentity(made('Ren\u00e9e Exemple \u738b', 12), 'made'); expect(id.info.subject).toBe('Ren\u00e9e Exemple \u738b');
    expect(readIdentity(made('Plain Name', 19), 'made').info.subject).toBe('Plain Name');
    const doc = await PDFDocument.create(); doc.addPage([400, 300]); let b = await doc.save();
    for (let i = 0; i < 4; i++) b = await signPdf(b, id, { visible: 'bottom-right' });
    const rects = (await PDFDocument.load(b)).getPage(0).node.Annots()!.asArray().map((_, i, l) => l && i).map(i => i as number);
    const page0 = (await PDFDocument.load(b)).getPage(0).node.Annots()!, box = rects.map(i => (page0.lookup(i, PDFDict).lookup(N('Rect'), PDFArray)).asArray().map(n => (n as PDFNumber).asNumber()));
    expect(box).toHaveLength(4);
    for (const [i, p] of box.entries()) for (const q of box.slice(i + 1)) expect(Math.min(p[2], q[2]) <= Math.max(p[0], q[0]) || Math.min(p[3], q[3]) <= Math.max(p[1], q[1])).toBe(true);
    expect((await checkSignatures(b)).map(s => s.signer?.subject)).toEqual(Array(4).fill('Ren\u00e9e Exemple \u738b'));
    await expect(signPdf(b, id, { visible: 'bottom-right' })).rejects.toThrow(/No free place/);
  }, 60000);
});

it('files in paper-clip comments are found with the attached ones', async () => {
  const doc = await PDFDocument.create(), p = doc.addPage(), ctx = doc.context, file = ctx.register(PDFRawStream.of(ctx.obj({ Type: 'EmbeddedFile', Length: 5 }) as PDFDict, bin('notes')));
  p.node.set(N('Annots'), ctx.obj([{ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 9, 9], FS: { Type: 'Filespec', F: PDFString.of('clip.txt'), EF: { F: file } } }] as never));
  const { filesElsewhere } = await import('../src/tools/optimize/extract-attachments');
  expect((await filesElsewhere(await doc.save())).map(f => [f.name, new TextDecoder().decode(f.bytes)])).toEqual([['clip.txt', 'notes']]);
});

it('a page box with its corners in another order shows the same page: nothing of it is taken out', async () => {
  const { visibleBox } = await import('../src/core/page-size'), { secureClean } = await import('../src/secure/clean');
  for (const [m, c] of [[[595, 842, 0, 0]], [[0, 842, 595, 0]], [[595, 0, 0, 842]], [[0, 0, 595, 842], [560, 800, 30, 30]]]) {
    const doc = await PDFDocument.create(), p = doc.addPage([595, 842]); p.drawText('visible', { x: 100, y: 500 });
    p.node.set(N('MediaBox'), doc.context.obj(m)); if (c) p.node.set(N('CropBox'), doc.context.obj(c));
    expect(visibleBox(p)).toEqual(c ? { x: 30, y: 30, width: 530, height: 770 } : { x: 0, y: 0, width: 595, height: 842 });
    const r = await secureClean(await doc.save(), { metadata: false, scripts: false, attachments: false, comments: false, layers: true, hiddenText: true, pdfbrick: false, forms: false } as never);
    expect(r.removed.filter(x => /outside/.test(x))).toEqual([]);
  }
});
