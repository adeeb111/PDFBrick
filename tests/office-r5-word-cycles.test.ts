// @vitest-environment happy-dom
/* A Word file with what Word itself writes (a floating text box next to a chart, links, bookmarks, fields, right-to-left
   text) opened and saved back the way the app does it (saveas.ts wordBytes: keep, bases, kept headers and notes),
   closed and reopened every time, ten times in a row: nothing may be copied, grow or move with each save. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx, picturesForWord, HF_FILE, hfFileOf, wordLang } from '../src/office/docx-io';
import { HF_KEYS } from '../src/draw/model';
import { notesInOrder } from '../src/office/hf-edit';

const FILE = join(__dirname, 'fixtures/office-r5/r5-features.docx');
const load = () => new Uint8Array(readFileSync(FILE));
const doc = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
const relsOf = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/_rels/document.xml.rels']);

/** One save as the app does it (saveas.ts wordBytes), from the file as it opens. */
async function save(cur: Uint8Array, edit: (html: string) => string = h => h): Promise<Uint8Array> {
  const d = docxToHtml(cur), p = d.page, html = edit(d.html);
  const fresh = htmlToDocx(await picturesForWord(html), { w: p.w, h: p.h, margin: p.margin, sides: p.sides, numbers: p.numbers, hf: p.hf, notes: p.notes, track: p.track, comments: p.comments, pageStart: p.pageStart, pageFmt: p.pageFmt, sects: p.sects, styles: p.styles, sources: p.sources, lang: p.lang }, 'x', { keep: true, bases: d.bases });
  const keep: Record<string, string> = {}, from: Record<string, string> = {};
  const note = (file: string, q?: { part?: string; from?: string }) => { if (q?.part) keep[`word/${file}`] = q.part; else if (q?.from) from[`word/${file}`] = q.from; };
  if (p.hf) for (const k of HF_KEYS) note(HF_FILE[k], p.hf[k]);
  for (const [sid, sc] of Object.entries(p.sects ?? {})) if (sc.hf) for (const k of HF_KEYS) note(hfFileOf(sid, k), sc.hf[k]);
  const keepNotes = { footnote: new Map<string, string>(), endnote: new Map<string, string>() };
  for (const { note: n, n: i } of notesInOrder(html, p.notes ?? [])) if (n.orig) keepNotes[n.end ? 'endnote' : 'footnote'].set(String(i), n.orig);
  return mergeDocx(cur, fresh, keep, keepNotes, { from, ...(p.lang ? { lang: wordLang(p.lang) } : {}) });
}
async function cycles(n: number, edit: (html: string, r: number) => string): Promise<Uint8Array[]> {
  const all: Uint8Array[] = [load()];
  for (let r = 1; r <= n; r++) all.push(await save(all[r - 1], h => edit(h, r)));
  return all;
}
const docPrIds = (x: string) => [...x.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => m[1]);

describe('Word: a paragraph holding a floating text box, with a chart in the paragraph after it', () => {
  for (const [what, re] of [['the box\'s words', /Sidebar box text Zorvex/], ['the paragraph\'s words', /Paragraph holding a floating text box\./]] as const)
    it(`edited (${what}) and saved ten times keeps one chart, with drawing ids unique`, async () => {
      const all = await cycles(10, (h, r) => h.replace(re, m => `${m} e${r}`));
      for (const b of all) {
        const x = doc(b);
        expect(x.match(/<c:chart\b/g) ?? []).toHaveLength(1);
        expect(x.match(/<w:txbxContent\b/g)!.length).toBe(doc(all[0]).match(/<w:txbxContent\b/g)!.length);
        const ids = docPrIds(x);
        expect(new Set(ids).size).toBe(ids.length);
      }
      expect(doc(all[10])).toContain('e10');
    }, 60_000);
});

describe('Word: links', () => {
  it('saved ten times with no edit, the relationships stay as they were', async () => {
    const all = await cycles(10, h => h);
    const ext = (b: Uint8Array) => (relsOf(b).match(/TargetMode="External"/g) ?? []).length;
    for (const b of all) expect(ext(b)).toBe(ext(all[0]));
    expect(relsOf(all[10]).length).toBeLessThanOrEqual(relsOf(all[1]).length);
  }, 60_000);
  it('a link in an edited paragraph is the file\'s own relationship again', async () => {
    const all = await cycles(3, (h, r) => h.replace(/Jane Customer/, m => `${m} e${r}`));
    const ext = (b: Uint8Array) => (relsOf(b).match(/TargetMode="External"/g) ?? []).length;
    for (const b of all) expect(ext(b)).toBe(ext(all[0]));
    for (const id of [...doc(all[3]).matchAll(/<w:hyperlink\b[^>]*\br:id="([^"]+)"/g)].map(m => m[1])) expect(relsOf(all[3])).toContain(`Id="${id}"`);
  }, 60_000);
});

describe('Word: a bookmark on some words of a paragraph, a cross-reference to it and a figure number', () => {
  it('the paragraph edited and saved five times: the bookmark still holds only its words, the figure number is a field', async () => {
    const all = await cycles(5, (h, r) => h.replace(/ and (?:e\d+ )?figure /, ` and e${r} figure `));
    for (const b of all.slice(1)) {
      const x = doc(b), id = /<w:bookmarkStart\b[^>]*\bw:name="Target1"[^>]*\bw:id="([^"]+)"|<w:bookmarkStart\b[^>]*\bw:id="([^"]+)"[^>]*\bw:name="Target1"/.exec(x);
      expect(id).toBeTruthy();
      const end = new RegExp(`<w:bookmarkEnd\\b[^>]*\\bw:id="${id![1] ?? id![2]}"`).exec(x)!;
      /* the bookmark ends right after its words, before the cross-reference (which would otherwise point at itself) */
      expect(x.slice(0, end.index)).toMatch(/Target paragraph\.<\/w:t><\/w:r>$/);
      expect(x.slice(id!.index, end.index)).not.toContain('REF Target1');
      expect(x).toMatch(/<w:instrText\b[^>]*> ?SEQ Figure \\\* ARABIC ?<\/w:instrText>|w:instr=" ?SEQ Figure \\\* ARABIC ?"/);
    }
    expect(doc(all[5])).toContain('e5 figure');
  }, 60_000);
});

describe('Word: right-to-left paragraphs edited', () => {
  it('saved five times, their Arabic and Hebrew words stay right-to-left runs in their own language', async () => {
    const all = await cycles(5, (h, r) => h.replace(/(مرحبا)(?: جديد\d+)?/, `$1 جديد${r}`).replace(/(שלום)(?: חדש\d+)?/, `$1 חדש${r}`));
    for (const b of all.slice(1)) {
      const runs = [...doc(b).matchAll(/<w:r>(<w:rPr>[\s\S]*?<\/w:rPr>)?<w:t\b[^>]*>([^<]*)<\/w:t><\/w:r>/g)];
      for (const [word, lang] of [['مرحبا', 'ar-SA'], ['دولار', 'ar-SA'], ['שלום', 'he-IL'], ['סוף', 'he-IL']]) {
        const r = runs.find(m => m[2].includes(word));
        expect(r, word).toBeTruthy();
        expect(r![1] ?? '', word).toContain('<w:rtl/>');
        expect(r![1] ?? '', word).toMatch(new RegExp(`<w:lang\\b[^>]*\\bw:bidi="${lang}"`));
      }
    }
    expect(doc(all[5])).toContain('مرحبا جديد5');
    expect(doc(all[5])).toContain('שלום חדש5');
  }, 60_000);
});
