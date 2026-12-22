// Document unit tests: conditions a document must meet before it goes out, kept inside the file itself (a PDF keeps
// them in its catalogue; a Word or PowerPoint file saved here carries its PDF, and them with it), so they travel with
// the document to whoever works on it next. Each test is a rule the Terminal's check already knows (pages, text, size,
// fonts…), a reading of the document (its totals add up, its dates agree, its references point somewhere, a section
// is there), or a value condition ("Total <= 10,000"). Print, Share and Save as run them: a failing test stops the
// document going out unless the person says to publish anyway, which is noted in the file.
import { PDFDocument, PDFName, PDFHexString, PDFString } from 'pdf-lib';
import type { Operation } from '../core/controller';
import type { CheckPage, Consistency } from './consistency';
import { pairsIn, keyOf } from './collect';
import { readNumber, sameUnit } from './amount';
import { isoDate } from '../database/model';
import { looksSigned } from './looks-signed';
import { t } from '../i18n/i18n';

/** One test: its kind, and the value it needs (a page count, a text, a heading, a condition). */
export interface Test { k: string; v?: string }
/** A time the document went out with tests failing, because the person said so. */
export interface Override { at: string; failed: string[]; how: string }
export interface Tests { tests: Test[]; overrides: Override[] }

/** The kinds: [id, needs a value]. Those the Terminal's check knows are run by it; the rest read the document. */
export const KINDS: [string, boolean][] = [
  ['totals', false], ['dates', false], ['refs', false], ['section', true], ['value', true],
  ['contains', true], ['pages', true], ['min-pages', true], ['max-pages', true], ['max-size', true],
  ['fonts-embedded', false], ['no-javascript', false], ['no-metadata', false], ['signed', false], ['fields-filled', false],
];
const BY_CHECK = new Set(['contains', 'pages', 'min-pages', 'max-pages', 'max-size', 'fonts-embedded', 'no-javascript', 'no-metadata', 'signed', 'fields-filled']);
const KEY = PDFName.of('PDFBrickTests');
/** How many tests a file may have: one more is refused, never dropped. */
export const MAX = 200;
/** Stands for tests that are in the file but cannot be read: it always fails, until the person removes it. */
export const UNREADABLE = 'unreadable';

/** A value condition read: a label, how it compares, and what with. */
export function condition(v: string): { label: string; op: '<' | '<=' | '=' | '>=' | '>' | '!='; want: string } | null {
  const m = /^(.+?)\s*(<=|>=|!=|≠|≤|≥|=|<|>)\s*(.+)$/.exec(v.trim()); if (!m || !m[1].trim() || !m[3].trim()) return null;
  const op = ({ '≤': '<=', '≥': '>=', '≠': '!=' } as Record<string, string>)[m[2]] ?? m[2];
  return { label: m[1].trim(), op: op as '<', want: m[3].trim() };
}

/** Whether a test is well formed (its value read as its kind needs). */
export function valid(x: Test): boolean {
  const k = KINDS.find(z => z[0] === x.k); if (!k) return false;
  if (!k[1]) return x.v === undefined;
  const v = (x.v ?? '').trim(); if (!v || v.length > 200) return false;
  if (/pages$/.test(x.k)) return /^[1-9]\d{0,5}$/.test(v);
  if (x.k === 'max-size') return /^\d+(?:[.,]\d+)?\s*(?:b|kb|mb|gb)?$/i.test(v);
  if (x.k === 'value') return condition(v) !== null;
  return true;
}

/** Whether the raw file has a word in it, for a file that cannot be opened to look properly. */
function has(bytes: Uint8Array, word: string): boolean {
  const w = [...word].map(x => x.charCodeAt(0));
  for (let i = bytes.indexOf(w[0]); i >= 0; i = bytes.indexOf(w[0], i + 1)) if (w.every((x, k) => bytes[i + k] === x)) return true;
  return false;
}

/** The tests a PDF keeps. One this version does not know, or that is not well formed, is kept as it is (it fails, with
 *  the reason, rather than being skipped); tests that cannot be read at all come back as one UNREADABLE test. */
export async function readTests(bytes: Uint8Array): Promise<Tests> {
  const lost: Tests = { tests: [{ k: UNREADABLE }], overrides: [] };
  let pdf: PDFDocument;
  try { pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }); }
  catch { return has(bytes, 'PDFBrickTests') ? lost : { tests: [], overrides: [] }; }
  try {
    if (!pdf.catalog.has(KEY)) return { tests: [], overrides: [] };
    const raw = pdf.catalog.lookup(KEY);
    if (!(raw instanceof PDFString || raw instanceof PDFHexString)) return lost;
    const o = JSON.parse(raw.decodeText()) as Partial<Tests>;
    if (!o || typeof o !== 'object' || (o.tests !== undefined && !Array.isArray(o.tests)) || (o.tests?.length ?? 0) > 5000) return lost;
    const shaped = (x: unknown): x is Test => !!x && typeof (x as Test).k === 'string' && ((x as Test).v === undefined || typeof (x as Test).v === 'string');
    const all = o.tests ?? [], tests = all.filter(shaped);
    return {
      tests: tests.length < all.length && !tests.some(x => x.k === UNREADABLE) ? [...tests, { k: UNREADABLE }] : tests,
      overrides: (Array.isArray(o.overrides) ? o.overrides : []).filter((x): x is Override => !!x && typeof x.at === 'string' && Array.isArray(x.failed)),
    };
  } catch { return lost; }
}

/** The change that keeps these tests in the PDF (an undoable step like any other). */
export function writeTests(next: Tests, label: string): Operation {
  return {
    kind: 'tests', label,
    async run(bytes) {
      const pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
      if (!next.tests.length && !next.overrides.length) pdf.catalog.delete(KEY);
      else pdf.catalog.set(KEY, PDFHexString.fromText(JSON.stringify({ tests: next.tests, overrides: next.overrides })));
      return pdf.save({ useObjectStreams: false });
    },
  };
}

export interface Result { test: Test; ok: boolean; why: string }

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
/** Every value a label has in the document: "Label: value" in a sentence, or a table row whose first cell is it. */
export function valuesIn(pages: CheckPage[], label: string): string[] {
  const want = keyOf(label), out = new Set<string>();
  for (const p of pages) {
    for (const para of p.paras) for (const x of pairsIn(para.text)) if (keyOf(x.label) === want) out.add(x.value);
    for (const tb of p.tables) for (const r of tb) if (r[0] && keyOf(r[0]) === want) { const v = [...r.slice(1)].reverse().find(c => c.trim()); if (v) out.add(v.trim()); }
  }
  return [...out];
}
export const valueIn = (pages: CheckPage[], label: string): string | null => valuesIn(pages, label)[0] ?? null;

/* a date that can be read one way only: "03/04/2026" is two dates, so it is not compared */
const DATE = (s: string) => { const d = isoDate(s.trim(), null); return d ? Date.parse(d) : null; };
/* an amount with its unit: a currency or %, or a word after it ("5 km", "12 months") */
function measure(s: string): { value: number; unit: string; word: string } | null {
  const n = readNumber(s); if (n) return { value: n.value, unit: n.unit, word: '' };
  const m = /^(.*\d)\s*(\p{L}[\p{L}\p{M}²³/]{0,20})$/u.exec(s.trim()), v = m && readNumber(m[1]);
  return v ? { value: v.value, unit: v.unit, word: m![2].toLowerCase() } : null;
}
/** How a value compares with the one wanted: as numbers when both read as one in the same unit, as dates when both do;
 *  words are only the same or not. null: they cannot be compared ("TBD" with 10,000, $ with €, 03/04/2026 with a date). */
export function compared(have: string, op: string, want: string): boolean | null {
  const a = measure(have), b = measure(want);
  let x: number, y: number;
  if (a && b) {
    if (!sameUnit(a.unit, b.unit) || (a.word && b.word && a.word !== b.word) || (!a.word !== !b.word && !!(a.word ? b.unit : a.unit))) return op === '!=' ? true : op === '=' ? false : null;
    [x, y] = [a.value, b.value];
  } else {
    const d = DATE(have), e = DATE(want);
    if (d === null || e === null) return op === '=' ? norm(have) === norm(want) : op === '!=' ? (!a && !b ? norm(have) !== norm(want) : null) : null;
    [x, y] = [d, e];
  }
  switch (op) { case '<': return x < y; case '<=': return x <= y; case '>': return x > y; case '>=': return x >= y; case '!=': return x !== y; default: return x === y; }
}
/** Whether the value meets the condition; one that cannot be compared does not. */
export const compare = (have: string, op: string, want: string): boolean => compared(have, op, want) === true;

/* a heading without its number ("3. ", "2.1 ", "IV) ", "A. ") and its closing mark */
const title = (s: string) => norm(s).replace(/^(?:(?:section|article|chapter|part|annex|appendix)\s+)?(?:\d+(?:\.\d+)*[.):]?|[ivxlc]+[.)]|[a-z][.)])\s+(?=\S)/u, '').replace(/[\s:.]+$/u, '');

/** What the document-reading tests find, from a reading of the document (`said`: a sentence for a finding). */
export function readingTests(tests: Test[], read: { result: Consistency; pages: CheckPage[] }, said: (k: string, v: Record<string, string | number>) => string): Map<Test, Result> {
  const out = new Map<Test, Result>(), f = read.result.findings;
  const text = read.pages.some(p => p.paras.some(q => q.text.trim()) || p.tables.length);
  for (const x of tests) {
    if (!valid(x)) continue;
    /* a scan with no text passes nothing: there was nothing to read */
    if (!text) { out.set(x, { test: x, ok: false, why: said('no-text', {}) }); continue; }
    if (x.k === 'totals') {
      const bad = f.filter(z => z.id === 'total' && z.level === 'bad'), none = !bad.length && !read.result.passed.totals;
      out.set(x, { test: x, ok: !bad.length && !none, why: bad.length ? said('totals', { n: bad.length, page: bad[0].page }) : none ? said('no-totals', {}) : '' });
    }
    if (x.k === 'dates') { const bad = f.filter(z => z.id === 'date'); out.set(x, { test: x, ok: !bad.length, why: bad.length ? said('dates', { n: bad.length, page: bad[0].page }) : '' }); }
    if (x.k === 'refs') { const bad = f.filter(z => z.id === 'page' || z.id === 'label'); out.set(x, { test: x, ok: !bad.length, why: bad.length ? said('refs', { n: bad.length, page: bad[0].page }) : '' }); }
    if (x.k === 'section') {
      /* the whole heading: "No terms and conditions apply" is not the section Terms and conditions */
      const want = title(x.v!);
      const ok = read.pages.some(p => p.paras.some(q => title(q.text) === want || norm(q.text) === norm(x.v!)));
      out.set(x, { test: x, ok, why: ok ? '' : said('section', { name: x.v! }) });
    }
    if (x.k === 'value') {
      /* a label said more than once with different values: each must meet the condition */
      const c = condition(x.v!)!, all = valuesIn(read.pages, c.label), want = `${c.op} ${c.want}`;
      const have = all.find(v => !compare(v, c.op, c.want));
      out.set(x, !all.length ? { test: x, ok: false, why: said('value-missing', { label: c.label }) } : have === undefined ? { test: x, ok: true, why: '' } : { test: x, ok: false, why: said(compared(have, c.op, c.want) === null ? 'value-unlike' : 'value', { label: c.label, have, want }) });
    }
  }
  return out;
}

/** Which tests the Terminal's check runs. */
export const byCheck = (x: Test) => BY_CHECK.has(x.k);

/** Whether the PDF carries a signature (tests are not written into it: rewriting it would break the signature). */
export async function isSigned(bytes: Uint8Array): Promise<boolean> {
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
    return pdf.getForm().getFields().some(f => f.acroField.dict.get(PDFName.of('FT')) === PDFName.of('Sig') && !!f.acroField.dict.get(PDFName.of('V')));
  } catch { return looksSigned(bytes); }
}

/** With no window to look at (a script, an AI app): what to say when a result no longer carries the signatures of the files
 *  it was made from; '' when none was signed, or it is still as it was signed (only added to at its end). */
export async function signatureLost(from: Uint8Array[], made: Uint8Array): Promise<string> {
  const pdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
  const kept = (b: Uint8Array) => b.length <= made.length && b.every((x, i) => x === made[i]);
  if (!pdf(made)) return '';
  for (const b of from) if (pdf(b) && looksSigned(b) && !kept(b) && await isSigned(b)) return t('The file is signed: the copy is saved anew, so its signatures no longer match it.');
  return '';
}
