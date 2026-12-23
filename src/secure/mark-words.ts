// Where some words, or a pattern such as e-mail addresses, stand in a file: the boxes to redact, and the places that
// cannot be marked. Used by the Redact window (Mark all) and by a redaction with no window (tools/protect/redact-run.ts).
import type { Renderer } from '../engine/pdfium';
import type { Box } from './redact';
import { RTL, looseCount, type Wanted } from './find-elsewhere';

export const PATTERNS: [string, string, string][] = [
  ['', 'Words I type', ''],
  ['email', 'E-mail addresses', '[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+'],
  ['ipv4', 'IPv4 addresses', '\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?:/\\d{1,2})?\\b'],
  /* full and compressed forms (fe80::1, ::1, 2001:db8::, ::ffff:192.0.2.1), never a piece of a longer one */
  ['ipv6', 'IPv6 addresses', '(?<![\\w:])(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|::(?:ffff(?::0{1,4})?:)?(?:\\d{1,3}\\.){3}\\d{1,3}|:(?::[0-9a-fA-F]{1,4}){1,7}|(?:[0-9a-fA-F]{1,4}:){1,7}:)(?![\\w:]|\\.\\d)'],
  ['mac', 'MAC addresses', '\\b[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}\\b'],
  /* North American, any written with + or 00 and a country code, and local ones that start with 0. A country's own number of
     digits ends the number: the amount in the next column is not part of it */
  ['phone', 'Phone numbers', '(?<![\\w+])(?:\\+?\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}\\b|(?<![\\w+])(?<!\\d )(?:\\+|00)(?:(?:1)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){10}(?!\\w)|(?:44)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){9,10}(?!\\w)|(?:49)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){7,11}(?:-\\d{1,4})?(?!\\w)|(?:43)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){7,12}(?:-\\d{1,4})?(?!\\w)|(?:39)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){8,11}(?!\\w)|(?:33|34|31|41|48|27|351|61|66|234|254|212|213|380|420|421|971)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){8,9}(?!\\w)|(?:36|40|385|386|358|84|82|972|962|966|359)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){8,10}(?!\\w)|(?:32|46|353|352)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){7,9}(?!\\w)|(?:45|47|65|852|853|961|965|968|973|974|216|370|371|372)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){7,8}(?!\\w)|(?:91|92|90|52|7|880|54|57|58|30|63|886)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){10}(?!\\w)|(?:81|55|20|60|62|56|51|64|977|94)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){8,11}(?!\\w)|(?:86)(?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){10,11}(?!\\w)|[1-9](?:[ .\\-\\u00a0\\u2011]?\\(0\\))?(?:[ .\\-\\u00a0\\u2011/()]{0,3}\\d){7,13}(?!\\w))|(?<![\\w.,/+-])(?<!\\d )(?=\\(?0(?:[ \\-\\u00a0\\u2011/()]{0,2}\\d){8,10}(?![\\w.,/-]*\\d))(?:\\(0\\d{1,4}\\)|0\\d{1,4})(?:[ \\-\\u00a0\\u2011/]{1,2}\\d{2,8}){1,4}(?!\\w)'],
  ['card', 'Card-like numbers', '\\b(?:\\d[ -]?){13,19}\\b'],
  ['imsi', 'IMSI / IMEI numbers', '\\b\\d{15}\\b'],
];

export interface Places {
  boxes: { page: number; box: Box }[];
  /** what was looked for: Redact also takes it out of bookmark titles and alternate text */
  wanted: Wanted[];
  /** words found nowhere on a page */
  absent: string[];
  /** what the pattern found in the text but could not be marked on the page */
  unmarked: string[];
  /** pages (from 1) where the words also stand split over lines or with joined letters, which cannot be marked */
  missed: number[];
  /** other places that hold them: the ones Redact cleans too, and the ones it does not change */
  cleaned: string[]; elsewhere: string[];
  /** each page's text, as it was looked in */
  texts: string[];
}
const SAME: [RegExp, string][] = [[/['\u2018\u2019\u201b\u02bc]/, "['\u2018\u2019\u201b\u02bc]"], [/["\u201c\u201d\u201f]/, '["\u201c\u201d\u201f]'], [/[-\u2010-\u2015\u2212]/, '[-\u2010-\u2015\u2212]']];
/** The other ways the pages write a word: with curly quotes or a long dash, and, for Arabic and Hebrew, letter by letter
 *  from the left, as some programs store it. */
function spellings(w: string, texts: string[]): string[] {
  const any = (s: string) => new RegExp([...s].map(c => SAME.find(([x]) => x.test(c))?.[1] ?? c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join(''), 'giu');
  const out = new Set<string>(), back = RTL.test(w) ? [...w].reverse().join('') : w;
  for (const s of new Set([w, back])) if (s !== w || SAME.some(([x]) => x.test(s))) for (const x of texts) for (const m of x.matchAll(any(s))) out.add(m[0]);
  /* (a heading set wide, "S E C R E T", which some programs write with a space after each letter; with two spaces or more
     between the words) */
  const letters = [...w.replace(/\s+/g, '')];
  if (letters.length > 3 && /^[\p{L}\p{N}\s]+$/u.test(w)) for (const x of texts) for (const m of x.matchAll(new RegExp(`(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}] )${w.trim().split(/\s+/).map(p => [...p].join(' ')).join(' {1,4}')}(?! ?[\\p{L}\\p{N}](?![\\p{L}\\p{N}]))(?![\\p{L}\\p{N}])`, 'giu'))) out.add(m[0]);
  out.delete(w);
  return [...out];
}

/** Whether a page's text holds a match of the pattern with a line break inside it, which neither the pattern nor the page
 *  search finds: an address or a number that goes on on the next line. A column of numbers is not one. */
export function splitOver(text: string, pat: string): boolean {
  const src = PATTERNS.find(p => p[0] === pat)?.[2]; if (!src || !['email', 'phone', 'card', 'ipv6', 'mac'].includes(pat)) return false;
  /* (a word broken with a hyphen is given with this mark where the line ended, often with no line break) */
  const lines = text.replace(/[\u00ad\ufffe](\r?\n)?/g, '\n').split(/\r?\n/).map(l => l.trim()), whole = new RegExp(src), gap = pat === 'phone' || pat === 'card' ? ' ' : '';
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i].slice(-80), b = lines[i + 1].slice(0, 80), join = /-$/.test(a) ? '' : gap;
    for (const m of `${a}${join}${b}`.matchAll(new RegExp(src, 'g'))) {
      const at = a.length - m.index, left = m[0].slice(0, at).trim(), right = m[0].slice(at).trim();
      if (at <= 0 || !right || whole.test(left) || whole.test(right)) continue;
      if (gap && ![left, right].some(x => /\d[\s.-]+\(?\d/.test(x.replace(/\)/g, '')))) continue;
      return true;
    }
  }
  return false;
}

/** Pages (from 1) where one of the words, or a match, starts at the end of one and goes on at the top of the next: both. */
export function overPages(texts: string[], words: string[], pat: string): number[] {
  return texts.flatMap((x, i) => {
    if (i + 1 >= texts.length) return [];
    /* (no further than the longest of the words, so a page is not read twice) */
    const n = Math.max(80, ...words.map(w => w.length * 2)), a = x.trimEnd().slice(-n), b = texts[i + 1].trimStart().slice(0, n);
    return words.some(w => looseCount(`${a}\n${b}`, w) > looseCount(a, w) + looseCount(b, w)) || splitOver(`${a.split(/\r?\n/).pop()}\n${b.split(/\r?\n/)[0]}`, pat) ? [i + 1, i + 2] : [];
  });
}

/** `key`: the file as the renderer has it open. `pat`: a pattern's id, or ''. */
export async function placesOf(renderer: Renderer, key: string, rev: { bytes: Uint8Array; pageCount: number }, o: { pat: string; words: string[] }): Promise<Places> {
  const re = o.pat ? new RegExp(PATTERNS.find(p => p[0] === o.pat)![2], 'g') : null;
  const strings = new Set<string>(), boxes: Places['boxes'] = [], absent: string[] = [];
  const texts: string[] = [];
  for (let i = 0; i < rev.pageCount; i++) texts.push(await renderer.pageText(key, i));
  if (re) for (const x of texts) for (const m of x.matchAll(re)) strings.add(m[0].trim());
  /* words typed count too, beside the pattern chosen */
  for (const w of o.words) strings.add(w);
  const hitsOn = new Map<string, Map<number, number>>();
  for (const s of strings) {
    const on = new Map<number, number>(), at = new Set<string>(); hitsOn.set(s, on);
    for (const as of [s, ...(o.words.includes(s) ? spellings(s, texts) : [])]) for (const hit of await renderer.search(key, as, { matchCase: false, wholeWord: false })) {
      const here = `${hit.pageIndex}:${hit.charIndex}`; if (at.has(here)) continue; at.add(here);
      on.set(hit.pageIndex, (on.get(hit.pageIndex) ?? 0) + 1);
      for (const rc of hit.rects) boxes.push({ page: hit.pageIndex, box: { x: rc.origin.x - 1, y: rc.origin.y - 1, w: rc.size.width + 2, h: rc.size.height + 2 } });
    }
  }
  const { foundElsewhere, cleanedByRedact } = await import('./find-elsewhere');
  const missed = new Set<number>();
  for (const w of o.words) {
    if (!hitsOn.get(w)!.size) absent.push(w);
    texts.forEach((x, i) => { if (looseCount(x, w) > (hitsOn.get(w)!.get(i) ?? 0)) missed.add(i + 1); });
  }
  if (re) texts.forEach((x, i) => { if (splitOver(x, o.pat)) missed.add(i + 1); });
  for (const n of overPages(texts, o.words, o.pat)) missed.add(n);
  const wanted: Wanted[] = [...(re ? [re] : []), ...o.words];
  /* (the pattern chosen too: Redact takes its matches out of those places as well) */
  const found = await foundElsewhere(rev.bytes, wanted).catch(() => []), ours = cleanedByRedact();
  return { boxes, wanted, absent, texts, unmarked: [...strings].filter(x => !hitsOn.get(x)!.size && !o.words.includes(x)), missed: [...missed].sort((a, b) => a - b), cleaned: found.filter(p => ours.includes(p)), elsewhere: found.filter(p => !ours.includes(p)) };
}

/** The pages (from 1) of a file where words or matches looked for can still be read, whole or split: the last look after a
 *  redaction. `asked`: each Mark all, its words and its pattern. */
export async function stillOn(renderer: Renderer, key: string, out: Uint8Array, pages: number, asked: { words: string[]; pat: string }[]): Promise<number[]> {
  if (!asked.length) return [];
  const texts: string[] = [];
  await renderer.sync(key, -1, out);
  try { for (let i = 0; i < pages; i++) texts.push(await renderer.pageText(key, i)); }
  finally { void renderer.close(key); }
  const on = new Set<number>();
  for (const { words, pat } of asked) {
    const re = pat ? new RegExp(PATTERNS.find(p => p[0] === pat)![2]) : null;
    for (const n of overPages(texts, words, pat)) on.add(n);
    texts.forEach((x, i) => { if (words.some(w => looseCount(x, w)) || re?.test(x) || splitOver(x, pat)) on.add(i + 1); });
  }
  return [...on].sort((a, b) => a - b);
}
