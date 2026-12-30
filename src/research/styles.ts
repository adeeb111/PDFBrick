/* Citation styles: how a reference is cited in the text and listed at the end, in APA 7, IEEE, MLA 9, Chicago
   (author-date, 17th) and Harvard (Cite Them Right). Written here rather than borrowed (the usual engine's licence
   does not sit with Apache-2.0), covering the kinds of work people actually cite: articles, books, chapters,
   conference papers, reports, standards, theses, web pages and datasets.
   Output is HTML: titles and journals in <i>, everything else escaped. Style rules stay in English, as the styles
   themselves are written. */
import { type Ref, type Name, people, initials } from './ref';

export type StyleId = 'apa' | 'ieee' | 'mla' | 'chicago' | 'harvard';
export const STYLES: { id: StyleId; name: string; numbered: boolean; heading: string }[] = [
  { id: 'apa', name: 'APA 7', numbered: false, heading: 'References' },
  { id: 'ieee', name: 'IEEE', numbered: true, heading: 'References' },
  { id: 'mla', name: 'MLA 9', numbered: false, heading: 'Works Cited' },
  { id: 'chicago', name: 'Chicago', numbered: false, heading: 'References' },
  { id: 'harvard', name: 'Harvard', numbered: false, heading: 'Reference list' },
];

/** One work in a citation: which reference, and where in it (a page, pages, a section: "12", "12–14", "sec. 4"). */
export interface CiteItem { tag: string; at?: string }
/** How a citation is written: in brackets (the usual), or narrative ("Smith (2020) shows…"). */
export interface CiteOpts { narrative?: boolean }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const I = (s: string) => (s ? `<i>${esc(s)}</i>` : '');
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON_IEEE = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];
const MON_MLA = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
const dateParts = (d?: string) => { const m = (d ?? '').match(/^(\d{4})-(\d\d)(?:-(\d\d))?/); return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? { y: m[1], m: Number(m[2]), d: m[3] && Number(m[3]) <= 31 ? Number(m[3]) : 0 } : null; };
/** A sentence's end: adds the full stop unless the text ends with one already (?, !, .). */
const stop = (s: string) => (/[.?!]$/.test(s.replace(/<\/?i>$/g, '').trim()) ? s : `${s}.`);
const doiLink = (r: Ref) => (r.doi ? `https://doi.org/${esc(r.doi)}` : r.url ? esc(r.url) : '');
const ord = (n: string) => { const k = Number(n); if (!k) return n; const s = k % 100 >= 11 && k % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] ?? 'th'; return `${k}${s}`; };
const ed = (e: string | undefined, word: string) => (e ? (/^\d+$/.test(e) ? `${ord(e)} ${word}` : e) : '');
const pp = (p: string | undefined) => (p ? (/[–,-]/.test(p) ? `pp. ${p}` : `p. ${p}`) : '');
/** A place in a work as a style writes it: a bare number or range gets p./pp.; anything else is kept as written. */
const loc = (at: string | undefined) => (!at ? '' : /^\d+[a-z]?$/i.test(at) ? `p. ${at}` : /^\d+\s*[–-]\s*\d+$/.test(at) ? `pp. ${at.replace(/\s*[–-]\s*/, '–')}` : at);
const join = (xs: string[], two: string, last: string, sep = ', ') => (xs.length <= 1 ? xs.join('') : xs.length === 2 ? `${xs[0]}${two}${xs[1]}` : `${xs.slice(0, -1).join(sep)}${last}${xs[xs.length - 1]}`);

/* ---- names */
const fam = (n: Name) => n.family;
/** A suffix after an inverted name (Smith, J., Jr.), or after a name in reading order (J. Smith Jr.). A suffix
 *  like Jr gets its full stop; a generation (III) is written as it is. */
const sfx = (n: Name) => (n.suffix ? esc(/^(jr|sr|jnr|snr)$/i.test(n.suffix) ? `${n.suffix}.` : n.suffix) : '');
const sfxComma = (n: Name) => (n.suffix ? `, ${sfx(n)}` : '');
const sfxSpace = (n: Name) => (n.suffix ? ` ${sfx(n)}` : '');
/** Family name only, for citations: one, two, or the first with et al. once there are `many`. */
function shortNames(r: Ref, and: string, many: number): string {
  const ns = people(r.author);
  if (!ns.length) return '';
  if (ns.length >= many) return `${fam(ns[0])} et al.`;
  return join(ns.map(fam), ` ${and} `, `, ${and} `);
}

/** The name a work is cited by in the text: its authors, or its title when it has none. */
function citedName(style: StyleId, r: Ref): string {
  const who = style === 'apa' ? shortNames(r, '&', 3) : style === 'mla' ? shortNames(r, 'and', 3) : shortNames(r, 'and', 4);
  return who || `“${r.title.length > 40 ? `${r.title.slice(0, 40).replace(/\s\S*$/, '')}…` : r.title}”`;
}

/* ---- the year with its letter (Smith 2020a, 2020b) when the same names cite two works of one year */
/* a to z, then aa, ab… */
const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(97 + (i % 26));
function letters(refs: Ref[], key: (r: Ref) => string): Map<string, string> {
  const groups = new Map<string, Ref[]>();
  for (const r of refs) { const k = `${key(r)}|${r.year}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const out = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    [...g].sort((a, b) => a.title.localeCompare(b.title)).forEach((r, i) => out.set(r.tag, letter(i)));
  }
  return out;
}

/** What a style needs to know about the whole list: numbers (IEEE, in order of first citation) and year letters. */
export interface StyleCtx { style: StyleId; refs: Map<string, Ref>; numbers: Map<string, number>; letter: Map<string, string> }
/** The context for a document: its references, and the order its citations first name them (for IEEE). */
export function styleCtx(style: StyleId, refs: Ref[], citedOrder: string[] = []): StyleCtx {
  const map = new Map(refs.map(r => [r.tag, r]));
  const numbers = new Map<string, number>();
  for (const t of [...citedOrder, ...refs.map(r => r.tag)]) if (map.has(t) && !numbers.has(t)) numbers.set(t, numbers.size + 1);
  /* (by the name the style cites them by: three authors are all named in Chicago and Harvard, a work with no author
     goes by its title) */
  const key = (r: Ref) => citedName(style, r);
  return { style, refs: map, numbers, letter: style === 'ieee' || style === 'mla' ? new Map() : letters(refs, key) };
}
const yearL = (c: StyleCtx, r: Ref) => `${r.year || 'n.d.'}${r.year ? c.letter.get(r.tag) ?? '' : ''}`;

/** A citation in the text, as plain text (no HTML): (Smith & Lee, 2020, p. 12) · [3] · (Smith et al. 12). */
export function cite(c: StyleCtx, items: CiteItem[], o: CiteOpts = {}): string {
  const its = items.filter(it => c.refs.has(it.tag));
  if (!its.length) return '[?]';
  if (c.style === 'ieee') {
    const ns = its.map(it => ({ n: c.numbers.get(it.tag)!, at: it.at }));
    if (ns.length === 1) return `[${ns[0].n}${ns[0].at ? `, ${loc(ns[0].at)}` : ''}]`;
    /* several: in number order; three or more in a row without places as a range [2]–[4] */
    const sorted = [...ns].sort((a, b) => a.n - b.n), parts: string[] = [];
    for (let i = 0; i < sorted.length;) {
      let j = i; while (j + 1 < sorted.length && sorted[j + 1].n === sorted[j].n + 1 && !sorted[j + 1].at && !sorted[i].at) j++;
      if (j - i >= 2) { parts.push(`[${sorted[i].n}]–[${sorted[j].n}]`); i = j + 1; }
      else { parts.push(`[${sorted[i].n}${sorted[i].at ? `, ${loc(sorted[i].at)}` : ''}]`); i++; }
    }
    return parts.join(', ');
  }
  const one = (it: CiteItem) => {
    const r = c.refs.get(it.tag)!;
    const name = citedName(c.style, r), who = people(r.author).length ? name : '';
    const at = it.at ? (c.style === 'mla' || c.style === 'chicago' ? it.at.replace(/^pp?\.\s*/, '') : loc(it.at)) : '';
    if (c.style === 'mla') {
      /* MLA has no year; when the same author has two works here, a short title tells them apart */
      const fam = people(r.author)[0]?.family, twin = !!fam && [...c.refs.values()].some(x => x !== r && people(x.author)[0]?.family === fam);
      const t = twin ? `, ${r.title.split(/[:.?]/)[0].split(/\s+/).slice(0, 4).join(' ')}` : '';
      return o.narrative ? `${name}${at || t ? ` (${[t.replace(/^, /, ''), at].filter(Boolean).join(' ')})` : ''}` : `${name}${t}${at ? ` ${at}` : ''}`;
    }
    const y = yearL(c, r);
    if (o.narrative) return `${who ? who.replace(' & ', ' and ') : name} (${y}${at ? `, ${at}` : ''})`;
    return c.style === 'chicago' ? `${name} ${y}${at ? `, ${at}` : ''}` : `${name}, ${y}${at ? `, ${at}` : ''}`;
  };
  const sorted = c.style === 'apa' || c.style === 'harvard' ? [...its].sort((a, b) => one(a).localeCompare(one(b))) : its;
  if (o.narrative) return sorted.map(one).join('; ');
  return `(${sorted.map(one).join('; ')})`;
}

/* ---- the list at the end */
function apa(c: StyleCtx, r: Ref): string {
  const ns = people(r.author), k = r.kind ?? 'other';
  const nm = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.family)}, ${esc(initials(n.given))}`.replace(/, $/, '')}${sfxComma(n)}`);
  const who = !ns.length ? '' : ns.length === 1 ? nm(ns[0]) : ns.length > 20 ? `${ns.slice(0, 19).map(nm).join(', ')}, … ${nm(ns[ns.length - 1])}` : `${ns.slice(0, -1).map(nm).join(', ')}, & ${nm(ns[ns.length - 1])}`;
  const dp = dateParts(r.date);
  const when = `(${esc(yearL(c, r))}${k === 'web' && dp?.m ? `, ${MON[dp.m - 1]}${dp.d ? ` ${dp.d}` : ''}` : ''}).`;
  const eds = people(r.editor);
  const edNames = eds.length ? `${join(eds.map(n => (n.org ? esc(n.family) : `${esc(initials(n.given))} ${esc(n.family)}`)), ' & ', ', & ')} (${eds.length > 1 ? 'Eds.' : 'Ed.'}), ` : '';
  const notes = [ed(r.edition, 'ed.'), r.number && k !== 'thesis' ? `${k === 'report' && /^\d/.test(r.number) ? 'Report No. ' : ''}${r.number}` : ''].filter(Boolean);
  const bracket = k === 'thesis' ? ` [${esc(r.number || 'Doctoral dissertation')}${r.publisher ? `, ${esc(r.publisher)}` : ''}]` : k === 'dataset' ? ' [Data set]' : '';
  const italicTitle = k !== 'article' && k !== 'chapter' && k !== 'conference';
  const title = stop(`${italicTitle ? I(r.title) : esc(r.title)}${notes.length ? ` (${esc(notes.join(', '))})` : ''}${bracket}`);
  /* the publisher is left out when it is the author, as APA asks */
  const pub = r.publisher && k !== 'thesis' && !ns.some(n => n.org && n.family === r.publisher) ? `${esc(r.publisher)}.` : '';
  let source = '';
  if (k === 'article') source = r.container ? `${I(r.container)}${r.volume ? `, ${I(r.volume)}` : ''}${r.issue ? `(${esc(r.issue)})` : ''}${r.pages ? `, ${esc(r.pages)}` : ''}.` : '';
  else if (k === 'chapter' || k === 'conference') source = `${r.container ? `In ${edNames}${I(r.container)}${r.pages ? ` (${pp(r.pages)})` : ''}.` : ''} ${pub}`;
  else if (k === 'web') source = r.container || r.publisher ? `${esc(r.container || r.publisher || '')}.` : '';
  else source = pub;
  /* no author: the title takes the author's place */
  const out = who ? `${stop(who)} ${when} ${title} ${source}` : `${title} ${when} ${source}`;
  return `${out} ${doiLink(r)}`.replace(/\s+/g, ' ').trim();
}

function ieeeNames(v?: string) {
  const ns = people(v);
  const nm = (n: Name) => (n.org ? esc(n.family) : `${`${esc(initials(n.given))} ${esc(n.family)}`.trim()}${sfxSpace(n)}`);
  if (ns.length > 6) return `${nm(ns[0])} <i>et al.</i>`;
  return join(ns.map(nm), ' and ', ', and ');
}
function ieee(c: StyleCtx, r: Ref): string {
  const k = r.kind ?? 'other', who = ieeeNames(r.author), dp = dateParts(r.date);
  const when = `${dp?.m ? `${MON_IEEE[dp.m - 1]} ` : ''}${esc(r.year || 'n.d.')}`;
  const q = (s: string) => `“${esc(s)},”`;
  const doi = r.doi ? `, doi: ${esc(r.doi)}.` : r.url ? `. [Online]. Available: ${esc(r.url)}` : '.';
  const parts: string[] = [];
  if (who) parts.push(`${who},`);
  if (k === 'article') parts.push(q(r.title), [I(r.container ?? ''), r.volume && `vol. ${esc(r.volume)}`, r.issue && `no. ${esc(r.issue)}`, r.pages && pp(r.pages), when].filter(Boolean).join(', ') + doi);
  else if (k === 'conference') parts.push(q(r.title), `in ${[I(r.container ?? ''), r.place && esc(r.place), when, r.pages && pp(r.pages)].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'chapter') parts.push(q(r.title), `in ${I(r.container ?? '')}${r.editor ? `, ${ieeeNames(r.editor)}, ${people(r.editor).length > 1 ? 'Eds.' : 'Ed.'}` : ''}${r.edition ? ` ${esc(ed(r.edition, 'ed.'))}` : ''} ${[r.place ? `${esc(r.place)}: ${esc(r.publisher ?? '')}` : esc(r.publisher ?? ''), when, r.pages && pp(r.pages)].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'book') parts.push(stop(`${I(r.title)}${r.edition ? `, ${esc(ed(r.edition, 'ed.'))}` : ''}${r.series ? ` (${esc(r.series)}${r.volume ? `, vol. ${esc(r.volume)}` : ''})` : ''}`), `${[r.place ? `${esc(r.place)}: ${esc(r.publisher ?? '')}` : esc(r.publisher ?? ''), when].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'thesis') parts.push(q(r.title), `${[esc(/master/i.test(r.number ?? '') ? "M.S. thesis" : 'Ph.D. dissertation'), esc(r.publisher ?? ''), r.place && esc(r.place), when].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'report') parts.push(q(r.title), `${[esc(r.publisher ?? ''), r.place && esc(r.place), r.number && `Rep. ${esc(r.number)}`, when].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'standard') parts.push(`${I(r.title)},`, `${[r.number && esc(r.number), when].filter(Boolean).join(', ')}${doi}`);
  else if (k === 'web') {
    const acc = dateParts(r.accessed);
    parts.push(`“${esc(r.title)}.”`, `${r.container || r.publisher ? `${esc(r.container || r.publisher || '')}. ` : ''}${r.url ? esc(r.url) : ''}${acc ? ` (accessed ${MON_IEEE[acc.m - 1]} ${acc.d ? `${acc.d}, ` : ''}${acc.y}).` : ''}`);
  } else parts.push(q(r.title), `${[r.container && I(r.container), esc(r.publisher ?? ''), when].filter(Boolean).join(', ')}${doi}`);
  return `[${c.numbers.get(r.tag)}] ${parts.join(' ')}`.replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim();
}

function mla(_c: StyleCtx, r: Ref): string {
  const ns = people(r.author), k = r.kind ?? 'other';
  const first = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.family)}, ${esc(n.given)}`.replace(/, $/, '')}${sfxComma(n)}`);
  const rest = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.given)} ${esc(n.family)}`.trim()}${sfxSpace(n)}`);
  const who = !ns.length ? '' : ns.length === 1 ? first(ns[0]) : ns.length === 2 ? `${first(ns[0])}, and ${rest(ns[1])}` : `${first(ns[0])}, et al`;
  const dp = dateParts(r.date);
  const date = dp?.d ? `${dp.d} ${MON_MLA[dp.m - 1]} ${dp.y}` : dp?.m ? `${MON_MLA[dp.m - 1]} ${dp.y}` : esc(r.year);
  const contained = k === 'article' || k === 'chapter' || k === 'conference' || (k === 'web' && !!r.container);
  const title = contained ? `“${stop(esc(r.title))}”` : stop(I(r.title));
  const eds = people(r.editor);
  const box = [
    contained && r.container ? I(r.container) : '',
    eds.length ? `edited by ${join(eds.map(rest), ' and ', ', and ')}` : '',
    r.edition ? esc(ed(r.edition, 'ed.')) : '',
    r.volume ? `vol. ${esc(r.volume)}` : '', r.issue ? `no. ${esc(r.issue)}` : '',
    r.publisher && !(ns.length === 1 && ns[0].org && ns[0].family === r.publisher) && k !== 'article' ? esc(r.publisher) : '',
    date, r.pages ? pp(r.pages) : '',
    r.doi ? `https://doi.org/${esc(r.doi)}` : r.url ? esc(r.url.replace(/^https?:\/\//, '')) : '',
  ].filter(Boolean).join(', ');
  /* the series, after everything else */
  return `${who ? `${stop(who)} ` : ''}${title} ${box ? stop(box) : ''}${r.series ? ` ${stop(esc(r.series))}` : ''}`.replace(/\s+/g, ' ').trim();
}

function chicago(c: StyleCtx, r: Ref): string {
  const ns = people(r.author), k = r.kind ?? 'other';
  const first = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.family)}, ${esc(n.given)}`.replace(/, $/, '')}${sfxComma(n)}`);
  const rest = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.given)} ${esc(n.family)}`.trim()}${sfxSpace(n)}`);
  const list = ns.length > 10 ? [...ns.slice(0, 7)] : ns;
  let who = !list.length ? '' : list.length === 1 ? first(list[0]) : `${first(list[0])}, ${join(list.slice(1).map(rest), ' and ', ', and ').replace(/^/, list.length === 2 ? 'and ' : '')}`;
  if (list.length > 2) who = `${first(list[0])}, ${list.slice(1, -1).map(rest).join(', ')}, and ${rest(list[list.length - 1])}`;
  if (ns.length > 10) who = `${who.replace(/, and ([^,]+)$/, ', $1')}, et al`;
  const y = esc(yearL(c, r));
  const link = r.doi ? `https://doi.org/${esc(r.doi)}.` : r.url ? `${esc(r.url)}.` : '';
  const pubAt = [r.place && esc(r.place), r.publisher && esc(r.publisher)].filter(Boolean).join(': ');
  const eds = people(r.editor), edBy = eds.length ? `edited by ${join(eds.map(rest), ' and ', ', and ')}, ` : '';
  let body = '';
  if (k === 'article') body = `“${stop(esc(r.title))}” ${I(r.container ?? '')}${r.volume ? ` ${esc(r.volume)}` : ''}${r.issue ? ` (${esc(r.issue)})` : ''}${r.pages ? `: ${esc(r.pages)}` : ''}.`;
  else if (k === 'chapter' || k === 'conference') body = `“${stop(esc(r.title))}” In ${I(r.container ?? '')}, ${edBy}${r.pages ? `${esc(r.pages)}. ` : ''}${pubAt ? `${pubAt}.` : ''}`;
  else if (k === 'web') body = `“${stop(esc(r.title))}” ${r.container || r.publisher ? `${esc(r.container || r.publisher || '')}.` : ''}`;
  else if (k === 'thesis') body = `“${stop(esc(r.title))}” ${esc(r.number || 'PhD diss.')}, ${esc(r.publisher ?? '')}.`;
  else body = `${stop(I(r.title))} ${r.edition ? `${stop(esc(ed(r.edition, 'ed.')))} ` : ''}${r.series ? `${stop(`${esc(r.series)}${r.volume ? ` ${esc(r.volume)}` : ''}`)} ` : ''}${r.number ? `${stop(esc(r.number))} ` : ''}${pubAt ? `${pubAt}.` : ''}`;
  return `${who ? `${stop(who)} ` : ''}${y}. ${body} ${link}`.replace(/\s+/g, ' ').replace(/,\s*\./g, '.').trim();
}

function harvard(c: StyleCtx, r: Ref): string {
  const ns = people(r.author), k = r.kind ?? 'other';
  const nm = (n: Name) => (n.org ? esc(n.family) : `${`${esc(n.family)}, ${esc(initials(n.given))}`.replace(/, $/, '')}${sfxComma(n)}`);
  const who = ns.length >= 4 ? `${nm(ns[0])} <i>et al.</i>` : join(ns.map(nm), ' and ', ', and ').replace(/, and /, ' and ');
  const head = `${who || I(r.title)} (${esc(yearL(c, r))})`;
  const link = r.doi ? ` Available at: https://doi.org/${esc(r.doi)}.` : r.url ? ` Available at: ${esc(r.url)}${r.accessed ? ` (Accessed: ${esc(r.accessed)})` : ''}.` : '';
  const pubAt = [r.place && esc(r.place), r.publisher && esc(r.publisher)].filter(Boolean).join(': ');
  const eds = people(r.editor), edIn = eds.length ? `${join(eds.map(nm), ' and ', ' and ')} (${eds.length > 1 ? 'eds' : 'ed.'}) ` : '';
  let body = '';
  if (k === 'article') body = `‘${esc(r.title)}’, ${I(r.container ?? '')}${r.volume ? `, ${esc(r.volume)}${r.issue ? `(${esc(r.issue)})` : ''}` : ''}${r.pages ? `, ${pp(r.pages)}` : ''}.`;
  else if (k === 'chapter' || k === 'conference') body = `‘${esc(r.title)}’, in ${edIn}${I(r.container ?? '')}.${pubAt ? ` ${pubAt}` : ''}${r.pages ? `, ${pp(r.pages)}` : ''}.`;
  else if (k === 'thesis') body = `${I(r.title)}. ${esc(r.number || 'PhD thesis')}. ${esc(r.publisher ?? '')}.`;
  else body = `${I(r.title)}.${r.edition ? ` ${esc(ed(r.edition, 'edn'))}.` : ''}${r.number ? ` ${esc(r.number)}.` : ''}${pubAt || r.series ? ` ${[pubAt, r.series && `(${esc(r.series)}${r.volume ? `, ${esc(r.volume)}` : ''})`].filter(Boolean).join(' ')}.` : ''}`;
  /* with no author the title leads, so it is not said again */
  return `${head} ${who ? body : body.replace(I(r.title), '').replace(`‘${esc(r.title)}’, `, '').replace(/^\.\s*/, '')}${link}`.replace(/\s+/g, ' ').trim();
}

/** One entry in the list, as HTML. */
export function entry(c: StyleCtx, r: Ref): string {
  return c.style === 'apa' ? apa(c, r) : c.style === 'ieee' ? ieee(c, r) : c.style === 'mla' ? mla(c, r) : c.style === 'chicago' ? chicago(c, r) : harvard(c, r);
}
/** The whole list, in the style's order: by citation number (IEEE), else by first author, year and title. */
export function bibliography(c: StyleCtx, only?: Iterable<string>): { tag: string; html: string }[] {
  const keep = only ? new Set(only) : null;
  const refs = [...c.refs.values()].filter(r => !keep || keep.has(r.tag));
  const key = (r: Ref) => `${(people(r.author)[0]?.family ?? r.title).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '')}|${people(r.author).slice(1).map(fam).join(' ').toLowerCase()}|${r.year}${c.letter.get(r.tag) ?? ''}|${r.title.toLowerCase()}`;
  const sorted = c.style === 'ieee' ? refs.sort((a, b) => c.numbers.get(a.tag)! - c.numbers.get(b.tag)!) : refs.sort((a, b) => key(a).localeCompare(key(b)));
  return sorted.map(r => ({ tag: r.tag, html: entry(c, r) }));
}
