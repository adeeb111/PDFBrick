// Text and documents that have no reader of their own elsewhere: plain text and code or configuration files (a
// router config, a log, YAML, a script) open as a Write document in a fixed-width face, kept exactly as written;
// RTF opens as a styled document; OpenDocument text (.odt) as a document and spreadsheets (.ods) as a sheet.
import { strFromU8 } from 'fflate';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const TEXT_EXTS = ['txt', 'text', 'log', 'cfg', 'conf', 'config', 'ini', 'toml', 'yaml', 'yml', 'env', 'properties', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'py', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'sql', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'rb', 'php', 'pl', 'lua', 'r', 'swift', 'kt', 'tf', 'dockerfile', 'gitignore', 'diff', 'patch', 'tex', 'rst', 'adoc'];
const MAX_LINES = 60_000;

/** A text or code file as a document: its name as the heading (code files), every line kept as written. */
export function textToHtml(text: string, name: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const cut = lines.length > MAX_LINES;
  const body = (cut ? lines.slice(0, MAX_LINES) : lines).join('\n');
  const prose = /\.(txt|text)$/i.test(name) && !/^\s{2,}\S/m.test(body) && body.split('\n').some(l => l.length > 90);
  /* ordinary prose becomes paragraphs; anything else keeps its lines and spaces */
  const main = prose ? body.split(/\n{2,}/).map(p => `<p>${esc(p.replace(/\n/g, ' '))}</p>`).join('') : `<pre data-code="1" style="font-family:ui-monospace,Consolas,Menlo,monospace;font-size:10pt;white-space:pre-wrap;margin:0">${esc(body)}</pre>`;
  return `${prose ? '' : `<p style="color:#5B6270;font-size:9pt;margin:0 0 6pt">${esc(name)}</p>`}${main}${cut ? `<p style="color:#5B6270">…</p>` : ''}`;
}

// ---------------------------------------------------------------- RTF
/** RTF as HTML: paragraphs, bold, italic, underline, line breaks, tabs and the usual escapes and Unicode characters.
 *  Pictures, tables and fonts are not read; their text, where they have any, still comes in. */
export function rtfToHtml(rtf: string): string {
  if (!/^\s*\{\\rtf/.test(rtf)) throw new Error('this is not an RTF file');
  const out: string[] = []; let para = '', i = 0, depth = 0;
  const st = [{ b: false, i: false, u: false, skip: false, uc: 1 }];
  const cur = () => st[st.length - 1];
  let open = { b: false, i: false, u: false };
  const put = (s: string) => {
    if (cur().skip || !s) return;
    const want = cur();
    if (want.b !== open.b || want.i !== open.i || want.u !== open.u) {
      para += (open.u ? '</u>' : '') + (open.i ? '</i>' : '') + (open.b ? '</b>' : '');
      para += (want.b ? '<b>' : '') + (want.i ? '<i>' : '') + (want.u ? '<u>' : '');
      open = { b: want.b, i: want.i, u: want.u };
    }
    para += s;
  };
  const end = () => { para += (open.u ? '</u>' : '') + (open.i ? '</i>' : '') + (open.b ? '</b>' : ''); open = { b: false, i: false, u: false }; out.push(`<p>${para || '<br>'}</p>`); para = ''; };
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|themedata|colorschememapping|datastore|latentstyles|rsidtbl|generator|xmlnstbl|mmathPr|fldinst)$/;
  while (i < rtf.length && out.length < 200_000) {
    const c = rtf[i];
    if (c === '{') { st.push({ ...cur() }); depth++; i++; continue; }
    if (c === '}') { if (st.length > 1) st.pop(); depth--; i++; continue; }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (c !== '\\') { put(esc(c)); i++; continue; }
    const nx = rtf[i + 1];
    if (nx === '\\' || nx === '{' || nx === '}') { put(esc(nx)); i += 2; continue; }
    if (nx === '*') { cur().skip = true; i += 2; continue; }
    if (nx === "'") { const code = parseInt(rtf.substr(i + 2, 2), 16); put(esc(new TextDecoder('windows-1252').decode(new Uint8Array([code])))); i += 4; continue; }
    if (nx === '~') { put('&nbsp;'); i += 2; continue; }
    const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
    if (!m) { i += 2; continue; }
    const [w, word, arg] = m; i += w.length;
    const n = arg === undefined ? undefined : Number(arg);
    if (SKIP.test(word)) cur().skip = true;
    else if (word === 'par') end();
    else if (word === 'line') put('<br>');
    else if (word === 'tab') put('&emsp;');
    else if (word === 'b') cur().b = n !== 0;
    else if (word === 'i') cur().i = n !== 0;
    else if (word === 'ul') cur().u = n !== 0;
    else if (word === 'ulnone') cur().u = false;
    else if (word === 'plain') { cur().b = false; cur().i = false; cur().u = false; }
    else if (word === 'uc') cur().uc = n ?? 1;
    else if (word === 'u' && n !== undefined) { put(esc(String.fromCharCode(n < 0 ? n + 65536 : n))); i += cur().uc; }
    else if (word === 'emdash') put('—'); else if (word === 'endash') put('–'); else if (word === 'bullet') put('•');
    else if (word === 'lquote') put('‘'); else if (word === 'rquote') put('’'); else if (word === 'ldblquote') put('“'); else if (word === 'rdblquote') put('”');
  }
  if (para) end();
  void depth;
  return out.join('');
}

// ---------------------------------------------------------------- OpenDocument
const ODF_TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', ODF_TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
async function contentXml(bytes: Uint8Array): Promise<Document> {
  const { safeUnzip } = await import('./zip');
  const files = safeUnzip(bytes, { want: n => n === 'content.xml' || n === 'mimetype', maxTotal: 200_000_000 }) as Record<string, Uint8Array>;
  const c = files['content.xml']; if (!c) throw new Error('this OpenDocument file has no content');
  return new DOMParser().parseFromString(strFromU8(c), 'application/xml');
}
/** OpenDocument text: headings, paragraphs, lists, tables, bold and italic by their style names. */
export async function odtToHtml(bytes: Uint8Array): Promise<string> {
  const doc = await contentXml(bytes);
  const styles = new Map<string, { b: boolean; i: boolean }>();
  for (const s of [...doc.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:style:1.0', 'style')]) {
    const tp = s.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:style:1.0', 'text-properties')[0];
    const name = s.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:style:1.0', 'name') ?? '';
    if (tp) styles.set(name, { b: /bold|[6-9]00/.test(tp.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0', 'font-weight') ?? ''), i: (tp.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0', 'font-style') ?? '') === 'italic' });
  }
  const inline = (n: Node): string => {
    if (n.nodeType === 3) return esc(n.nodeValue ?? '');
    const e = n as Element, ln = e.localName;
    if (ln === 's') return '&nbsp;'.repeat(Number(e.getAttributeNS(ODF_TEXT, 'c') ?? 1));
    if (ln === 'tab') return '&emsp;';
    if (ln === 'line-break') return '<br>';
    const inner = [...e.childNodes].map(inline).join('');
    if (ln === 'span') { const s = styles.get(e.getAttributeNS(ODF_TEXT, 'style-name') ?? ''); return s ? `${s.b ? '<b>' : ''}${s.i ? '<i>' : ''}${inner}${s.i ? '</i>' : ''}${s.b ? '</b>' : ''}` : inner; }
    if (ln === 'a') return `<a href="${esc(e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '')}">${inner}</a>`;
    if (ln === 'note') return '';
    return inner;
  };
  const block = (e: Element): string => {
    const ln = e.localName;
    if (ln === 'h') { const lv = Math.min(6, Math.max(1, Number(e.getAttributeNS(ODF_TEXT, 'outline-level') ?? 1))); return `<h${lv}>${[...e.childNodes].map(inline).join('')}</h${lv}>`; }
    if (ln === 'p') return `<p>${[...e.childNodes].map(inline).join('') || '<br>'}</p>`;
    if (ln === 'list') return `<ul>${[...e.children].filter(x => x.localName === 'list-item').map(li => `<li>${[...li.children].map(block).join('').replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</ul>`;
    if (ln === 'table') return `<table border="1" style="border-collapse:collapse">${[...e.getElementsByTagNameNS(ODF_TABLE, 'table-row')].map(r => `<tr>${[...r.children].filter(x => x.localName === 'table-cell').map(c => `<td>${[...c.children].map(block).join('')}</td>`).join('')}</tr>`).join('')}</table>`;
    if (ln === 'section' || ln === 'text') return [...e.children].map(block).join('');
    return '';
  };
  const body = doc.getElementsByTagNameNS(ODF_TEXT, 'text')[0] ?? doc.getElementsByTagName('office:text')[0];
  if (!body) throw new Error('this OpenDocument file has no text');
  return [...body.children].map(block).join('') || '<p><br></p>';
}
/** OpenDocument spreadsheet: each sheet's cells as rows (repeated rows and columns spread out, up to a limit). */
export async function odsToRows(bytes: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  const doc = await contentXml(bytes);
  return [...doc.getElementsByTagNameNS(ODF_TABLE, 'table')].slice(0, 50).map(tb => {
    const rows: string[][] = [];
    for (const r of [...tb.getElementsByTagNameNS(ODF_TABLE, 'table-row')]) {
      const row: string[] = [];
      for (const c of [...r.children].filter(x => x.localName === 'table-cell' || x.localName === 'covered-table-cell')) {
        const rep = Math.min(Number(c.getAttributeNS(ODF_TABLE, 'number-columns-repeated') ?? 1), 1000);
        const v = c.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:office:1.0', 'value') ?? [...c.children].map(p => p.textContent ?? '').join('\n');
        for (let k = 0; k < rep && row.length < 1000; k++) row.push(v);
      }
      while (row.length && !row[row.length - 1]) row.pop();
      const rep = Math.min(Number(r.getAttributeNS(ODF_TABLE, 'number-rows-repeated') ?? 1), 1000);
      for (let k = 0; k < rep && rows.length < 100_000; k++) rows.push([...row]);
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return { name: tb.getAttributeNS(ODF_TABLE, 'name') ?? 'Sheet', rows };
  });
}
