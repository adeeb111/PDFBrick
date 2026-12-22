// Where some words, or a pattern such as e-mail addresses, stand in a file: the boxes to redact, and the places that
// cannot be marked. Used by the Redact window (Mark all) and by a redaction with no window (tools/protect/redact-run.ts).
import type { Renderer } from '../engine/pdfium';
import type { Box } from './redact';
import type { Wanted } from './find-elsewhere';

export const PATTERNS: [string, string, string][] = [
  ['', 'Words I type', ''],
  ['email', 'E-mail addresses', '[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+'],
  ['ipv4', 'IPv4 addresses', '\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?:/\\d{1,2})?\\b'],
  /* full and compressed forms (fe80::1, ::1, 2001:db8::, ::ffff:192.0.2.1), never a piece of a longer one */
  ['ipv6', 'IPv6 addresses', '(?<![\\w:])(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|::(?:ffff(?::0{1,4})?:)?(?:\\d{1,3}\\.){3}\\d{1,3}|:(?::[0-9a-fA-F]{1,4}){1,7}|(?:[0-9a-fA-F]{1,4}:){1,7}:)(?![\\w:]|\\.\\d)'],
  ['mac', 'MAC addresses', '\\b[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}\\b'],
  ['phone', 'Phone numbers', '(?<![\\w+])(?:\\+?\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}\\b'],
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
}
/** `key`: the file as the renderer has it open. `pat`: a pattern's id, or ''. */
export async function placesOf(renderer: Renderer, key: string, rev: { bytes: Uint8Array; pageCount: number }, o: { pat: string; words: string[] }): Promise<Places> {
  const re = o.pat ? new RegExp(PATTERNS.find(p => p[0] === o.pat)![2], 'g') : null;
  const strings = new Set<string>(), boxes: Places['boxes'] = [], absent: string[] = [];
  if (re) for (let i = 0; i < rev.pageCount; i++) for (const m of (await renderer.pageText(key, i)).matchAll(re)) strings.add(m[0].trim());
  /* words typed count too, beside the pattern chosen */
  for (const w of o.words) strings.add(w);
  const hitsOn = new Map<string, Map<number, number>>();
  for (const s of strings) {
    const on = new Map<number, number>(); hitsOn.set(s, on);
    for (const hit of await renderer.search(key, s, { matchCase: false, wholeWord: false })) {
      on.set(hit.pageIndex, (on.get(hit.pageIndex) ?? 0) + 1);
      for (const rc of hit.rects) boxes.push({ page: hit.pageIndex, box: { x: rc.origin.x - 1, y: rc.origin.y - 1, w: rc.size.width + 2, h: rc.size.height + 2 } });
    }
  }
  const { looseCount, foundElsewhere, cleanedByRedact } = await import('./find-elsewhere');
  const missed = new Set<number>();
  for (const w of o.words) {
    if (!hitsOn.get(w)!.size) absent.push(w);
    for (let i = 0; i < rev.pageCount; i++) if (looseCount(await renderer.pageText(key, i), w) > (hitsOn.get(w)!.get(i) ?? 0)) missed.add(i + 1);
  }
  const wanted: Wanted[] = [...(re ? [re] : []), ...o.words];
  /* (the pattern chosen too: Redact takes its matches out of those places as well) */
  const found = await foundElsewhere(rev.bytes, wanted).catch(() => []), ours = cleanedByRedact();
  return { boxes, wanted, absent, unmarked: [...strings].filter(x => !hitsOn.get(x)!.size && !o.words.includes(x)), missed: [...missed].sort((a, b) => a - b), cleaned: found.filter(p => ours.includes(p)), elsewhere: found.filter(p => !ours.includes(p)) };
}
