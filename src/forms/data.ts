// Form answers in and out: JSON (name to answer), CSV (field names as the header row, one row of answers; Excel opens
// it), and XFDF (the XML form-data file other PDF programs read and write).
import { parseSafeXml } from '../formats/zip';
import { t } from '../i18n/i18n';
import { readFdf } from './xfa';

export type Answers = Record<string, string>;

/* (control characters cannot be in XML at all) */
const xmlEsc = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toJson(a: Answers) { return JSON.stringify(a, null, 2); }
/* text a spreadsheet would run as a formula (=, +, -, @ first) gets a ' in front, as the Sheets export does; answers
   come from forms other people filled. A plain number such as -5 is left alone. Bringing answers back in takes the '
   off again. */
const risky = (s: string) => /^'*\s*[=+\-@\t\r]/.test(s) && !/^\s*[+-]?[\d.,]+$/.test(s);
export function toCsv(rows: Answers[]) {
  const names = [...new Set(rows.flatMap(r => Object.keys(r)))];
  /* a tab is quoted too: reading a CSV back takes a tab as a separator */
  const cell = (raw: string) => { const s = risky(raw) ? `'${raw}` : raw; return /[",\t\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [names.map(cell).join(','), ...rows.map(r => names.map(n => cell(r[n] ?? '')).join(','))].join('\r\n');
}
/** `multi`: the lists with several items chosen (one a line), written as one value each, as other programs read them. */
export function toXfdf(a: Answers, file = '', multi: string[] = []) {
  const values = (k: string, v: string) => (multi.includes(k) ? v.split('\n') : [v]).map(x => `<value>${xmlEsc(x)}</value>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n  <fields>\n${Object.entries(a).map(([k, v]) => `    <field name="${xmlEsc(k)}">${values(k, v)}</field>`).join('\n')}\n  </fields>\n${file ? `  <f href="${xmlEsc(file)}"/>\n` : ''}</xfdf>\n`;
}

/** CSV text into rows of cells (quotes, doubled quotes and line breaks inside quotes handled). */
export function csvRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    /* (a quote inside a cell that did not start with one is only a quote) */
    if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === ',' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

/** Answers from a JSON, CSV (first row of answers), XFDF or FDF file. `more` is told how many other rows of answers a
 *  CSV file holds: a form takes one. */
export function readAnswers(name: string, bytes: Uint8Array, more?: (rows: number) => void): Answers {
  if (bytes.length > 50_000_000) throw new Error(t('The file is too large to be a form\u2019s answers (over 50 MB).'));
  if (/\.fdf$/i.test(name)) return readFdf(bytes);
  const text = new TextDecoder().decode(bytes).replace(/^﻿/, '');
  if (/\.json$/i.test(name)) {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(t('The JSON file should hold field names and answers, like {example}.', { example: '{"Name": "Adeeb"}' }));
    if (Object.values(v).some(x => Array.isArray(x) ? x.some(y => y && typeof y === 'object') : x && typeof x === 'object')) throw new Error(t('The JSON file should hold field names and answers, like {example}.', { example: '{"Name": "Adeeb"}' }));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? '' : Array.isArray(x) ? x.map(String).join('\n') : String(x)]));
  }
  if (/\.(xfdf|xml)$/i.test(name)) {
    // read like every other XML from elsewhere: a file that declares its own entities is refused
    let doc: Document;
    try { doc = parseSafeXml(text); }
    catch (e) { throw new Error(t('The XFDF file could not be read: {why}.', { why: (e as Error).message })); }
    if (doc.querySelector('parsererror')) throw new Error(t('The XFDF file could not be read.'));
    const out: Answers = {};
    // nested fields make dotted names (person.name), as in the PDF itself
    const walk = (el: Element, prefix: string, depth = 0) => {
      /* (no form is nested this deep) */
      if (depth > 200) return;
      for (const f of [...el.children].filter(c => c.localName === 'field')) {
        const n = prefix ? `${prefix}.${f.getAttribute('name') ?? ''}` : f.getAttribute('name') ?? '';
        // a list with several items chosen has one value each: kept one per line, as PDFBrick saves them
        const vs = [...f.children].filter(c => c.localName === 'value');
        if (vs.length && n) out[n] = vs.map(v => v.textContent ?? '').join('\n');
        walk(f, n, depth + 1);
      }
    };
    const fields = [...doc.documentElement.children].find(c => c.localName === 'fields') ?? [...doc.getElementsByTagNameNS('*', 'fields')][0];
    if (fields) walk(fields, '');
    return out;
  }
  const rows = csvRows(text);
  /* (a form saved with no answers: its header, and a row of blanks that is not kept as a row) */
  if (rows.length === 1 && /\r?\n[^\S\r\n]*[,\t]/.test(text)) return Object.fromEntries(rows[0].map(h => [h.trim(), '']).filter(([h]) => h));
  if (rows.length < 2) throw new Error(t('The CSV file needs a header row of field names and a row of answers.'));
  const unguard = (s: string) => s.startsWith("'") && risky(s.slice(1)) ? s.slice(1) : s;
  const out: Answers = {};
  rows[0].forEach((h, i) => {
    const k = unguard(h.trim()), v = unguard(rows[1][i] ?? '');
    if (!k) return;
    if (Object.hasOwn(out, k) && out[k] !== v) throw new Error(t('two columns are named {name}, with different answers', { name: k }));
    out[k] = v;
  });
  if (rows.length > 2) more?.(rows.length - 2);
  return out;
}
