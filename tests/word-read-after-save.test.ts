// @vitest-environment happy-dom
/* A tester's Word file: edited, saved back over itself, then Read showed it as it was before the edits until it was
   opened again (the save marked the work saved without laying it out onto the pages). Also: hidden text was said to be
   lost though the body's is kept, and a table's Header row was neither shown nor saved. */
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFArray, PDFRawStream, PDFName, decodePDFRawStream } from 'pdf-lib';
import { strFromU8, strToU8, zipSync } from 'fflate';
import type { DPage } from '../src/draw/model';

/* a stand-in for the browser's layout: each paragraph a line 14 points high, drawn as a thin box (no fonts needed) */
vi.mock('../src/text/layout', async orig => ({
  ...(await orig<typeof import('../src/text/layout')>()),
  layoutPages: async (pages: Map<number, DPage>) => {
    const frames = new Map<string, unknown[]>();
    for (const p of pages.values()) for (const f of p.frames) {
      const prims: unknown[] = [], d = new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html');
      let y = f.y;
      for (const _b of d.body.children) { prims.push({ t: 'rect', id: f.id, x: f.x, y: y + 2, w: 200, h: 10, r: 0, stroke: null, fill: '#000000', sw: 0 }); y += 14; }
      frames.set(f.id, prims);
    }
    return { frames, fonts: new Map(), textRuns: new Map() };
  },
}));
/* the file it came from, and writing over it: as the desktop app does, without a disk */
const O = vi.hoisted(() => ({ written: 0, turn: undefined as string | undefined }));
vi.mock('../src/office/origin', async orig => ({
  ...(await orig<typeof import('../src/office/origin')>()),
  originOf: () => ({ kind: 'docx', path: 'C:\\Docs\\meeting.docx', shown: 'meeting.docx' }),
  saveOffice: async (_o: unknown, _b: unknown, _l: unknown, _f: unknown, turn?: string) => { O.written++; O.turn = turn; return true; },
}));
vi.mock('../src/app/actions', () => ({ savedElsewhere: async () => undefined }));

import { controller } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { blankDocument, flowFrame } from '../src/office/flow';
import { layOut } from '../src/office/newfile';
import { saveBack } from '../src/office/saveas';
import { keptOnSave } from '../src/office/losses';
import { mergeDocx } from '../src/office/package';
import { safeUnzip } from '../src/formats/zip';
import { styleTable, tableHtml } from '../src/text/word';
import { docx, p, SECT_A4 } from './office-make';

/* how many lines a page draws (each a filled box) */
async function lines(bytes: Uint8Array, i = 0): Promise<number> {
  const doc = await PDFDocument.load(bytes), c = doc.getPage(i).node.get(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : c ? [c] : [];
  const s = refs.map(r => { const x = doc.context.lookup(r); return x instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(x).decode()) : ''; }).join('\n');
  return (s.match(/^f$/gm) ?? []).length;
}

describe('a Word file saved back, then read', () => {
  it('Read shows the edits: the pages are laid out from the text before the save marks it saved', async () => {
    /* opened as the app opens it: laid out, then marked saved */
    const d = docxToHtml(docx(p('Team meeting') + p('Agenda') + SECT_A4)), b = blankDocument('a4', d.html), pages = new Map([[0, b.page]]);
    const id = await controller.open('meeting.pdf', await layOut(pages, await b.pdf));
    drawings.load(id, pages); drawings.markSaved(id);
    const before = await lines(controller.current(id).bytes);
    /* typed in Edit */
    drawings.change(id, 0, q => { flowFrame(q)!.html += '<p data-style="normal">A new line</p><p data-style="normal">And another</p>'; });
    expect(await saveBack(id)).toBe(true);
    expect(O.written).toBe(1);
    /* (numbered as its content was taken, not when the file was made: a Save as that crosses it is the newer) */
    expect(O.turn).toMatch(/^[a-z0-9]+\.\d+$/);
    /* saved, and what Read shows (the PDF as it is now) has the new lines */
    expect(drawings.isDirty(id)).toBe(false);
    expect(controller.isDirty(id)).toBe(false);
    expect(await lines(controller.current(id).bytes)).toBe(before + 2);
    /* a second save with nothing changed lays nothing out again */
    const rev = controller.current(id).id;
    expect(await saveBack(id)).toBe(true);
    expect(controller.current(id).id).toBe(rev);
    controller.close(id);
  });
});

describe('hidden text in a Word file', () => {
  const file = (part: string) => zipSync({ 'word/document.xml': strToU8('<w:document/>'), [part]: strToU8('<w:r><w:rPr><w:vanish/></w:rPr><w:t>x</w:t></w:r>') });
  it('in the body is kept when saved back, so it is not said to be lost', () => {
    const r = keptOnSave('a.docx', ['hidden text'], file('word/document.xml'));
    expect(r.lost).toEqual([]); expect(r.kept).toEqual(['hidden text']);
  });
  it('in a header, footer or note is still said: one changed here is written new without it', () => {
    for (const part of ['word/header1.xml', 'word/footer2.xml', 'word/footnotes.xml', 'word/endnotes.xml']) expect(keptOnSave('a.docx', ['hidden text'], file(part)).lost).toEqual(['hidden text']);
    /* (not knowing where it is, it is said) */
    expect(keptOnSave('a.docx', ['hidden text']).lost).toEqual(['hidden text']);
  });
});

describe("a table's Header row", () => {
  const PAGE = { w: 595.28, h: 841.89, margin: 72 };
  const doc = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
  it('is shown (bold) on a table made here and saved as Word\'s Header row option', () => {
    const html = tableHtml(2, 2);
    const t = new DOMParser().parseFromString(html, 'text/html').querySelector('table')!;
    expect(t.rows[0].cells[0].style.fontWeight).toBe('700');
    expect(t.rows[1].cells[0].style.fontWeight).toBe('');
    const on = doc(htmlToDocx(html, PAGE, 'x'));
    expect(on).toMatch(/<w:tblLook w:val="0420" w:firstRow="1"[^>]*w:noHBand="0" w:noVBand="1"\/>/);
    /* turned off: not bold, and saved off */
    t.dataset.header = '0'; styleTable(t);
    expect(t.rows[0].cells[0].style.fontWeight).toBe('');
    expect(doc(htmlToDocx(t.outerHTML, PAGE, 'x'))).toMatch(/<w:tblLook w:val="0400" w:firstRow="0"/);
  });
  it('is read from the file: off when Word has it off, and a change here keeps Word\'s other options', () => {
    const cell = (s: string) => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p(s)}</w:tc>`;
    const tbl = (look: string) => `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>${look}</w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cell('A1')}${cell('B1')}</w:tr><w:tr>${cell('A2')}${cell('B2')}</w:tr></w:tbl>`;
    /* (the older way: bits only; 0x0080 first column, no first row) */
    const off = docx(p('x') + tbl('<w:tblLook w:val="0080"/>') + p('y') + SECT_A4);
    const read = docxToHtml(off);
    expect(read.html).toMatch(/<table[^>]*data-header="0"/);
    expect(docxToHtml(docx(p('x') + tbl('<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>') + SECT_A4)).html).not.toMatch(/data-header=/);
    /* turned on here and saved back: first row on, Word's first column kept */
    const html = read.html.replace('data-header="0"', 'data-header="1"');
    const x = doc(mergeDocx(off, htmlToDocx(html, read.page, 'x', { keep: true, bases: read.bases }), {}));
    expect(x).toMatch(/<w:tblLook w:val="00A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1"/);
    expect(x.match(/<w:tblLook\b/g)).toHaveLength(1);
    /* read back: on */
    expect(docxToHtml(mergeDocx(off, htmlToDocx(html, read.page, 'x', { keep: true, bases: read.bases }), {})).html).not.toMatch(/data-header=/);
  });
});
