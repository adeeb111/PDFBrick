// @vitest-environment happy-dom
/* Office files made by LibreOffice (tests/fixtures/office-corpus/libreoffice-*), opened, edited a little and saved
   back the way the app does, several times in a row: what the review found lost or growing with each save. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx, mergePptx, mergeXlsx } from '../src/office/package';
import { readXlsx, writeXlsx, key } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { docxToHtml, htmlToDocx, HF_FILE, hfFileOf } from '../src/office/docx-io';
import { HF_KEYS } from '../src/draw/model';
import { officeLosses, keptOnSave } from '../src/office/losses';
import { notesInOrder } from '../src/office/hf-edit';
import { unusedMedia, grown } from './qualification/office-helpers';

const DIR = join(__dirname, 'fixtures/office-corpus');
const load = (f: string) => new Uint8Array(readFileSync(join(DIR, f)));
const parts = (b: Uint8Array) => { const z = safeUnzip(b); return Object.fromEntries(Object.entries(z).filter(([n]) => !n.endsWith('/'))); };

/** One Word save as the app does it (saveas.ts wordBytes): the body written again, headers and footers kept. */
function wordSave(cur: Uint8Array, edit: (html: string) => string): Uint8Array {
  const d = docxToHtml(cur), p = d.page, keep: Record<string, string> = {};
  for (const k of HF_KEYS) { const q = p.hf?.[k]?.part; if (q) keep[`word/${HF_FILE[k]}`] = q; for (const [sid, sc] of Object.entries(p.sects ?? {})) { const r = sc.hf?.[k]?.part; if (r) keep[`word/${hfFileOf(sid, k)}`] = r; } }
  const html = edit(d.html), keepNotes = { footnote: new Map<string, string>(), endnote: new Map<string, string>() };
  for (const { note, n } of notesInOrder(html, p.notes ?? [])) if (note.orig) keepNotes[note.end ? 'endnote' : 'footnote'].set(String(n), note.orig);
  return mergeDocx(cur, htmlToDocx(html, p, 'x', { keep: true, bases: d.bases }), keep, keepNotes);
}

describe('Word: a picture LibreOffice writes inside mc:AlternateContent', () => {
  it('is shown when the file opens', () => {
    expect(docxToHtml(load('libreoffice-word.docx')).html.match(/<img\b/g) ?? []).toHaveLength(1);
  });
  it('stays in the file, as written, after saving back an edit', () => {
    const orig = load('libreoffice-word.docx'), O = parts(orig);
    const saved = wordSave(orig, h => h.replace('First paragraph about Alpha.', 'First paragraph EDITED.')), S = parts(saved);
    expect(S['word/media/image1.png']).toEqual(O['word/media/image1.png']);
    const doc = strFromU8(S['word/document.xml']);
    expect(doc).toContain('First paragraph EDITED.');
    expect(doc.match(/<w:drawing\b/g) ?? []).toHaveLength(1);
    /* (the paragraph ends a section, so it is written new: the picture is the file's own part again) */
    const rels = strFromU8(S['word/_rels/document.xml.rels']), id = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(doc)![1];
    expect(new RegExp(`Id="${id}"[^>]*Target="media/image1\\.png"`).test(rels)).toBe(true);
    expect(docxToHtml(saved).html.match(/<img\b/g) ?? []).toHaveLength(1);
  });
  it('in a paragraph changed here, goes back as LibreOffice wrote it', () => {
    const z = parts(load('libreoffice-word.docx'));
    /* (the picture's paragraph without its section break, so it is read as one of the file's own paragraphs) */
    const doc0 = strFromU8(z['word/document.xml']), at = doc0.indexOf('<mc:AlternateContent'), pp = doc0.lastIndexOf('<w:pPr>', at);
    const orig = zipSync({ ...z, 'word/document.xml': strToU8(doc0.slice(0, pp) + doc0.slice(pp, at).replace(/<w:sectPr>[\s\S]*?<\/w:sectPr>/, '') + doc0.slice(at)) });
    const saved = wordSave(orig, h => h.replace('Picture line.', 'Picture line, changed.')), doc = strFromU8(parts(saved)['word/document.xml']);
    expect(doc).toContain('Picture line, changed.');
    const alt = /<mc:AlternateContent>[\s\S]*?<\/mc:AlternateContent>/;
    expect(alt.exec(doc)?.[0]).toBe(alt.exec(doc0)?.[0]);
    expect(doc.match(/<w:drawing\b/g) ?? []).toHaveLength(1);
    expect(docxToHtml(saved).html.match(/<img\b/g) ?? []).toHaveLength(1);
    expect(parts(saved)['word/media/image1.png']).toEqual(z['word/media/image1.png']);
  });
  it('a shape PDFBrick cannot show is named when the file opens, and kept on save', () => {
    const orig = load('libreoffice-word.docx'), z = parts(orig);
    /* the picture's run turned into a shape with no picture in it (as Word writes a plain drawn shape) */
    const doc = strFromU8(z['word/document.xml']).replace(/<mc:AlternateContent>[\s\S]*?<\/mc:AlternateContent>/, '<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline><wp:extent cx="719455" cy="431800"/><wp:docPr id="9" name="Shape"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:spPr><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback><w:pict><v:oval style="width:56pt;height:34pt"/></w:pict></mc:Fallback></mc:AlternateContent>');
    const shaped = zipSync({ ...z, 'word/document.xml': strToU8(doc) });
    const found = officeLosses('a.docx', shaped);
    expect(found).toContain('shapes');
    expect(keptOnSave('a.docx', found).kept).toContain('shapes');
    expect(officeLosses('a.docx', orig)).not.toContain('shapes');
  });
});

describe('Word: a comment LibreOffice puts at the start of a paragraph', () => {
  it('stays in that paragraph after saving back', () => {
    const saved = wordSave(load('libreoffice-word.docx'), h => h.replace('First paragraph about Alpha.', 'First paragraph EDITED.'));
    const doc = strFromU8(parts(saved)['word/document.xml']);
    const para = [...doc.matchAll(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map(m => m[0]).find(p => p.includes('<w:commentReference'));
    expect(para).toContain('Budget is 42000 dollars.');
    expect(doc.match(/<w:commentReference\b/g) ?? []).toHaveLength(1);
    expect(docxToHtml(saved).page.comments?.map(c => c.author)).toEqual(['Commenter Carl']);
  });
});

describe('Word: saving again and again', () => {
  const size = (b: Uint8Array, n: string) => parts(b)[n]?.length ?? 0;
  it('adds no list definitions the text does not use', () => {
    let cur: Uint8Array = load('libreoffice-word.docx');
    const sizes: number[] = [];
    for (let r = 1; r <= 4; r++) { cur = wordSave(cur, h => h.replace(/First paragraph[^<]*/, `First paragraph, save ${r}.`)); sizes.push(size(cur, 'word/numbering.xml')); }
    expect(sizes.every(n => n === sizes[0]), sizes.join(' ')).toBe(true);
    expect(grown(wordSave(load('libreoffice-word.docx'), h => h.replace(/First paragraph[^<]*/, 'First paragraph, save 4.')), cur, /^docProps\//)).toEqual([]);
    expect(sizes[0]).toBeLessThanOrEqual(size(load('libreoffice-word.docx'), 'word/numbering.xml'));
    expect(docxToHtml(cur).html).toMatch(/<ol\b[\s\S]*Step one[\s\S]*Step three/);
  });
  it('a list changed in every save takes one set of definitions, used again', () => {
    let cur: Uint8Array = load('libreoffice-word.docx');
    const sizes: number[] = [];
    for (let r = 1; r <= 4; r++) {
      cur = wordSave(cur, h => h.replace(/Step two[^<]*/, `Step two, save ${r}`));
      const num = strFromU8(parts(cur)['word/numbering.xml']), doc = strFromU8(parts(cur)['word/document.xml']);
      sizes.push(num.length);
      /* every list the text uses is defined */
      for (const m of doc.matchAll(/<w:numId w:val="(\d+)"/g)) expect(num).toContain(`w:numId="${m[1]}"`);
    }
    expect(sizes.slice(1).every(n => n === sizes[0]), sizes.join(' ')).toBe(true);
    const html = docxToHtml(cur).html;
    expect(html).toContain('Step two, save 4');
    expect(html).toMatch(/<ol\b[\s\S]*Step one[\s\S]*Step three/);
  });
});

describe('PowerPoint: saving a slide with a picture again and again', () => {
  it('keeps one copy of the picture and leaves none unused', () => {
    const orig = load('libreoffice-deck.pptx');
    let cur: Uint8Array = orig;
    const counts: number[] = [];
    for (let r = 1; r <= 4; r++) {
      const { size, slides } = pptxToSlides(cur), at = slides.findIndex(p => p.pics.length);
      expect(at).toBeGreaterThanOrEqual(0);
      const fr = slides[at].frames.find(f => /<p\b/.test(f.html))!;
      fr.html = fr.html.replace(/<\/p>/, ` r${r}</p>`);
      cur = mergePptx(cur, slidesToPptx(slides, size, 'x'), slides.map((p, i) => ({ slide: p.slide, changed: i === at })), undefined, []);
      counts.push(Object.keys(parts(cur)).filter(n => /^ppt\/media\//.test(n)).length);
      expect(unusedMedia(cur)).toEqual([]);
    }
    expect(counts.every(n => n === counts[0]), counts.join(' ')).toBe(true);
    expect(counts[0]).toBe(Object.keys(parts(orig)).filter(n => /^ppt\/media\//.test(n)).length);
    const back = pptxToSlides(cur).slides;
    expect(back.some(p => p.pics.length && p.frames.some(f => f.html.includes(' r4')))).toBe(true);
  });
});

describe('Excel: a cell changed here', () => {
  const cell = (b: Uint8Array, sheet: string, ref: string) => new RegExp(`<c r="${ref}"[^>]*>[\\s\\S]*?</c>`).exec(strFromU8(parts(b)[sheet]))?.[0] ?? '';
  it('the formulas that use it, on its sheet and on others, are saved with their answers as worked out now', () => {
    const orig = load('libreoffice-book.xlsx'), book = readXlsx(orig);
    book.forEach((s, i) => { s.from = i; });
    const calc = bookCalc(() => book);
    book[0].cells.set(key(1, 1), '11');
    const saved = mergeXlsx(orig, writeXlsx(book, 'x', (s, r, c) => calc.value(s.name, r, c)), book);
    expect(cell(orig, 'xl/worksheets/sheet1.xml', 'B5')).toContain('<v>52</v>');
    expect(cell(saved, 'xl/worksheets/sheet1.xml', 'B5')).toMatch(/<f[^>]*>SUM\(B2:B4\)<\/f><v>53<\/v>/);
    expect(cell(saved, 'xl/worksheets/sheet2.xml', 'B1')).toMatch(/<v>53<\/v>/);
    expect(cell(saved, 'xl/worksheets/sheet2.xml', 'B2')).toMatch(/<v>106<\/v>/);
    expect(Number(/<v>([^<]*)<\/v>/.exec(cell(saved, 'xl/worksheets/sheet2.xml', 'B3'))?.[1])).toBeCloseTo(53 / 3, 9);
    /* Excel still works every formula out when it opens the file */
    expect(strFromU8(parts(saved)['xl/workbook.xml'])).toContain('fullCalcOnLoad="1"');
  });
  it('a formula PDFBrick cannot work out (an add-in, CELL) keeps the answer Excel saved, not an error', () => {
    const z = parts(load('libreoffice-book.xlsx'));
    z['xl/worksheets/sheet3.xml'] = strToU8(strFromU8(z['xl/worksheets/sheet3.xml']).replace('<v>17</v></c></row>', '<v>17</v></c><c r="B1"><f>FOOBARFN(1)</f><v>42</v></c><c r="C1" t="str"><f>CELL("filename")</f><v>file:///x.xlsx#$Notes</v></c></row>'));
    const orig = zipSync(z);
    for (const edit of [(b: ReturnType<typeof readXlsx>) => b[0].cells.set(key(1, 1), '11'), (b: ReturnType<typeof readXlsx>) => b[2].cells.set(key(1, 0), 'new note')]) {
      const book = readXlsx(orig); book.forEach((s, i) => { s.from = i; });
      const calc = bookCalc(() => book);
      edit(book);
      const saved = mergeXlsx(orig, writeXlsx(book, 'x', (s, r, c) => calc.value(s.name, r, c)), book);
      expect(cell(saved, 'xl/worksheets/sheet3.xml', 'B1')).toBe('<c r="B1"><f>FOOBARFN(1)</f><v>42</v></c>');
      expect(cell(saved, 'xl/worksheets/sheet3.xml', 'C1')).toBe('<c r="C1" t="str"><f>CELL("filename")</f><v>file:///x.xlsx#$Notes</v></c>');
    }
    /* no cell changed anywhere (a column width only): every saved answer stays, NOW() included */
    z['xl/worksheets/sheet3.xml'] = strToU8(strFromU8(z['xl/worksheets/sheet3.xml']).replace('</row>', '<c r="D1"><f>NOW()</f><v>1</v></c></row>'));
    const withNow = zipSync(z), book = readXlsx(withNow); book.forEach((s, i) => { s.from = i; });
    const calc = bookCalc(() => book);
    book[0].colW.set(6, 200);
    const saved = mergeXlsx(withNow, writeXlsx(book, 'x', (s, r, c) => calc.value(s.name, r, c)), book);
    expect(cell(saved, 'xl/worksheets/sheet3.xml', 'D1')).toBe('<c r="D1"><f>NOW()</f><v>1</v></c>');
  });
  it('a sheet not changed keeps its rows as written', () => {
    const orig = load('libreoffice-book.xlsx'), book = readXlsx(orig);
    book[0].cells.set(key(60, 10), 'PB edit');
    const S = parts(mergeXlsx(orig, writeXlsx(book, 'x'), book)), O = parts(orig);
    expect(strFromU8(S['xl/worksheets/sheet3.xml'])).toBe(strFromU8(O['xl/worksheets/sheet3.xml']));
  });
});
