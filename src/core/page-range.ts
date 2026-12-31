import { t } from '../i18n/i18n';

/** "1-3, 5, 8-" → [0,1,2,4,7,…]; empty = all pages. 1-based in, 0-based out. */
export function parsePages(s: string, total: number, inOrder = false): number[] {
  /* (Word turns 1-3 into 1–3, and numbers may be typed in Arabic, Persian, Hindi or Bengali digits) */
  const text = s.trim().replace(/[\u2010-\u2015\u2212\uff0d]/g, '-').replace(/[\u060c\u3001\uff0c]/g, ',').replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\uff10-\uff19]/g, c => String((c.charCodeAt(0) - (c < '\u06f0' ? 0x660 : c < '\u0966' ? 0x6f0 : c < '\u09e6' ? 0x966 : c < '\uff10' ? 0x9e6 : 0xff10))));
  if (!text) return Array.from({ length: total }, (_, i) => i);
  const out = new Set<number>();
  // "1 - 3" is a range like "1-3" (spaces round the dash are closed up first)
  for (const part of text.replace(/\s*-\s*/g, '-').split(/[,;\s]+/).filter(Boolean)) {
    if (part === '-') throw new Error(t('"-" needs a page on at least one side, like 3-5 or 3-.'));
    const m = /^(\d*)\s*-\s*(\d*)$/.exec(part) ?? /^(\d+)$/.exec(part);
    if (!m) throw new Error(t('"{part}" is not a page or range.', { part }));
    let a = Number(m[1] || 1), b = m[2] === undefined ? a : Number(m[2] || total);
    // a range typed backwards ("3-1") means the same pages as "1-3"
    const down = !!m[1] && !!m[2] && a > b;
    if (down) [a, b] = [b, a];
    if (a < 1 || b > total || a > b) throw new Error(t('Pages go from 1 to {total}.', { total }));
    /* (in the order typed, 3-1 is 3, 2, 1) */
    if (down && inOrder) for (let i = b; i >= a; i--) out.add(i - 1);
    else for (let i = a; i <= b; i++) out.add(i - 1);
  }
  /* in the order typed when asked (Extract pages: "3, 1" makes page 3 first; round 2, WEBTOOLS-4) */
  return inOrder ? [...out] : [...out].sort((x, y) => x - y);
}
