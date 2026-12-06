// @vitest-environment happy-dom
/* Gaps left from the 1.1 hunt in the page operations, the check before a change is kept, drawings from a newer
   version, Structure's trees, Preflight's colours and thin lines, and form files written two bytes a letter. */
import { describe, it, expect } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { DocumentController } from '../src/core/controller';
import { deletePages, splitEvery } from '../src/core/ops';
import { checkCandidate, checkPairs } from '../src/core/verify';
import { bestReading } from '../src/core/damage';
import { saveDrawingsOp } from '../src/draw/pdf';
import { emptyPage } from '../src/draw/model';
import { outlineTree, tagTree, pageTree } from '../src/inspect/structure-tree';
import { preflight } from '../src/inspect/preflight';
import { fontsOf } from '../src/inspect/font-doctor';
import { readFdf, xfaAnswers } from '../src/forms/xfa';

const utf16 = (s: string, le = true) => { const b = new Uint8Array(2 + s.length * 2), v = new DataView(b.buffer); v.setUint16(0, 0xFEFF, le); [...s].forEach((c, i) => v.setUint16(2 + i * 2, c.charCodeAt(0), le)); return b; };

describe('page operations', () => {
  it('a field whose box is written inside it goes with its page', async () => {
    const doc = await PDFDocument.create(); doc.addPage(); const second = doc.addPage();
    const f = doc.getForm().createTextField('gone'); f.addToPage(second, { font: await doc.embedFont(StandardFonts.Helvetica) });
    /* the box moved into the field itself, as some programs write it */
    const w = f.acroField.getWidgets()[0].dict, own = PDFDict.withContext(doc.context);
    for (const [k, v] of w.entries()) own.set(k, v);
    own.set(PDFName.of('P'), second.ref);
    f.acroField.dict.set(PDFName.of('Kids'), doc.context.obj([own]));
    const out = await deletePages([1]).run(await doc.save({ updateFieldAppearances: false }), new AbortController().signal);
    expect((await PDFDocument.load(out)).getForm().getFields().length).toBe(0);
  });
  it('a split says how far it is and can be stopped', async () => {
    const doc = await PDFDocument.create(); for (let i = 0; i < 6; i++) doc.addPage();
    const bytes = await doc.save(), seen: number[] = [];
    expect((await splitEvery(bytes, 2, d => { seen.push(d); })).length).toBe(3);
    expect(seen).toEqual([0, 2, 4]);
    await expect(splitEvery(bytes, 2, d => { if (d) throw new Error('stop'); })).rejects.toThrow('stop');
  });
  it('a check too slow to finish does not undo a good change', async () => {
    const doc = await PDFDocument.create(); doc.addPage(); doc.addPage();
    const c = new DocumentController({ operationTimeoutMs: 1500 } as never), bytes = await doc.save();
    const d = await c.open('a.pdf', bytes), id = typeof d === 'string' ? d : (d as { id: string }).id;
    c.useChangeCheck(() => new Promise(() => {}));
    await c.apply(id, deletePages([1]));
    expect(c.current(id).pageCount).toBe(1);
  }, 10000);
});

describe('the check before a change is kept', () => {
  /* pages are [grey level of a small line, words] */
  const drawer = (files: Record<number, { line: number; words: string }>) => ({
    withDoc: async (b: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f({ extractText: () => ({ toPromise: async () => files[b[0]].words }) }, { pages: [0], file: b[0] }),
    pixels: async (_: unknown, d: { file: number }) => { const data = new Uint8ClampedArray(180 * 250 * 4).fill(255); for (let y = 40; y < 43; y++) for (let x = 20; x < 60; x++) data.fill(files[d.file].line, (y * 180 + x) * 4, (y * 180 + x) * 4 + 3); return { data, width: 180, height: 250 }; },
  }) as never;
  const a = new Uint8Array([1]), b = new Uint8Array([2]);
  it('sees one short line of small text go', async () => {
    const d = drawer({ 1: { line: 90, words: 'x' }, 2: { line: 255, words: 'x' } });
    expect(await checkPairs(d, a, b, 1, [[0, 0]])).toMatch(/looking different/);
    expect(await checkPairs(d, a, a, 1, [[0, 0]])).toBeNull();
  });
  it('sees a page that looks the same lose its words', async () => {
    const d = drawer({ 1: { line: 90, words: 'some words' }, 2: { line: 90, words: '' } });
    expect(await checkPairs(d, a, b, 1, [[0, 0]])).toMatch(/words of page 1/);
    expect(await checkCandidate(d, a, b, 1, [0])).toMatch(/page 1 changed/);
    expect(await checkCandidate(d, a, b, 1, [0], false)).toBeNull();
  });
});

it('a repair with more pages but fewer with anything on them is not the better reading', async () => {
  const make = async (drawn: number, blank: number) => { const d = await PDFDocument.create(); for (let i = 0; i < drawn; i++) d.addPage().drawRectangle({ width: 9, height: 9 }); for (let i = 0; i < blank; i++) d.addPage(); return d.save(); };
  const own = await make(3, 0);
  expect((await bestReading(own, () => make(1, 5)))!.repaired).toBe(false);
  expect((await bestReading(own, () => make(5, 0)))!.repaired).toBe(true);
});

it('drawings made by a newer version are not written over', async () => {
  const doc = await PDFDocument.create(); doc.addPage();
  const page = emptyPage(); page.title = 'mine';
  const bytes = await saveDrawingsOp(new Map([[0, page]]), 'editable').run(await doc.save(), new AbortController().signal);
  const again = await PDFDocument.load(bytes), key = again.catalog.keys().find(k => /PDFBrick|TopoDraw/i.test(k.toString()))!;
  again.context.assign(again.catalog.get(key) as never, again.context.flateStream(JSON.stringify({ v: 2, pages: {} })));
  await expect(saveDrawingsOp(new Map([[0, page]]), 'editable').run(await again.save(), new AbortController().signal)).rejects.toThrow(/newer PDFBrick/);
});

describe('Structure', () => {
  it('bookmarks by title, tags by kind, pages in their groups; a loop ends', async () => {
    const doc = await PDFDocument.create(), c = doc.context; for (let i = 0; i < 3; i++) doc.addPage();
    const a = c.nextRef(), b = c.nextRef(), k = c.nextRef();
    c.assign(a, c.obj({ Title: PDFString.of('One'), First: k, Next: b }));
    c.assign(k, c.obj({ Title: PDFString.of('Inside') }));
    c.assign(b, c.obj({ Title: PDFString.of('Two'), Next: a }));
    doc.catalog.set(PDFName.of('Outlines'), c.obj({ First: a }));
    const o = outlineTree(doc);
    expect(o.nodes.map(n => [n.label, n.kids.map(x => x.label)])).toEqual([['One', ['Inside']], ['Two', []]]);
    expect(outlineTree(doc, 1).more).toBe(true);
    const fig = c.register(c.obj({ S: 'Figure', Alt: PDFString.of('A red car') })), top = c.register(c.obj({ S: 'Story', K: [fig, 3] }));
    doc.catalog.set(PDFName.of('StructTreeRoot'), c.obj({ K: top, RoleMap: { Story: 'Sect' } }));
    expect(tagTree(doc).nodes.map(n => [n.label, n.kids.map(x => x.label)])).toEqual([['Story (Sect)', ['Figure: A red car']]]);
    const root = doc.catalog.lookup(PDFName.of('Pages'), PDFDict), kids = root.lookup(PDFName.of('Kids'), PDFArray), group = c.register(c.obj({ Type: 'Pages', Kids: [kids.get(1), kids.get(2)], Count: 2 }));
    root.set(PDFName.of('Kids'), c.obj([kids.get(0), group]));
    const p = pageTree(doc, n => `group ${n}`);
    expect(p.nodes.map(n => n.page ?? [n.label, n.kids.map(x => x.page)])).toEqual([0, ['group 2', [1, 2]]]);
  });
});

describe('Preflight', () => {
  const run = async (content: string, res: Record<string, unknown> = {}) => {
    const doc = await PDFDocument.create(), p = doc.addPage([400, 400]);
    p.node.set(PDFName.of('Resources'), doc.context.obj(res as never));
    p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(content)));
    const r = await preflight(await doc.save(), 'print');
    return (id: string) => r.checks.find(c => c.id === id)?.level;
  };
  it('a rule drawn as a thin box is a thin line; a real box is not', async () => {
    expect((await run('10 10 300 0.1 re f'))('thin')).toBe('warn');
    expect((await run('10 10 300 2 re f'))('thin')).toBe('ok');
    expect((await run('10 10 300 0.1 re W n 0 0 50 50 re f'))('thin')).toBe('ok');
  });
  it('a colour space counts when a colour is set in it', async () => {
    const res = { ColorSpace: { C: ['CalRGB', {}] } };
    expect((await run('/C cs 0 0 9 9 re f', res))('rgb')).toBe('ok');
    expect((await run('/C cs 1 0 0 sc 0 0 9 9 re f', res))('rgb')).toBe('warn');
    expect((await run('/C cs 0 0 0 sc 0 0 9 9 re f', res))('rgb')).toBe('ok');
  });
  it('colours of patterns and shadings count', async () => {
    const sh = { ShadingType: 2, ColorSpace: 'DeviceRGB' };
    expect((await run('/Pattern cs /P scn 0 0 9 9 re f', { Pattern: { P: { PatternType: 2, Shading: sh } } }))('rgb')).toBe('warn');
    expect((await run('/S sh', { Shading: { S: sh } }))('rgb')).toBe('warn');
  });
  it('a ">>" in a dictionary\'s text does not end it', async () => {
    expect((await run('/Span << /ActualText (a >> 1 0 0 rg ) >> BDC EMC'))('rgb')).toBe('ok');
  });
});

it('Arial not in the file is no standard font, and cannot hide behind one of its name that is', async () => {
  const doc = await PDFDocument.create(), c = doc.context; doc.addPage();
  const file = c.register(c.stream('x'));
  c.register(c.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: 'ABCDEF+Arial', FontDescriptor: { FontFile2: file } }));
  c.register(c.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: 'Arial', FontDescriptor: {} }));
  expect((await fontsOf(await doc.save())).get('Arial')).toMatchObject({ embedded: false, standard: false });
});

describe('form files two bytes a letter', () => {
  it('FDF', () => {
    const fdf = '%FDF-1.2\n1 0 obj\n<< /FDF << /Fields [ << /T (Name) /V (আদিব \\(A\\)) >> << /T (City) /V (Ottawa) >> ] >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n';
    for (const le of [true, false]) expect(readFdf(utf16(fdf, le))).toEqual({ Name: 'আদিব (A)', City: 'Ottawa' });
  });
  it('XFA, with the answers left empty', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const part = doc.context.register(doc.context.stream(utf16('<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><f><Name>Ann</Name><Note/></f></xfa:data></xfa:datasets>')));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], XFA: part }));
    expect(xfaAnswers(await PDFDocument.load(await doc.save()))).toEqual({ 'f.Name': 'Ann', 'f.Note': '' });
  });
});
