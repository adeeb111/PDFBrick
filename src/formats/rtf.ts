// Rich text (RTF) as a styled document: paragraphs, bold, italic and underline. No window needed: the kit reads the words
// of an RTF file with it too (kit/src/read.ts).
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** What a file had that did not come in, for its import note. */
export interface LeftOut { pictures?: number; tables?: number; notes?: number; comments?: number; hidden?: number; headers?: number; cut?: boolean }
const PAGE: Record<string, string> = { mac: 'macintosh', 10000: 'macintosh', 65001: 'utf-8', 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252', 1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255', 1256: 'windows-1256', 1257: 'windows-1257', 1258: 'windows-1258' };
/* the encoding of a font's letters, by its \fcharset; 0, 1 and the symbols go by the file */
const CHARSET: Record<number, string> = { 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const WIDE = /^(shift_jis|gbk|euc-kr|big5)$/;
/** RTF as HTML: paragraphs, bold, italic, underline, line breaks, tabs and the usual escapes and Unicode characters.
 *  Pictures, tables and fonts are not read; a table's text comes in, a row a line (`left` counts them). */
export function rtfToHtml(rtf: string, left: LeftOut = {}): string {
  if (!/^\s*\{\\rtf/.test(rtf)) throw new Error('this is not an RTF file');
  const out: string[] = []; let para = '', i = 0;
  /* the encoding its \'xx letters are in: the one of the font they are set in, else the file's own (Western unless it
     says). In Japanese, Chinese and Korean a letter can take two of them */
  const own = PAGE[/\\ansicpg(\d+)/.exec(rtf.slice(0, 2000))?.[1] ?? (/^\s*\{\\rtf\d*\s*\\mac\b/.test(rtf) ? 'mac' : '')] ?? 'windows-1252', fonts = new Map<number, string>();
  const table = rtf.indexOf('{\\fonttbl');
  if (table >= 0) {
    let end = table, deep = 0; for (; end < rtf.length; end++) { if (rtf[end] === '\\') end++; else if (rtf[end] === '{') deep++; else if (rtf[end] === '}' && !--deep) break; }
    for (const m of rtf.slice(table, end).matchAll(/\\f(\d+)(?:\s*\\(?!f\d)[a-z]+-?\d*)*?\s*\\fcharset(\d+)/g)) { const p = CHARSET[Number(m[2])]; if (p) fonts.set(Number(m[1]), p); }
  }
  const deff = Number(/\\deff(\d+)/.exec(rtf.slice(0, 2000))?.[1] ?? -1);
  const decoders = new Map<string, TextDecoder>(), decoderOf = (enc: string) => { let d = decoders.get(enc); if (!d) decoders.set(enc, d = new TextDecoder(enc)); return d; };
  const st = [{ b: false, i: false, u: false, skip: false, uc: 1, f: deff, hide: false, gone: false, /** in a header or footer: not read, and told */ head: false }];
  const cur = () => st[st.length - 1];
  let open = { b: false, i: false, u: false };
  const put = (s: string) => {
    if (cur().skip || !s) { if (cur().head && s.trim()) left.headers = 1; return; }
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
    if (nx === '*') { if (!cur().skip && /^\\\*\s*\\annotation\b/.test(rtf.slice(i, i + 20))) left.comments = (left.comments ?? 0) + 1; cur().skip = true; cur().head = false; i += 2; continue; }
    if (nx === "'") { const code = parseInt(rtf.substr(i + 2, 2), 16); i += 4; if (!(code >= 0)) continue;
      const enc = fonts.get(cur().f) ?? own, pair = [code];
      /* (the second half of a letter: another \'xx, or a plain letter) */
      if (WIDE.test(enc) && code > 0x80 && code < 0xff && !(enc === 'shift_jis' && code >= 0xa0 && code < 0xe0)) { const two = /^\\'([0-9a-f]{2})/i.exec(rtf.slice(i, i + 4)); if (two) { pair.push(parseInt(two[1], 16)); i += 4; } else if (/^\\[\\{}]/.test(rtf.slice(i, i + 2))) { pair.push(rtf.charCodeAt(i + 1)); i += 2; } else if (/^[@-~]$/.test(rtf[i] ?? '') && !'\\{}'.includes(rtf[i])) pair.push(rtf.charCodeAt(i++)); }
      /* (UTF-8: up to three more, each an \'xx) */
      if (enc === 'utf-8') for (let k = code >= 0xf0 ? 3 : code >= 0xe0 ? 2 : code >= 0xc0 ? 1 : 0; k > 0; k--) { const on = /^\\'([89ab][0-9a-f])/i.exec(rtf.slice(i, i + 4)); if (!on) break; pair.push(parseInt(on[1], 16)); i += 4; }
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
    if (SKIP.test(word)) { cur().head = /^(header|footer)/.test(word) && !cur().skip; cur().skip = true; }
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
