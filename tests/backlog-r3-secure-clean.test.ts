// Backlog round 3 (secure group): Secure Export and the Studio Combine brick must reach inline (direct) dictionaries
// and attached files too: T35-2, T36-1, T52-4, T53-2, T29-2 / W-4.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFDict, PDFArray } from 'pdf-lib';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { flowFromText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import type { BrickCtx } from '../src/bricks/registry';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';

const none = Object.fromEntries(Object.keys(CLEAN_DEFAULTS).map(k => [k, false])) as unknown as typeof CLEAN_DEFAULTS;

/** Every dictionary of a saved file, inline ones too. */
async function dicts(bytes: Uint8Array): Promise<PDFDict[]> {
  const doc = await PDFDocument.load(bytes), out: PDFDict[] = [];
  const walk = (o: unknown, depth = 0) => {
    if (depth > 40) return;
    if (o instanceof PDFDict) { out.push(o); for (const [, v] of o.entries()) walk(v, depth + 1); }
    else if (o instanceof PDFArray) for (const v of o.asArray()) walk(v, depth + 1);
  };
  for (const [, o] of doc.context.enumerateIndirectObjects()) walk(o instanceof PDFDict ? o : (o as { dict?: PDFDict }).dict);
  return out;
}
const js = (ctx: PDFDocument['context']) => ctx.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') });

describe('Secure Export reaches dictionaries written inline', () => {
  it('a JavaScript action on an inline link and an inline page-open action on a comment go (T35-2)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    p.node.set(PDFName.of('Annots'), ctx.obj([
      ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: js(ctx) }),
      ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [20, 0, 30, 10], AA: { PO: js(ctx) } }),
    ]));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    const left = await dicts(out);
    expect(left.some(d => d.has(PDFName.of('JS')))).toBe(false);
    expect(left.some(d => d.has(PDFName.of('AA')))).toBe(false);
  });
  it('a JavaScript action on an inline bookmark goes (T36-1)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    doc.addPage();
    doc.catalog.set(PDFName.of('Outlines'), ctx.register(ctx.obj({ Type: 'Outlines', First: { Title: PDFString.of('Run'), A: js(ctx) } })));
    const { out } = await secureClean(await doc.save(), { ...none, scripts: true });
    expect((await dicts(out)).some(d => d.has(PDFName.of('JS')))).toBe(false);
  });
  it('the keystroke and click scripts of an inline form field go (T52-4)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    const field = ctx.obj({ FT: 'Tx', T: PDFString.of('f'), Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 50, 20], AA: { K: js(ctx) }, A: js(ctx) });
    doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [field] }));
    p.node.set(PDFName.of('Annots'), ctx.obj([field]));
    const { out } = await secureClean(await doc.save(), { ...none, scripts: true });
    const left = await dicts(out);
    expect(left.some(d => d.has(PDFName.of('JS')) || d.has(PDFName.of('AA')))).toBe(false);
  });
  it('a file associated with an inline comment goes (T53-2)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    const stream = ctx.register(ctx.stream('T53-AF-DIRECT-PAYLOAD', { Type: 'EmbeddedFile' }));
    const spec = ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of('a.xlsx'), EF: { F: stream } }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 10, 10], AF: [spec] })]));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    expect((await dicts(out)).some(d => d.has(PDFName.of('AF')) || d.get(PDFName.of('Type'))?.toString() === '/EmbeddedFile')).toBe(false);
  });
});

describe('The Studio Combine brick does not pass attached files on (T29-2, W-4)', () => {
  it('a file attached by a comment in one of the PDFs is not in Combined.pdf', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    const stream = ctx.register(ctx.stream('MZ-fake-executable-payload', { Type: 'EmbeddedFile' }));
    const spec = ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of('evil.exe'), EF: { F: stream } }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 10, 10], FS: spec }))]));
    const bytes = await doc.save();
    let seq = 0;
    const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `c${seq++}`, b.subarray(0, 8));
    const c: BrickCtx = { log: () => {}, stop: { now: false }, id: () => `n${seq++}` };
    const flow = flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'T', steps: [{ brick: 'combine', params: { into: 'pdf', name: 'All' } }] }));
    const r = await runFlow(flow, [file('a.pdf', bytes), file('b.pdf', bytes)], c);
    const outFile = r.outputs.find(o => o.name === 'All.pdf')!;
    const left = await dicts(await outFile.read());
    expect(left.some(d => d.get(PDFName.of('Subtype'))?.toString() === '/FileAttachment' || d.get(PDFName.of('Type'))?.toString() === '/EmbeddedFile')).toBe(false);
  });
});
