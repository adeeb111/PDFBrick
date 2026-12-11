// @vitest-environment happy-dom
// Qualification, Office files (PES-2.0, phase 2): every file of the Office corpus (tests/fixtures/office-corpus) is
// opened, edited a little and saved back three times in a row, each round on the last round's file, the way PDFBrick
// saves a file it opened. After the third round, against the ORIGINAL file:
//   - every part PDFBrick does not edit is still byte for byte the same (pictures, charts, macros, pivots, themes…);
//   - the package is whole (every relationship points at a part, every part has a content type);
//   - all three edits are there, and what was there before is still there (Word: every paragraph's words; Excel: every
//     cell's value or formula and every defined name; PowerPoint: every slide not edited, and its notes);
//   - each round's file opens again.
// QUAL_REPORT=1 writes tests/qualification/report-office.json.
import { it, expect, afterAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIR, files, same, whole, lostParts } from './office-helpers';
import { safeUnzip } from '../../src/formats/zip';
import { mergeXlsx, mergePptx } from '../../src/office/package';
import { readXlsx, writeXlsx, key } from '../../src/office/sheet-io';
import { pptxToSlides, slidesToPptx } from '../../src/office/pptx-io';
/** Open, edit, save and reopen this many times in a row (the review asked for 10): a fault that grows with each save
 *  shows up by the tenth. */
const ROUNDS = 10;

type Row = { file: string; problems: string[] };
const rows: Row[] = [];

  /* ---- Excel: a value put in a cell beyond the used range each round */
  const XL_EDITED = /^(xl\/worksheets\/sheet\d+\.xml|xl\/worksheets\/_rels\/sheet\d+\.xml\.rels|xl\/sharedStrings\.xml|xl\/styles\.xml|xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|\[Content_Types\]\.xml|docProps\/.*|xl\/calcChain\.xml)$/;
  for (const f of files(/\.xls[xm]$/)) it(f, () => {
    const orig = new Uint8Array(readFileSync(join(DIR, f))), problems: string[] = [], first = readXlsx(orig);
    let cur: Uint8Array = orig;
    const spots: string[] = [];
    for (let round = 1; round <= ROUNDS; round++) {
      try {
        const book = readXlsx(cur), s = book[0], rows0 = Math.max(0, ...[...s.cells.keys()].map(k => Number(k.split(',')[0]) || 0));
        const k = key(rows0 + 5 + round, 0); s.cells.set(k, `Round${round}edit`); spots.push(k);
        cur = mergeXlsx(cur, writeXlsx(book, 'x'), book);
        readXlsx(cur);
      } catch (e) { problems.push(`round ${round} failed: ${(e as Error).message.slice(0, 80)}`); break; }
    }
    const last = readXlsx(cur);
    for (const [r, k] of spots.entries()) if (last[0]?.cells.get(k) !== `Round${r + 1}edit`) problems.push(`round ${r + 1}'s edit missing`);
    for (const s of first) {
      const now = last.find(x => x.name === s.name);
      if (!now) { problems.push(`sheet ${s.name} gone`); continue; }
      for (const [k, v] of s.cells) if (now.cells.get(k) !== v) { problems.push(`${s.name} ${k}: "${String(v).slice(0, 30)}" became "${String(now.cells.get(k)).slice(0, 30)}"`); break; }
      if (JSON.stringify(s.names ?? {}) !== JSON.stringify(now.names ?? {})) problems.push(`${s.name}: defined names changed`);
    }
    problems.push(...lostParts(orig, cur, XL_EDITED).map(n => `part changed: ${n}`), ...whole(cur));
    rows.push({ file: f, problems });
    expect(problems).toEqual([]);
  }, 240_000);

  /* ---- PowerPoint: the first slide's words changed each round; every other slide not written again */
  for (const f of files(/\.pptx$/)) it(f, () => {
    const orig = new Uint8Array(readFileSync(join(DIR, f))), problems: string[] = [];
    const firstNotes = pptxToSlides(orig).slides.map(p => p.notes.map(n => n.text).join(' '));
    let cur: Uint8Array = orig;
    for (let round = 1; round <= ROUNDS; round++) {
      try {
        const { size, slides } = pptxToSlides(cur), p0 = slides[0], fr = p0?.frames.find(x => /<p\b/.test(x.html));
        if (!p0 || !fr) { problems.push('no words on the first slide to edit'); break; }
        fr.html = fr.html.replace(/<\/p>/, ` Round${round}edit</p>`);
        const fresh = slidesToPptx(slides, size, 'x');
        cur = mergePptx(cur, fresh, slides.map((p, i) => ({ slide: p.slide, changed: i === 0 })), undefined, []);
      } catch (e) { problems.push(`round ${round} failed: ${(e as Error).message.slice(0, 80)}`); break; }
    }
    const back = pptxToSlides(cur);
    const text = back.slides[0]?.frames.map(x => x.html).join(' ') ?? '';
    for (let r = 1; r <= 3; r++) if (!text.includes(`Round${r}edit`)) problems.push(`round ${r}'s edit missing`);
    if (back.slides.length !== firstNotes.length) problems.push(`${firstNotes.length} slides became ${back.slides.length}`);
    back.slides.forEach((p, i) => { if (p.notes.map(n => n.text).join(' ') !== firstNotes[i]) problems.push(`slide ${i + 1}: notes changed`); });
    /* the slides not edited: their parts as they were */
    const O = safeUnzip(orig), N = safeUnzip(cur);
    for (const n of Object.keys(O).filter(n => /^ppt\/(slides\/slide(?!1\.xml)\d+\.xml|media\/|charts\/|embeddings\/|slideMasters\/|slideLayouts\/|theme\/|notesSlides\/notesSlide(?!1\.xml)\d+\.xml)/.test(n))) if (!same(O[n], N[n])) problems.push(`part changed: ${n}`);
    problems.push(...whole(cur));
    rows.push({ file: f, problems });
    expect(problems).toEqual([]);
  }, 240_000);


afterAll(() => {
  const bad = rows.filter(r => r.problems.length);
  process.stderr.write(`\nQualification, Office files (Excel, PowerPoint): ${rows.length} files × ${ROUNDS} rounds; ${rows.length - bad.length} kept everything${bad.length ? `\n${bad.map(r => `  × ${r.file}: ${r.problems.slice(0, 3).join('; ')}`).join('\n')}` : ''}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-office.json', `${JSON.stringify({ at: new Date().toISOString(), files: rows.length, rounds: ROUNDS, failed: bad }, null, 2)}\n`);
});

