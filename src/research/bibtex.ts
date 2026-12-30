/* BibTeX and BibLaTeX: the reference lists LaTeX, JabRef, Zotero, Google Scholar and most journals export. Read into
   references, and written back out. Macros (@string), joined values (#), braces, LaTeX accents and the month names
   are understood; anything else in the file (comments, @preamble) is left alone. */
import { type Ref, type RefKind, flipName, people, pageRange, normDoi, refTag, yearOf } from './ref';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ACCENT: Record<string, Record<string, string>> = {
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź', l: 'ĺ', r: 'ŕ', g: 'ǵ', L: 'Ĺ', R: 'Ŕ', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', Y: 'Ý', C: 'Ć', N: 'Ń', S: 'Ś', Z: 'Ź' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', c: 'ĉ', g: 'ĝ', h: 'ĥ', j: 'ĵ', s: 'ŝ', w: 'ŵ', y: 'ŷ', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û', C: 'Ĉ', G: 'Ĝ', H: 'Ĥ', J: 'Ĵ', S: 'Ŝ', W: 'Ŵ', Y: 'Ŷ' },
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', i: 'ĩ', u: 'ũ', y: 'ỹ', A: 'Ã', N: 'Ñ', O: 'Õ', I: 'Ĩ', U: 'Ũ' },
  c: { c: 'ç', C: 'Ç', s: 'ş', S: 'Ş', t: 'ţ', T: 'Ţ' },
  v: { c: 'č', s: 'š', z: 'ž', r: 'ř', e: 'ě', n: 'ň', d: 'ď', l: 'ľ', t: 'ť', C: 'Č', S: 'Š', Z: 'Ž', R: 'Ř', E: 'Ě', N: 'Ň', D: 'Ď', L: 'Ľ', T: 'Ť' },
  '=': { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū', y: 'ȳ', A: 'Ā', E: 'Ē', I: 'Ī', O: 'Ō', U: 'Ū' },
  u: { a: 'ă', g: 'ğ', e: 'ĕ', i: 'ĭ', o: 'ŏ', u: 'ŭ', A: 'Ă', G: 'Ğ' },
  H: { o: 'ő', u: 'ű', O: 'Ő', U: 'Ű' },
  k: { a: 'ą', e: 'ę', i: 'į', o: 'ǫ', u: 'ų', A: 'Ą', E: 'Ę' },
  r: { a: 'å', u: 'ů', A: 'Å', U: 'Ů' },
  '.': { z: 'ż', Z: 'Ż', I: 'İ', c: 'ċ', e: 'ė', g: 'ġ', C: 'Ċ', E: 'Ė', G: 'Ġ' },
};
const SYMBOL: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ', '&': '&', '%': '%', $: '$', '#': '#', _: '_', textendash: '–', textemdash: '—', ldots: '…', dots: '…' };

/** LaTeX text into plain text: accents (\'e, {\"o}, \c{c}), symbols (\ss, \&), dashes (-- → –), braces gone. */
export function untex(s: string): string {
  /* (a space after an unbraced accent's letter is the next word's: \^c \~u is ĉ ũ) */
  /* \textbackslash, \textasciitilde, \textasciicircum (as writeBib writes them) held aside, so ~ is not made a space */
  let t = s.replace(/\\text(backslash|asciitilde|asciicircum)(?![a-zA-Z])\s*(?:\{\s*\})?/g, (_m, k: string) => (k === 'backslash' ? '' : k === 'asciitilde' ? '' : ''))
    .replace(/\\([`'^"~=.])\s*(?:\{\s*\\?([a-zA-Z])\s*\}|\\?([a-zA-Z]))/g, (_m, a: string, b: string | undefined, c: string | undefined) => ACCENT[a]?.[b ?? c ?? ''] ?? b ?? c ?? '')
    .replace(/\\([cvuHkr])\s*\{\s*\\?([a-zA-Z])\s*\}/g, (_m, a: string, c: string) => ACCENT[a]?.[c] ?? c)
    .replace(/\\([cvuHkr])\s+([a-zA-Z])/g, (_m, a: string, c: string) => ACCENT[a]?.[c] ?? c)
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|textendash|textemdash|ldots|dots|[oOlLij])(?![a-zA-Z])\s?/g, (m, k: string) => SYMBOL[k] ?? m)
    .replace(/\\([&%$#_])/g, '$1')
    /* (only the command goes: its braces go below, however many are inside one another) */
    .replace(/\\(?:emph|textit|textbf|textsc|texttt|mathrm|textrm|url)\s*(?=\{)/g, '')
    .replace(/---/g, '—').replace(/--/g, '–').replace(/~/g, ' ');
  t = t.replace(/[{}]/g, '');
  return t.replace(/\s+/g, ' ').trim().replace(/[-]/g, c => (c === '' ? '\\' : c === '' ? '~' : '^'));
}

/** `cut`: the file was cut short inside this entry (a value never closed, or the entry never closed), so fields may
 *  be missing. */
interface Entry { type: string; key: string; fields: Record<string, string>; cut?: boolean }

/** The entries in a .bib file (types and field names in lower case, values as written but with macros put in). */
export function parseBib(src: string): Entry[] {
  const out: Entry[] = [], macros: Record<string, string> = Object.fromEntries(MONTHS.map((m, i) => [m, String(i + 1)]));
  let i = 0;
  const n = src.length;
  const ws = () => { while (i < n && /\s/.test(src[i])) i++; };
  /* a value never closed ends at its line's end: the fields and entries after it are read */
  let cut = false;
  const cutOff = (from: number) => { const m = /\n\s*(?=@[a-zA-Z]+\s*[{(]|[a-zA-Z-]+\s*=\s*[{"\d]|\}\s*(?:\n|$))/.exec(src.slice(from)); return m ? from + m.index : n; };
  /* a value: {…} with nesting, "…" (braces inside may hold quotes), a number, or a macro name; joined with # */
  const value = (): string => {
    let v = '';
    for (;;) {
      ws();
      const c = src[i];
      if (c === '{') {
        let d = 0, j = i;
        for (; j < n; j++) { if (src[j] === '\\') { j++; continue; } if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
        if (j >= n) { j = cutOff(i); v += src.slice(i + 1, j).replace(/[\s,}]+$/, ''); i = j; cut = true; return v; }
        v += src.slice(i + 1, j); i = j + 1;
      } else if (c === '"') {
        let d = 0, j = i + 1;
        for (; j < n; j++) { if (src[j] === '\\') { j++; continue; } if (src[j] === '{') d++; else if (src[j] === '}') d--; else if (src[j] === '"' && d <= 0) break; }
        if (j >= n) { j = cutOff(i); v += src.slice(i + 1, j).replace(/[\s,}]+$/, ''); i = j; cut = true; return v; }
        v += src.slice(i + 1, j); i = j + 1;
      } else {
        const m = /^[^\s,#}{)"]+/.exec(src.slice(i, i + 200)); if (!m) break;
        i += m[0].length; v += /^\d+$/.test(m[0]) ? m[0] : macros[m[0].toLowerCase()] ?? m[0];
      }
      ws(); if (src[i] === '#') { i++; continue; }
      return v;
    }
    return v;
  };
  while (i < n && out.length < 20000) {
    const at = src.indexOf('@', i); if (at < 0) break;
    i = at + 1;
    const tm = /^([a-zA-Z]+)\s*([{(])/.exec(src.slice(i, i + 40)); if (!tm) continue;
    const type = tm[1].toLowerCase(), close = tm[2] === '{' ? '}' : ')';
    i += tm[0].length;
    if (type === 'comment' || type === 'preamble') { let d = 1; while (i < n && d) { if (src[i] === tm[2]) d++; else if (src[i] === close) d--; i++; } continue; }
    if (type === 'string') {
      ws(); const nm = /^[^\s=]+/.exec(src.slice(i, i + 100)); if (!nm) continue;
      i += nm[0].length; ws(); if (src[i] === '=') { i++; macros[nm[0].toLowerCase()] = value(); }
      ws(); if (src[i] === close) i++;
      continue;
    }
    ws();
    const km = /^[^\s,]*/.exec(src.slice(i, i + 300))!; const key = km[0]; i += key.length; ws();
    const fields: Record<string, string> = {};
    let broken = false;
    while (i < n && (src[i] === ',' || cut)) {
      if (!cut) i++;
      cut = false; ws(); if (src[i] === close) break;
      const fm = /^([^\s=,}]+)\s*=/.exec(src.slice(i, i + 120)); if (!fm) break;
      i += fm[0].length;
      fields[fm[1].toLowerCase()] = value();
      if (cut) broken = true;
      ws();
    }
    if (src[i] === close) i++;
    /* an entry the file ends inside, before its closing brace, is cut short too */
    else if (i >= n) broken = true;
    out.push({ type, key, fields, ...(broken ? { cut: true } : {}) });
  }
  return out;
}

const KIND: Record<string, RefKind> = {
  article: 'article', book: 'book', mvbook: 'book', booklet: 'book', inbook: 'chapter', incollection: 'chapter', inreference: 'chapter',
  inproceedings: 'conference', conference: 'conference', proceedings: 'book', techreport: 'report', report: 'report', manual: 'report',
  phdthesis: 'thesis', mastersthesis: 'thesis', thesis: 'thesis', online: 'web', electronic: 'web', www: 'web', dataset: 'dataset', standard: 'standard', misc: 'other', unpublished: 'other',
};
/** BibTeX's "and"-separated names (either order, braces keep organisations whole) into Smith, Ann; Lee, Bo. */
export function bibNames(v: string): string {
  /* " and " inside braces is part of one name ({Smith and Co}) */
  const names: string[] = []; let d = 0, from = 0;
  for (let i = 0; i < v.length; i++) { if (v[i] === '{') d++; else if (v[i] === '}') d = Math.max(0, d - 1); else if (!d) { const m = /^\s+and\s+/i.exec(v.slice(i, i + 12)); if (m && /\s/.test(v[i])) { names.push(v.slice(from, i)); i += m[0].length - 1; from = i + 1; } } }
  names.push(v.slice(from));
  return names.map(n => n.trim()).filter(Boolean).filter(n => n.toLowerCase() !== 'others').map(n => {
    if (/^\{[^{}]*\}$/.test(n) || /^\{\{[^{}]*\}\}$/.test(n)) return untex(n);
    const plain = untex(n);
    if (!n.includes(',')) return flipName(plain);
    /* "von Last, First" or, with a suffix, BibTeX's "von Last, Jr, First": kept as Last, First, Jr */
    const p = plain.split(',').map(x => x.trim()).filter(Boolean);
    return p.length >= 3 ? `${p[0]}, ${p.slice(2).join(' ')}, ${p[1]}` : p.join(', ');
  }).join('; ');
}

/** References from a .bib file. Keys become tags (made unique); a key that is not a usable tag gets a new one.
 *  `cut` collects the tags of references the file was cut short inside (their later fields are missing). */
export function readBib(src: string, taken: Iterable<string> = [], cut?: string[]): Ref[] {
  const used = new Set(taken), out: Ref[] = [];
  for (const e of parseBib(src)) {
    const f = e.fields, u = (k: string) => (f[k] ? untex(f[k]) : '');
    const title = u('title'), author = f.author ? bibNames(f.author) : '';
    if (!title && !author) continue;
    const kind = KIND[e.type] ?? 'other';
    const year = yearOf(u('year') || u('date'));
    const r: Ref = { tag: '', author, title, year, kind };
    /* a book's series (Lecture Notes in Computer Science) is its own field; for other works it stands in for a
       missing journal or book title, and is kept as the series when there is one */
    const series = u('series'), container = u('journal') || u('journaltitle') || u('booktitle') || series;
    if (container && kind !== 'book') r.container = container;
    if (series && (kind === 'book' || container !== series)) r.series = series;
    const set = (k: keyof Ref, v: string) => { if (v) (r as unknown as Record<string, string>)[k] = v; };
    set('publisher', u('publisher') || u('institution') || u('school') || u('organization'));
    set('volume', u('volume')); set('issue', u('number') && kind === 'article' ? u('number') : u('issue'));
    if (kind !== 'article' && u('number')) set('number', u('number'));
    set('pages', pageRange(u('pages')));
    if (f.editor) set('editor', bibNames(f.editor));
    set('edition', u('edition')); set('place', u('address') || u('location'));
    const doi = normDoi(u('doi')); if (doi) r.doi = doi;
    const url = (f.url ?? '').trim(); if (/^https?:\/\/\S+$/i.test(url)) r.url = url;
    set('isbn', u('isbn')); set('issn', u('issn')); set('accessed', u('urldate'));
    if (e.type === 'phdthesis') r.number = 'PhD thesis'; else if (e.type === 'mastersthesis') r.number = "Master's thesis";
    const date = u('date'); if (/^\d{4}-\d\d(-\d\d)?$/.test(date)) r.date = date;
    else if (f.month) { const m = Number(f.month) || MONTHS.indexOf(u('month').slice(0, 3).toLowerCase()) + 1; if (m >= 1 && m <= 12 && year) r.date = `${year}-${String(m).padStart(2, '0')}`; }
    set('abstract', u('abstract')); set('lang', u('language')); set('note', u('note'));
    if (f.keywords) r.keywords = u('keywords').split(/[,;]/).map(s => s.trim()).filter(Boolean).slice(0, 50);
    r.tag = /^[^\s"\\]{1,40}$/.test(e.key) && !used.has(e.key) ? e.key : refTag(r, used);
    used.add(r.tag);
    if (e.cut) cut?.push(r.tag);
    out.push(r);
  }
  return out;
}

const TYPE: Record<RefKind, string> = { article: 'article', book: 'book', chapter: 'incollection', conference: 'inproceedings', report: 'techreport', thesis: 'phdthesis', web: 'misc', dataset: 'misc', standard: 'techreport', other: 'misc' };
/* characters BibTeX treats as special go back to their LaTeX form; accented letters stay (biber and modern bibtex read UTF-8) */
const tex = (s: string) => s.replace(/[\\&%$#_{}~^]/g, c => (c === '\\' ? '\\textbackslash{}' : c === '~' ? '\\textasciitilde{}' : c === '^' ? '\\textasciicircum{}' : c === '{' || c === '}' ? '' : `\\${c}`)).replace(/–/g, '--').replace(/—/g, '---');

/** References as a .bib file. Organisations are braced so BibTeX keeps them whole; titles are braced to keep their case. */
export function writeBib(refs: Ref[]): string {
  return refs.map(r => {
    const kind = r.kind ?? 'other', type = r.number === "Master's thesis" ? 'mastersthesis' : TYPE[kind];
    /* (BibTeX's order with a suffix is "Last, Jr, First") */
    const names = (v?: string) => people(v).map(n => (n.org ? `{${tex(n.family)}}` : [n.family, n.suffix ?? '', n.given].map(tex).filter((x, i) => x || i === 2).join(', ').replace(/, $/, ''))).join(' and ');
    const f: [string, string][] = [];
    const add = (k: string, v: string | undefined, braced = false) => { if (v) f.push([k, braced ? `{{${v}}}` : `{${v}}`]); };
    add('author', names(r.author)); add('editor', names(r.editor));
    add('title', tex(r.title), true);
    if (kind === 'article') add('journal', r.container && tex(r.container));
    else if (kind === 'chapter' || kind === 'conference') add('booktitle', r.container && tex(r.container));
    add('series', r.series && tex(r.series));
    add('year', r.year);
    if (r.date && /^\d{4}-(\d\d)/.test(r.date)) { const m = MONTHS[Number(r.date.slice(5, 7)) - 1]; /* the month macro, bare: {mar} would be the text "mar" */ if (m) f.push(['month', m]); }
    add('volume', r.volume && tex(r.volume)); add('number', tex(r.issue || (kind !== 'thesis' ? r.number ?? '' : '')));
    add('pages', r.pages && r.pages.replace(/–/g, '--'));
    add(kind === 'report' || kind === 'standard' ? 'institution' : kind === 'thesis' ? 'school' : 'publisher', r.publisher && tex(r.publisher));
    add('address', r.place && tex(r.place)); add('edition', r.edition && tex(r.edition));
    add('doi', r.doi); add('url', r.url); add('urldate', r.accessed); add('isbn', r.isbn); add('issn', r.issn);
    if (r.keywords?.length) add('keywords', tex(r.keywords.join(', ')));
    add('abstract', r.abstract && tex(r.abstract)); add('note', r.note && tex(r.note));
    return `@${type}{${r.tag},\n${f.map(([k, v]) => `  ${k} = ${v}`).join(',\n')}\n}`;
  }).join('\n\n') + '\n';
}
