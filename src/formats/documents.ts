// Text and documents that have no reader of their own elsewhere: plain text and code or configuration files (a
// router config, a log, YAML, a script) open as a Write document in a fixed-width face, kept exactly as written;
// RTF opens as a styled document; OpenDocument text (.odt) as a document and spreadsheets (.ods) as a sheet.
import { strFromU8 } from 'fflate';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const TEXT_EXTS = ['txt', 'text', 'log', 'cfg', 'conf', 'config', 'ini', 'toml', 'yaml', 'yml', 'env', 'properties', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'py', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'sql', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'rb', 'php', 'pl', 'lua', 'r', 'swift', 'kt', 'tf', 'dockerfile', 'gitignore', 'diff', 'patch', 'tex', 'rst', 'adoc'];

// ---------------------------------------------------------------- RTF
/** What a file had that did not come in, for its import note. */
export interface LeftOut { pictures?: number; tables?: number; notes?: number; comments?: number; hidden?: number; cut?: boolean }
const PAGE: Record<string, string> = { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252', 1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255', 1256: 'windows-1256', 1257: 'windows-1257', 1258: 'windows-1258' };
/* the encoding of a font's letters, by its \fcharset; 0, 1 and the symbols go by the file */
const CHARSET: Record<number, string> = { 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const WIDE = /^(shift_jis|gbk|euc-kr|big5)$/;
/** RTF as HTML: paragraphs, bold, italic, underline, line breaks, tabs and the usual escapes and Unicode characters.
 *  Pictures, tables and fonts are not read; a table's text comes in, a row a line (`left` counts them). */
export function rtfToHtml(rtf: string, left: LeftOut = {}): string {
  if (!/^\s*\{\\rtf/.test(rtf)) throw new Error('this is not an RTF file');
  const out: string[] = []; let para = '', i = 0;
  /* the encoding its \'xx letters are in: the one of the font they are set in, else the file's own (Western unless it
     says). In Japanese, Chinese and Korean a letter can take two of them */
  const own = PAGE[/\\ansicpg(\d+)/.exec(rtf.slice(0, 2000))?.[1] ?? ''] ?? 'windows-1252', fonts = new Map<number, string>();
  const table = rtf.indexOf('{\\fonttbl');
  if (table >= 0) {
    let end = table, deep = 0; for (; end < rtf.length; end++) { if (rtf[end] === '\\') end++; else if (rtf[end] === '{') deep++; else if (rtf[end] === '}' && !--deep) break; }
    for (const m of rtf.slice(table, end).matchAll(/\\f(\d+)(?:\s*\\(?!f\d)[a-z]+-?\d*)*?\s*\\fcharset(\d+)/g)) { const p = CHARSET[Number(m[2])]; if (p) fonts.set(Number(m[1]), p); }
  }
  const deff = Number(/\\deff(\d+)/.exec(rtf.slice(0, 2000))?.[1] ?? -1);
  const decoders = new Map<string, TextDecoder>(), decoderOf = (enc: string) => { let d = decoders.get(enc); if (!d) decoders.set(enc, d = new TextDecoder(enc)); return d; };
  const st = [{ b: false, i: false, u: false, skip: false, uc: 1, f: deff, hide: false, gone: false }];
  const cur = () => st[st.length - 1];
  let open = { b: false, i: false, u: false };
  const put = (s: string) => {
    if (cur().skip || !s) return;
    /* (words hidden in the file, and those taken out with changes tracked, are not words of the document) */
    if (cur().gone) return; if (cur().hide) { left.hidden = (left.hidden ?? 0) + s.length; return; }
    const want = cur();
    if (want.b !== open.b || want.i !== open.i || want.u !== open.u) {
      para += (open.u ? '</u>' : '') + (open.i ? '</i>' : '') + (open.b ? '</b>' : '');
      para += (want.b ? '<b>' : '') + (want.i ? '<i>' : '') + (want.u ? '<u>' : '');
      open = { b: want.b, i: want.i, u: want.u };
    }
    para += s;
  };
  const end = () => { para += (open.u ? '</u>' : '') + (open.i ? '</i>' : '') + (open.b ? '</b>' : ''); open = { b: false, i: false, u: false }; out.push(`<p>${para || '<br>'}</p>`); para = ''; };
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|headerl|headerr|headerf|footerl|footerr|footerf|ftnsep|ftnsepc|ftncn|aftnsep|aftnsepc|aftncn|footnote|annotation|listtable|listoverridetable|themedata|colorschememapping|datastore|latentstyles|rsidtbl|generator|xmlnstbl|mmathPr|fldinst)$/;
  while (i < rtf.length && out.length < 200_000) {
    const c = rtf[i];
    if (c === '{') { st.push({ ...cur() }); i++; continue; }
    if (c === '}') { if (st.length > 1) st.pop(); i++; continue; }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (c !== '\\') { put(esc(c)); i++; continue; }
    const nx = rtf[i + 1];
    if (nx === '\\' || nx === '{' || nx === '}') { put(esc(nx)); i += 2; continue; }
    if (nx === '*') { if (!cur().skip && /^\\\*\s*\\annotation\b/.test(rtf.slice(i, i + 20))) left.comments = (left.comments ?? 0) + 1; cur().skip = true; i += 2; continue; }
    if (nx === "'") { const code = parseInt(rtf.substr(i + 2, 2), 16); i += 4; if (!(code >= 0)) continue;
      const enc = fonts.get(cur().f) ?? own, pair = [code];
      /* (the second half of a letter: another \'xx, or a plain letter) */
      if (WIDE.test(enc) && code > 0x80 && code < 0xff && !(enc === 'shift_jis' && code >= 0xa0 && code < 0xe0)) { const two = /^\\'([0-9a-f]{2})/i.exec(rtf.slice(i, i + 4)); if (two) { pair.push(parseInt(two[1], 16)); i += 4; } else if (/^\\[\\{}]/.test(rtf.slice(i, i + 2))) { pair.push(rtf.charCodeAt(i + 1)); i += 2; } else if (/^[@-~]$/.test(rtf[i] ?? '') && !'\\{}'.includes(rtf[i])) pair.push(rtf.charCodeAt(i++)); }
      put(esc(decoderOf(enc).decode(new Uint8Array(pair)))); continue; }
    if (nx === '~') { put('&nbsp;'); i += 2; continue; }
    const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
    if (!m) { i += 2; continue; }
    const [w, word, arg] = m; i += w.length;
    const n = arg === undefined ? undefined : Number(arg);
    /* the next n bytes are a picture's or an object's own, not text */
    if (word === 'bin') { i += Math.max(0, n ?? 0); continue; }
    if (word === 'pict' && !cur().skip) left.pictures = (left.pictures ?? 0) + 1;
    /* (a note stands in its own group in the middle of the sentence it belongs to) */
    if (word === 'footnote' && !cur().skip) left.notes = (left.notes ?? 0) + 1;
    if (SKIP.test(word)) cur().skip = true;
    else if (word === 'trowd') { if (!cur().skip) left.tables = (left.tables ?? 0) + 1; }
    else if (word === 'cell' || word === 'nestcell') put('&emsp;');
    else if (word === 'row' || word === 'nestrow') { if (!cur().skip) end(); }
    else if (word === 'par') { if (!cur().skip) end(); }
    else if (word === 'page' || word === 'sect' || word === 'column') { if (!cur().skip && para) end(); }
    else if (word === 'line') put('<br>');
    else if (word === 'tab') put('&emsp;');
    else if (word === 'b') cur().b = n !== 0;
    else if (word === 'i') cur().i = n !== 0;
    else if (word === 'ul') cur().u = n !== 0;
    else if (word === 'ulnone') cur().u = false;
    else if (word === 'v') cur().hide = n !== 0;
    else if (word === 'deleted') cur().gone = n !== 0;
    else if (word === 'f' && n !== undefined) cur().f = n;
    else if (word === 'plain') { const c = cur(); c.b = c.i = c.u = c.hide = c.gone = false; c.f = deff; }
    else if (word === 'uc') cur().uc = n ?? 1;
    else if (word === 'u' && n !== undefined) { put(esc(String.fromCharCode(n < 0 ? n + 65536 : n))); i = past(rtf, i, cur().uc); }
    else if (word === 'emdash') put('—'); else if (word === 'endash') put('–'); else if (word === 'bullet') put('•');
    else if (word === 'lquote') put('‘'); else if (word === 'rquote') put('’'); else if (word === 'ldblquote') put('“'); else if (word === 'rdblquote') put('”');
  }
  if (para) end();
  if (out.length >= 200_000 && /[^{}\s]/.test(rtf.slice(i))) left.cut = true;
  return out.join('');
}

/** Past the n letters written after a \u for readers without Unicode: each a letter, an \'xx or a control word. */
function past(rtf: string, i: number, n: number): number {
  for (; n > 0 && i < rtf.length; n--) {
    if (rtf[i] === '{' || rtf[i] === '}') break;
    if (rtf[i] !== '\\') { i++; continue; }
    i += rtf[i + 1] === "'" ? 4 : /^\\[a-zA-Z]+-?\d* ?/.exec(rtf.slice(i, i + 40))?.[0].length ?? 2;
  }
  return i;
}

// ---------------------------------------------------------------- OpenDocument
const ODF_TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', ODF_TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
/** A table's own rows (in header and grouped rows too), not those of a table inside one of its cells. */
const rowsOf = (e: Element): Element[] => [...e.children].flatMap(x => (x.localName === 'table-row' ? [x] : /^table-(header-rows|rows|row-group)$/.test(x.localName) ? rowsOf(x) : []));
async function parts(bytes: Uint8Array): Promise<{ doc: Document; styles: Document | null }> {
  const { safeUnzip } = await import('./zip');
  const files = safeUnzip(bytes, { want: n => n === 'content.xml' || n === 'styles.xml' || n === 'mimetype', maxTotal: 200_000_000 }) as Record<string, Uint8Array>;
  const c = files['content.xml']; if (!c) throw new Error('this OpenDocument file has no content');
  const read = (b: Uint8Array) => {
    const x = strFromU8(b);
    /* no real one defines its own entities; they can grow a small file to gigabytes */
    if (/<!ENTITY/i.test(x)) throw new Error('the file defines text that grows as it is read, so it is not opened');
    return new DOMParser().parseFromString(x, 'application/xml');
  };
  return { doc: read(c), styles: files['styles.xml'] ? read(files['styles.xml']) : null };
}
const ODF_STYLE = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0', ODF_FO = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0';
/** Bold and italic as a style says them; not said: as the style it is based on, then as the text round it. */
interface Bi { b?: boolean; i?: boolean; from?: string }
/** OpenDocument text: headings, paragraphs, lists, tables, bold and italic by their styles (`left` counts what is not
 *  read). */
export async function odtToHtml(bytes: Uint8Array, left: LeftOut = {}): Promise<string> {
  const { doc, styles: named } = await parts(bytes);
  const styles = new Map<string, Bi>();
  for (const s of [named, doc].flatMap(d => (d ? [...d.getElementsByTagNameNS(ODF_STYLE, 'style')] : []))) {
    const tp = s.getElementsByTagNameNS(ODF_STYLE, 'text-properties')[0], weight = tp?.getAttributeNS(ODF_FO, 'font-weight'), slant = tp?.getAttributeNS(ODF_FO, 'font-style');
    const name = s.getAttributeNS(ODF_STYLE, 'name') ?? '', from = s.getAttributeNS(ODF_STYLE, 'parent-style-name');
    styles.set(name, { ...(weight ? { b: /bold|[6-9]00/.test(weight) } : {}), ...(slant ? { i: /italic|oblique/.test(slant) } : {}), ...(from ? { from } : {}) });
  }
  const lookOf = (e: Element, round: Bi): Bi => {
    let b: boolean | undefined, i: boolean | undefined, name: string | null | undefined = e.getAttributeNS(ODF_TEXT, 'style-name');
    for (let k = 0; name && k < 20; k++) { const s = styles.get(name); b ??= s?.b; i ??= s?.i; name = s?.from; }
    return { b: b ?? round.b, i: i ?? round.i };
  };
  /* the list styles that number, by name: the levels that do */
  const numbered = new Map<string, Set<string>>();
  for (const l of [named, doc].flatMap(d => (d ? [...d.getElementsByTagNameNS(ODF_TEXT, 'list-style')] : []))) numbered.set(l.getAttributeNS(ODF_STYLE, 'name') ?? '', new Set([...l.children].filter(x => x.localName === 'list-level-style-number' && x.getAttributeNS(ODF_STYLE, 'num-format')).map(x => x.getAttributeNS(ODF_TEXT, 'level') ?? '')));
  /* spans or lists nested past this come in as their plain text, so a deep file still opens */
  const DEEP = 200;
  const flat = (n: Node) => { let s = ''; const st: Node[] = [n]; while (st.length) { const x = st.pop()!; if (x.nodeType === 3) s += x.nodeValue ?? ''; else st.push(...[...x.childNodes].reverse()); } return esc(s); };
  const inline = (n: Node, look: Bi, d = 0): string => {
    if (d > DEEP) return flat(n);
    if (n.nodeType === 3) { const s = esc(n.nodeValue ?? ''); return s && `${look.b ? '<b>' : ''}${look.i ? '<i>' : ''}${s}${look.i ? '</i>' : ''}${look.b ? '</b>' : ''}`; }
    if (n.nodeType !== 1) return '';
    const e = n as Element, ln = e.localName;
    if (ln === 's') return '&nbsp;'.repeat(Math.min(1000, Math.max(1, Math.floor(Number(e.getAttributeNS(ODF_TEXT, 'c') || 1)) || 1)));
    if (ln === 'tab') return '&emsp;';
    if (ln === 'line-break') return '<br>';
    if (ln === 'note') { left.notes = (left.notes ?? 0) + 1; return ''; }
    if (ln === 'annotation') { left.comments = (left.comments ?? 0) + 1; return ''; }
    if (ln === 'image') left.pictures = (left.pictures ?? 0) + 1;
    const own = ln === 'span' ? lookOf(e, look) : look, inner = [...e.childNodes].map(x => inline(x, own, d + 1)).join('');
    if (ln === 'a') return `<a href="${esc(e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '')}">${inner}</a>`;
    return inner;
  };
  /* a table's cells: one that covers others spans them, and one that stands for several is written as often */
  const span = (c: Element, of: 'columns' | 'rows') => Math.min(1000, Math.floor(Number(c.getAttributeNS(ODF_TABLE, `number-${of}-spanned`))) || 1), times = (c: Element) => Math.min(1000, Math.max(1, Math.floor(Number(c.getAttributeNS(ODF_TABLE, 'number-columns-repeated'))) || 1));
  const cell = (c: Element, d: number) => { const w = span(c, 'columns'), h = span(c, 'rows'); return `<td${w > 1 ? ` colspan="${w}"` : ''}${h > 1 ? ` rowspan="${h}"` : ''}>${[...c.children].map(x => block(x, d + 1)).join('')}</td>`.repeat(times(c)); };
  /* `list`: the style and level of the list round it (a list inside one has no style of its own) */
  const block = (e: Element, d = 0, list?: { style: string; level: number }): string => {
    if (d > DEEP) return `<p>${flat(e)}</p>`;
    const ln = e.localName, all = (round: Bi) => [...e.childNodes].map(x => inline(x, lookOf(e, round))).join('');
    if (ln === 'h') { const lv = Math.min(6, Math.max(1, Number(e.getAttributeNS(ODF_TEXT, 'outline-level') ?? 1) || 1)); return `<h${lv}>${[...e.childNodes].map(x => inline(x, { i: lookOf(e, {}).i })).join('')}</h${lv}>`; }
    if (ln === 'p') return `<p>${all({}) || '<br>'}</p>`;
    if (ln === 'list') {
      const in1 = { style: e.getAttributeNS(ODF_TEXT, 'style-name') || list?.style || '', level: (list?.level ?? 0) + 1 }, tag = numbered.get(in1.style)?.has(String(in1.level)) ? 'ol' : 'ul';
      /* (its heading, a line with no bullet or number, goes before it) */
      const head = [...e.children].filter(x => x.localName === 'list-header').flatMap(x => [...x.children]).map(x => block(x, d + 1, in1)).join('');
      return `${head}<${tag}>${[...e.children].filter(x => x.localName === 'list-item').map(li => `<li>${[...li.children].map(x => block(x, d + 1, in1)).join('').replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</${tag}>`;
    }
    if (ln === 'table') return `<table border="1" style="border-collapse:collapse">${rowsOf(e).map(r => `<tr>${[...r.children].filter(x => x.localName === 'table-cell').map(c => cell(c, d)).join('')}</tr>`).join('')}</table>`;
    /* a paragraph with a number of its own: the number as written there, before its words */
    if (ln === 'numbered-paragraph') { const n = [...e.children].find(x => x.localName === 'number')?.textContent?.trim(); return [...e.children].map(x => block(x, d + 1)).join('').replace(/^<(p|h\d)>/, m => (n ? `${m}${esc(n)} ` : m)); }
    if (ln === 'image' || ln === 'object' || ln === 'object-ole') { left.pictures = (left.pictures ?? 0) + 1; return ''; }
    /* (settings, and words deleted while changes were tracked, are not the text) */
    if (/^(tracked-changes|forms|number|image-map|title|desc|.*-(decls|source))$/.test(ln)) return '';
    /* a section, a contents list or an index, a frame or shape placed on the page: the paragraphs in it */
    return [...e.children].map(x => block(x, d + 1)).join('');
  };
  const body = doc.getElementsByTagNameNS(ODF_TEXT, 'text')[0] ?? doc.getElementsByTagName('office:text')[0];
  if (!body) throw new Error('this OpenDocument file has no text');
  return [...body.children].map(e => block(e)).join('') || '<p><br></p>';
}
const ODF_OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
/** The words of a spreadsheet cell, a line for each paragraph: its spaces and tabs are elements, and a comment on the
 *  cell is not its text. */
function cellText(c: Element): string {
  const words = (n: Node): string => {
    if (n.nodeType === 3) return n.nodeValue ?? '';
    const e = n as Element, ln = e.localName;
    if (ln === 's') return ' '.repeat(Math.min(1000, Math.max(1, Math.floor(Number(e.getAttributeNS(ODF_TEXT, 'c') || 1)) || 1)));
    return ln === 'tab' ? '\t' : ln === 'line-break' ? '\n' : ln === 'annotation' ? '' : [...e.childNodes].map(words).join('');
  };
  return [...c.children].filter(x => x.localName === 'p').map(words).join('\n');
}
/** OpenDocument spreadsheet: each sheet's cells as rows (repeated rows and columns spread out, up to a limit). A date
 *  comes as 2024-03-05 whatever order the file shows it in (05/03/2024 would be read as May where months go first).
 *  `text`: the cells that hold text which reads as something else (a code 007, a part number 1/2). What was hidden is
 *  told: the sheet, or rows and columns by their number from 0. */
export async function odsToRows(bytes: Uint8Array, left: LeftOut = {}): Promise<{ name: string; rows: string[][]; text: [number, number][]; hidden?: boolean; hiddenRows?: number[]; hiddenCols?: number[] }[]> {
  const { doc } = await parts(bytes), { literal } = await import('../office/formula');
  const offStyles = new Set([...doc.getElementsByTagNameNS(ODF_STYLE, 'style')].filter(x => x.getElementsByTagNameNS(ODF_STYLE, 'table-properties')[0]?.getAttributeNS(ODF_TABLE, 'display') === 'false').map(x => x.getAttributeNS(ODF_STYLE, 'name')));
  const unseen = (e: Element) => /^(collapse|filter)$/.test(e.getAttributeNS(ODF_TABLE, 'visibility') ?? '');
  const colsOf = (e: Element): Element[] => [...e.children].flatMap(x => (x.localName === 'table-column' ? [x] : /^table-(header-columns|columns|column-group)$/.test(x.localName) ? colsOf(x) : []));
  const into = (e: Element | Document | undefined, name: string) => [...e?.children ?? []].filter(x => x.localName === name), sheets = into(into(into(doc, 'document-content')[0], 'body')[0], 'spreadsheet')[0];
  /* a cell or row can say it repeats a million times: what one file may grow to is limited */
  let room = 5_000_000;
  const tables = into(sheets, 'table');
  if (tables.length > 200) left.cut = true;
  /* a repeat count that is not a number counts once */
  const times = (e: Element, attr: string) => Math.max(0, Math.floor(Number(e.getAttributeNS(ODF_TABLE, attr) ?? 1))) || 1;
  return tables.slice(0, 200).map(tb => {
    const rows: string[][] = [], text: [number, number][] = [], hiddenRows: number[] = [], hiddenCols: number[] = [];
    let at = 0;
    for (const c of colsOf(tb)) { const n = times(c, 'number-columns-repeated'); if (unseen(c)) for (let k = at; k < Math.min(at + n, 1000); k++) hiddenCols.push(k); at += n; }
    for (const r of rowsOf(tb)) {
      const row: string[] = [], words: number[] = [];
      for (const c of [...r.children].filter(x => x.localName === 'table-cell' || x.localName === 'covered-table-cell')) {
        const rep = Math.min(times(c, 'number-columns-repeated'), 1000);
        const date = c.getAttributeNS(ODF_OFFICE, 'date-value'), yes = c.getAttributeNS(ODF_OFFICE, 'boolean-value');
        const v = c.getAttributeNS(ODF_OFFICE, 'value') ?? (date && /^\d{4}-/.test(date) ? date.replace('T', ' ').replace(/\.\d+$/, '') : yes ? yes.toUpperCase() : cellText(c));
        const plain = c.getAttributeNS(ODF_OFFICE, 'value-type') === 'string' && ['number', 'boolean'].includes(typeof literal(v));
        /* (a comment sits in its cell beside the cell's text) */
        left.comments = (left.comments ?? 0) + [...c.children].filter(p => p.localName === 'annotation').length;
        if (v && times(c, 'number-columns-repeated') > 1000) left.cut = true;
        for (let k = 0; k < rep; k++) { if (row.length >= 1000) { if (v) left.cut = true; break; } if (v && plain) words.push(row.length); row.push(v); }
      }
      while (row.length && !row[row.length - 1]) row.pop();
      const rep = Math.min(times(r, 'number-rows-repeated'), 1000);
      if (row.length && times(r, 'number-rows-repeated') > 1000) left.cut = true;
      for (let k = 0; k < rep; k++) { if (rows.length >= 100_000 || room < 0) { if (row.length) left.cut = true; break; } if (unseen(r)) hiddenRows.push(rows.length); for (const j of words) text.push([rows.length, j]); rows.push([...row]); room -= row.length + 1; }
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return { name: tb.getAttributeNS(ODF_TABLE, 'name') ?? 'Sheet', rows, text, ...(offStyles.has(tb.getAttributeNS(ODF_TABLE, 'style-name')) ? { hidden: true } : {}), ...(hiddenRows.length ? { hiddenRows } : {}), ...(hiddenCols.length ? { hiddenCols } : {}) };
  });
}
