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
import { readNumber } from './amount';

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
const MAX = 60;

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

/** The tests a PDF keeps (none when it keeps none, or something unreadable). */
export async function readTests(bytes: Uint8Array): Promise<Tests> {
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
    const raw = pdf.catalog.lookupMaybe(KEY, PDFString, PDFHexString);
    if (!raw) return { tests: [], overrides: [] };
    const o = JSON.parse(raw.decodeText()) as Partial<Tests>;
    return {
      tests: (Array.isArray(o.tests) ? o.tests : []).filter((x): x is Test => !!x && typeof x.k === 'string' && (x.v === undefined || typeof x.v === 'string') && valid(x)).slice(0, MAX),
      overrides: (Array.isArray(o.overrides) ? o.overrides : []).filter((x): x is Override => !!x && typeof x.at === 'string' && Array.isArray(x.failed)).slice(-20),
    };
  } catch { return { tests: [], overrides: [] }; }
}

/** The change that keeps these tests in the PDF (an undoable step like any other). */
export function writeTests(next: Tests, label: string): Operation {
  return {
    kind: 'tests', label,
    async run(bytes) {
      const pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
      if (!next.tests.length && !next.overrides.length) pdf.catalog.delete(KEY);
      else pdf.catalog.set(KEY, PDFHexString.fromText(JSON.stringify({ tests: next.tests.slice(0, MAX), overrides: next.overrides.slice(-20) })));
      return pdf.save({ useObjectStreams: false });
    },
  };
}

export interface Result { test: Test; ok: boolean; why: string }

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
/** The value a label has in the document: "Label: value" in a sentence, or a table row whose first cell is it. */
export function valueIn(pages: CheckPage[], label: string): string | null {
  const want = keyOf(label);
  for (const p of pages) {
    for (const para of p.paras) for (const x of pairsIn(para.text)) if (keyOf(x.label) === want) return x.value;
    for (const tb of p.tables) for (const r of tb) if (r[0] && keyOf(r[0]) === want) { const v = [...r.slice(1)].reverse().find(c => c.trim()); if (v) return v.trim(); }
  }
  return null;
}
const DATE = (s: string) => { const d = Date.parse(s); return Number.isFinite(d) ? d : null; };
/** A value compared as a number when both sides read as one, a date when both do, else as text. */
export function compare(have: string, op: string, want: string): boolean {
  const a = readNumber(have)?.value ?? null, b = readNumber(want)?.value ?? null;
  const [x, y] = a !== null && b !== null ? [a, b] : DATE(have) !== null && DATE(want) !== null ? [DATE(have)!, DATE(want)!] : [norm(have), norm(want)];
  switch (op) { case '<': return x < y; case '<=': return x <= y; case '>': return x > y; case '>=': return x >= y; case '!=': return x !== y; default: return x === y; }
}

/** What the document-reading tests find, from a reading of the document (`said`: a sentence for a finding). */
export function readingTests(tests: Test[], read: { result: Consistency; pages: CheckPage[] }, said: (k: string, v: Record<string, string | number>) => string): Map<Test, Result> {
  const out = new Map<Test, Result>(), f = read.result.findings;
  for (const x of tests) {
    if (x.k === 'totals') { const bad = f.filter(z => z.id === 'total' && z.level === 'bad'); out.set(x, { test: x, ok: !bad.length, why: bad.length ? said('totals', { n: bad.length, page: bad[0].page }) : '' }); }
    if (x.k === 'dates') { const bad = f.filter(z => z.id === 'date'); out.set(x, { test: x, ok: !bad.length, why: bad.length ? said('dates', { n: bad.length, page: bad[0].page }) : '' }); }
    if (x.k === 'refs') { const bad = f.filter(z => z.id === 'page' || z.id === 'label'); out.set(x, { test: x, ok: !bad.length, why: bad.length ? said('refs', { n: bad.length, page: bad[0].page }) : '' }); }
    if (x.k === 'section') {
      const want = norm(x.v!);
      const ok = read.pages.some(p => p.paras.some(q => (q.heading ? norm(q.text).includes(want) : norm(q.text) === want)));
      out.set(x, { test: x, ok, why: ok ? '' : said('section', { name: x.v! }) });
    }
    if (x.k === 'value') {
      const c = condition(x.v!)!, have = valueIn(read.pages, c.label);
      out.set(x, have === null ? { test: x, ok: false, why: said('value-missing', { label: c.label }) } : { test: x, ok: compare(have, c.op, c.want), why: compare(have, c.op, c.want) ? '' : said('value', { label: c.label, have, want: `${c.op} ${c.want}` }) });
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
  } catch { return false; }
}
