// @vitest-environment happy-dom
// Qualification, Office files, Word (PES-2.0, phase 2): every file of the Office corpus (tests/fixtures/office-corpus) is
// opened, edited a little and saved back ten times in a row, each round on the last round's file, the way PDFBrick
// saves a file it opened. After the tenth round, against the ORIGINAL file:
//   - every part PDFBrick does not edit is still byte for byte the same (pictures, charts, macros, pivots, themes…);
//   - the package is whole (every relationship points at a part, every part has a content type);
//   - every round's edit is there, and what was there before is still there (Word: every paragraph's words; Excel: every
//     cell's value or formula and every defined name; PowerPoint: every slide not edited, and its notes);
//   - each round's file opens again.
// QUAL_REPORT=1 writes tests/qualification/report-office-word-2.json.
// Word has its own file: in the tests, happy-dom's DOMParser (the browser's stand-in) never frees a document it parsed
// (300 small parses hold 2.7 GB), and reading and writing Word parses HTML, so the Word rounds need a worker's memory
// to themselves (at ten rounds, two workers: this file takes the first half of the files, office-cycles-word-2 the
// rest). A browser frees them; this is the test's stand-in, not PDFBrick.
import { it, expect, afterAll } from 'vitest';
import { Window } from 'happy-dom';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIR, files, whole, lostParts, unusedMedia, grown } from './office-helpers';
import { mergeDocx } from '../../src/office/package';
import { docxToHtml, htmlToDocx, hfFileOf, HF_FILE } from '../../src/office/docx-io';
import { HF_KEYS } from '../../src/draw/model';
import { notesInOrder } from '../../src/office/hf-edit';
/** Open, edit, save and reopen this many times in a row (the review asked for 10): a fault that grows with each save
 *  shows up by the tenth. */
const ROUNDS = 10;
/** Which half of the Word files this file runs (see the note above). */
const HALF: number = 2;

type Row = { file: string; problems: string[] };
const rows: Row[] = [];

  /* ---- Word: a sentence added to the first paragraph each round */
  const WORD_EDITED = /^(word\/document\.xml|word\/_rels\/document\.xml\.rels|word\/styles\.xml|word\/numbering\.xml|word\/(footnotes|endnotes|comments|commentsExtended)\.xml|word\/_rels\/(footnotes|endnotes|comments)\.xml\.rels|\[Content_Types\]\.xml|docProps\/.*|word\/settings\.xml|word\/fontTable\.xml)$/;
  /* (the words of the HTML without parsing it: happy-dom's DOMParser keeps every document it parses, see the note above) */
  const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  const all = files(/\.docx$/), half = Math.ceil(all.length / 2);
  for (const f of HALF === 1 ? all.slice(0, half) : all.slice(half)) it(f, async () => {
    /* (a window of its own for each file, closed after it: the documents parsed in it are freed with it) */
    const win = new Window(), was = globalThis.DOMParser;
    globalThis.DOMParser = win.DOMParser as unknown as typeof DOMParser;
    try {
    const orig = new Uint8Array(readFileSync(join(DIR, f))), problems: string[] = [], firstWords = words(docxToHtml(orig).html);
    let cur: Uint8Array = orig, second: Uint8Array | undefined;
    for (let round = 1; round <= ROUNDS; round++) {
      if (round === 3) second = cur;
      try {
        const { html, page } = docxToHtml(cur), keep: Record<string, string> = {};
        for (const k of HF_KEYS) { const p = page.hf?.[k]?.part; if (p) keep[`word/${HF_FILE[k]}`] = p; for (const [sid, sc] of Object.entries(page.sects ?? {})) { const q = sc.hf?.[k]?.part; if (q) keep[`word/${hfFileOf(sid, k)}`] = q; } }
        /* notes not changed here stay the file's own, as the app saves them (office/saveas.ts) */
        const edited = html.replace(/<\/p>/, ` Round${round}edit.</p>`), keepNotes = { footnote: new Map<string, string>(), endnote: new Map<string, string>() };
        for (const { note, n } of notesInOrder(edited, page.notes ?? [])) if (note.orig) keepNotes[note.end ? 'endnote' : 'footnote'].set(String(n), note.orig);
        cur = mergeDocx(cur, htmlToDocx(edited, page, 'x'), keep, keepNotes);
      } catch (e) { problems.push(`round ${round} failed: ${(e as Error).message.slice(0, 80)}`); break; }
    }
    const after = words(docxToHtml(cur).html);
    for (let r = 1; r <= ROUNDS; r++) if (!after.includes(`Round${r}edit.`)) problems.push(`round ${r}'s edit missing`);
    /* every word that was there is still there, in order (the edits taken out) */
    if (after.replace(/ ?Round\d+edit\./g, '').replace(/\s+/g, ' ') !== firstWords.replace(/\s+/g, ' ')) problems.push('words before the edits changed');
    problems.push(...lostParts(orig, cur, WORD_EDITED).map(n => `part changed: ${n}`), ...whole(cur));
    /* no part grows from the second save on but the body, which takes each round's words (lists, styles, pictures
       and notes are not added again with each save), and no picture is left that nothing points at */
    if (second) problems.push(...grown(second, cur, /^(word\/document\.xml|docProps\/.*)$/).map(n => `part grows with each save: ${n}`));
    problems.push(...unusedMedia(cur).map(n => `picture nothing points at: ${n}`));
    rows.push({ file: f, problems });
    expect(problems).toEqual([]);
    } finally { globalThis.DOMParser = was; await win.happyDOM.close(); }
  }, 240_000);


afterAll(() => {
  const bad = rows.filter(r => r.problems.length);
  process.stderr.write(`\nQualification, Office files (Word): ${rows.length} files × ${ROUNDS} rounds; ${rows.length - bad.length} kept everything${bad.length ? `\n${bad.map(r => `  × ${r.file}: ${r.problems.slice(0, 3).join('; ')}`).join('\n')}` : ''}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-office-word-2.json', `${JSON.stringify({ at: new Date().toISOString(), files: rows.length, rounds: ROUNDS, failed: bad }, null, 2)}\n`);
});

