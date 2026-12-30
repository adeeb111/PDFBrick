/* A conversion's receipt: the PDF made from a Word, PowerPoint or Excel file (or CSV) read back and set against the
   original. Rules only, on this PC. It says what it checked and what it did not: a check that passed is about the words
   and numbers, never "the PDF looks the same". */
import { onLinux } from '../core/system';
import { t, tn } from '../i18n/i18n';
import type { Unit } from '../search/extract';

export interface Check { id: 'words' | 'numbers' | 'added' | 'pages' | 'fonts'; ok: boolean; text: string; /** what is missing or odd, at most a few */ detail?: string[]; /** words: not one is missing (a pass allows 1 in 200) */ every?: boolean }
export interface Receipt { from: string; to: string; at: number; /** who laid it out */ engine?: 'office' | 'pdfbrick'; checks: Check[]; notChecked: string[]; /** what the conversion itself said it left out */ notes: string[] }

const MOST_SHOWN = 12;
/* places in the original that a PDF does not print: comments, the file's own name (a slide's speaker notes and a cell's
   comment are left out by printedUnits) */
const NOT_PRINTED = /^(Note|Notes|Comments|File name)\b/;
/* words split at a line's end in a PDF ("conver-\nsion") are one word */
const joinBroken = (s: string) => s.replace(/(\p{L})[-\u00AD]\s*\n\s*(\p{Ll})/gu, '$1$2');
const norm = (s: string) => s.normalize('NFKC').replace(/[’‘]/g, "'");

/** Words of two letters or more, lowercase, each with how many times it comes. */
export function wordCounts(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of norm(joinBroken(text)).toLowerCase().matchAll(/\p{L}[\p{L}\p{M}']*\p{L}/gu)) out.set(m[0], (out.get(m[0]) ?? 0) + 1);
  return out;
}
/* a number as written: an opening bracket or a minus before it, its digits with the marks inside (1,234.50, 1 234,50
   with a non-breaking space, 1'234), a minus after it ("125-", as some statements write a debit), a closing bracket.
   A plain space never joins digits: "12 34" is two numbers (two columns side by side) */
const NUMBER = /(?<![\p{L}\p{N}.,])(\(\s*)?([-−](?=\s?[$€£¥₹]?\s?\d))?\s?[$€£¥₹]?\s?(\d(?:[\d.,\u00A0\u202F\u2009']*\d)?)(-(?![\p{N}]))?(\s*\))?/gu;
/** A number's written form made exact: its sign, its whole part without the marks that group it and without leading
 *  zeros (an identifier that starts with 0, "00123", is kept as written), and its decimals without trailing zeros. As
 *  text, never as a JavaScript number: 9007199254740993 stays itself. "1,234.50", "1.234,5" and "1234.5" are one. */
export function exactNumber(digits: string, negative: boolean): string {
  let s = digits.replace(/[\u00A0\u202F\u2009']/g, '');
  const dots = (s.match(/\./g) ?? []).length, commas = (s.match(/,/g) ?? []).length;
  let whole = s, frac = '';
  if (dots && commas) { const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ','; const at = s.lastIndexOf(dec); whole = s.slice(0, at).replace(/[.,]/g, ''); frac = s.slice(at + 1); }
  else if (dots + commas === 1) {
    const at = s.search(/[.,]/), after = s.slice(at + 1);
    /* "1,234" or "1.234" groups thousands (the same file writes it the same way on both sides); "5.00", "3,5" are decimals */
    if (after.length === 3 && at <= 3 && !/^0/.test(s)) whole = s.replace(/[.,]/, ''); else { whole = s.slice(0, at); frac = after; }
  } else whole = s.replace(/[.,]/g, '');
  if (!(/^0\d/.test(whole) && !frac)) whole = whole.replace(/^0+(?=\d)/, '');
  frac = frac.replace(/0+$/, '');
  const v = frac ? `${whole}.${frac}` : whole;
  return negative && /[1-9]/.test(v) ? `-${v}` : v;
}
/** The numbers in some text with two digits or more as written ("5.00" counts, "7" does not), each in its exact form
 *  (exactNumber), with how many times it comes. A sign counts: -125 and 125 are two numbers. */
export function numberCounts(text: string): Map<string, number> {
  const out = new Map<string, number>();
  /* (a non-breaking or thin space that groups digits, "1 234", is kept as a grouping mark: the clean-up below would make
     it a plain space, which never joins numbers) */
  const kept = text.replace(/(\d)[\u00A0\u202F\u2009](?=\d{3}(?!\d))/g, "$1'");
  for (const m of norm(kept).matchAll(NUMBER)) {
    const [, open, minus, digits, after, close] = m;
    if (digits.replace(/\D/g, '').length < 2) continue;
    const k = exactNumber(digits, !!minus || !!after || (!!open && !!close));
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}
const textOf = (units: Unit[]) => units.filter(u => !u.drawn && !NOT_PRINTED.test(u.where)).map(u => u.text).join('\n');
const pct = (n: number) => `${Math.floor(n * 1000) / 10}%`;

/** The checks that need only the two texts and the PDF's pages: words, numbers, and pages with no words. */
export function compareText(from: Unit[], to: Unit[], pages: number): Check[] {
  const a = textOf(from), b = to.map(u => u.text).join('\n');
  const out: Check[] = [];
  const wa = wordCounts(a), wb = wordCounts(b);
  let all = 0, found = 0; const gone: [string, number][] = [];
  for (const [w, n] of wa) { all += n; const got = Math.min(n, wb.get(w) ?? 0); found += got; if (got < n) gone.push([w, n - got]); }
  if (!all) out.push({ id: 'words', ok: true, text: t('The original has no words to look for.') });
  else {
    const share = found / all, ok = share >= 0.995;
    /* telling words first ("northwind" says more than "the"), then the most missed */
    gone.sort((x, y) => Number(y[0].length > 3) - Number(x[0].length > 3) || y[1] - x[1]);
    out.push({ id: 'words', ok, every: found === all, text: ok ? t('{share} of the words are in the PDF.', { share: pct(share) }) : t('{share} of the words are in the PDF; {n} are not.', { share: pct(share), n: all - found }), detail: ok ? undefined : gone.slice(0, MOST_SHOWN).map(([w, n]) => (n > 1 ? `${w} ×${n}` : w)) });
  }
  const na = numberCounts(a), nb = numberCounts(b), lost: string[] = [], added: string[] = [];
  let nums = 0, less = 0, more = 0;
  for (const [v, n] of na) { nums += n; const got = nb.get(v) ?? 0; if (got < n) { less += n - got; lost.push(n - got > 1 ? `${v} ×${n - got}` : v); } }
  /* (a PDF numbers its pages: page numbers the original does not have are not counted as added. A header, a footer or a
     table's first row comes again on every page: as many times as there are pages is not added either) */
  for (const [v, n] of nb) { const over = n - (na.get(v) ?? 0) * Math.max(1, pages); if (over > 0 && !(/^\d+$/.test(v) && Number(v) <= pages)) { more += over; added.push(over > 1 ? `${v} ×${over}` : v); } }
  if (nums) out.push({ id: 'numbers', ok: !lost.length, text: lost.length ? tn(less, '{n} number from the original is not in the PDF.', '{n} numbers from the original are not in the PDF.') : tn(nums, 'The {n} number in the original is in the PDF.', 'All {n} numbers in the original are in the PDF.'), detail: lost.length ? lost.slice(0, MOST_SHOWN) : undefined });
  if (added.length) out.push({ id: 'added', ok: false, text: tn(more, '{n} number in the PDF is not in the original.', '{n} numbers in the PDF are not in the original.'), detail: added.slice(0, MOST_SHOWN) });
  const worded = new Set(to.filter(u => u.text.trim() && u.page).map(u => u.page!));
  const bare = Array.from({ length: pages }, (_, i) => i + 1).filter(p => !worded.has(p));
  out.push({ id: 'pages', ok: !bare.length || !all, text: bare.length ? tn(bare.length, '{n} of {pages} pages has no words (blank, or only a picture).', '{n} of {pages} pages have no words (blank, or only pictures).', { pages }) : tn(pages, '{n} page, each with words.', '{n} pages, each with words.'), detail: bare.length ? bare.slice(0, MOST_SHOWN).map(p => t('Page {n}', { n: p })) : undefined });
  return out;
}

/** The original's words as a PDF prints them: slides without their speaker notes; a sheet's cells without their
 *  comments, each number as its format shows it (46082 as a date, 0.256 as 25.6%), as long as it is the number the file
 *  holds; a CSV cell by cell (in "Pen,12,1.50" the commas are not part of the numbers). */
export async function printedUnits(name: string, bytes: Uint8Array): Promise<Unit[]> {
  const { textUnits } = await import('../search/extract'), { wordsOfBytes } = await import('../search/folders');
  if (/\.(pptx|ppsx)$/i.test(name)) return textUnits(name.replace(/\.ppsx$/i, '.pptx'), bytes, true);
  if (/\.(csv|tsv)$/i.test(name)) return (await import('../office/delimited')).readTable(bytes, name).rows.map((r, i) => ({ where: `Line ${i + 1}`, text: r.join('\n') }));
  const units = await wordsOfBytes(name, bytes);
  if (!/\.(xlsx|xlsm)$/i.test(name)) return units;
  const { readXlsx } = await import('../office/sheet-io'), { bookCalc, shownText } = await import('../office/book-calc');
  const book = readXlsx(bytes), calc = bookCalc(() => book), sheets = new Map(book.map(b => [b.name, b])), seen = new Set<string>();
  return units.filter(u => !seen.has(u.where) && !!seen.add(u.where)).map(u => {
    const m = /^(.*) · ([A-Z]+)(\d+)$/s.exec(u.where), sheet = m && sheets.get(m[1]), n = Number(u.text);
    if (!sheet || !u.text.trim() || !Number.isFinite(n)) return u;
    const r = Number(m[3]) - 1, c = [...m[2]].reduce((x, ch) => x * 26 + ch.charCodeAt(0) - 64, 0) - 1, v = calc.value(sheet.name, r, c);
    return typeof v === 'number' && Math.abs(v - n) <= Math.abs(n) * 1e-9 ? { ...u, text: shownText(calc, sheet, r, c) } : u;
  });
}

/** What a receipt does not look at, said every time. */
export const NOT_CHECKED = () => [t('how the pages look (layout, colours, spacing)'), t('pictures and charts'), t('links'), t('the shape of tables')];

/** Reads the PDF back and checks it against the original (`from`'s name and bytes). */
export async function checkConversion(from: { name: string; bytes: Uint8Array }, pdf: { name: string; bytes: Uint8Array }, o: { engine?: 'office' | 'pdfbrick'; notes?: string[] } = {}): Promise<Receipt> {
  const { wordsOfBytes } = await import('../search/folders');
  const { PDFDocument } = await import('pdf-lib');
  const [src, out, doc] = await Promise.all([printedUnits(from.name, from.bytes), wordsOfBytes(pdf.name, pdf.bytes), PDFDocument.load(pdf.bytes, { updateMetadata: false, ignoreEncryption: true })]);
  const checks = compareText(src, out, doc.getPageCount());
  try {
    const { fontsOf } = await import('./font-doctor');
    const off = [...(await fontsOf(pdf.bytes))].filter(([, f]) => !f.embedded && !f.standard).map(([n]) => n);
    checks.push({ id: 'fonts', ok: !off.length, text: off.length ? tn(off.length, '{n} font is not in the PDF: another PC may show other letters.', '{n} fonts are not in the PDF: another PC may show other letters.') : t('Every font is in the PDF.'), detail: off.length ? off.slice(0, MOST_SHOWN) : undefined });
  } catch { /* fonts not readable: said under what was not checked */ }
  const notChecked = NOT_CHECKED();
  if (!checks.some(c => c.id === 'fonts')) notChecked.unshift(t('fonts'));
  return { from: from.name, to: pdf.name, at: Date.now(), engine: o.engine, checks, notChecked, notes: o.notes ?? [] };
}

/** The receipt as plain text, to copy or keep. */
export function receiptText(r: Receipt): string {
  const lines = [t('Conversion check: {from} → {to}', { from: r.from, to: r.to }), new Date(r.at).toLocaleString()];
  if (r.engine) lines.push(r.engine === 'office' ? (onLinux() ? t('Laid out by LibreOffice') : t('Laid out by Microsoft Office or LibreOffice')) : t('Laid out by PDFBrick'));
  for (const c of r.checks) { lines.push(`${c.ok ? '✓' : '!'} ${c.text}`); if (c.detail) lines.push(`    ${c.detail.join(', ')}`); }
  for (const n of r.notes) lines.push(`! ${n}`);
  lines.push(`${t('Not checked:')} ${r.notChecked.join(', ')}`);
  return lines.join('\n');
}
/** Whether anything in a receipt needs a look. */
export const needsLook = (r: Receipt) => r.checks.some(c => !c.ok) || r.notes.length > 0;
