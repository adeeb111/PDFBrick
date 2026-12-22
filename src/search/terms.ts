// The words of a text as the index and Ask compare them: plain, lower case and without their endings ("Invoices," is
// "invoic"), with the words that only ask, point or join left out. One place, so the word list kept on disk (store.ts)
// and Ask's search (agent/find.ts) always split a text alike.

/** Words that ask, point or join: they say nothing about what to look for. */
export const QUIET = new Set(('a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my ' +
  'of on or our please show tell than that the their them there these they this those to us was we were what when where which who whom ' +
  'whose why will with would you your about any all find get give list much many say says said need want know let lets one ones some ' +
  'pdfbrick file files document documents page pages much many lot lots so too very just really also any there here its im get got cant dont doesnt isnt please ok okay hi hey thanks thank i\'m it\'s').split(' '));

/** The words of a text that carry meaning, plain and lower case ("Invoices," → "invoice"). Numbers stay as written. */
export function terms(text: string): string[] {
  const out: string[] = [];
  /* PDF/A, PDF/X and PDF/UA are names of their own, not "pdf" and a letter */
  for (const m of text.toLowerCase().replace(/\bpdf\s?\/\s?(a|x|ua|e|vt)\b/g, 'pdf$1').matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)) {
    let w = m[0].replace(/['’.-]+$/, '').replace(/['’]s$/, '');
    /* "Wi-Fi" is "wifi", "e-mail" is "email"; "well-known" is "well known", so it meets the spaced form either way
       (a number such as 2026-03-04 keeps its dashes) */
    if (/^\p{L}[\p{L}-]*-\p{L}+$/u.test(w)) {
      const bits = w.split('-').filter(Boolean);
      if (bits.every(b => b.length >= 3)) { for (const b of bits) if (!QUIET.has(b) && b.length <= 40) out.push(stem(b)); continue; }
      if (w.length <= 12) w = w.replace(/-/g, '');
    }
    if (!w || QUIET.has(w) || w.length > 40) continue;
    /* (stem keeps a number as written) */
    out.push(stem(w));
  }
  return out;
}
/** A word without its ending, so "invoices", "invoiced" and "invoicing" are found as one. */
export function stem(w: string): string {
  if (/\d/.test(w)) return w;
  /* a short plural is its own word without the s (fees, days, ends); not bus, gas, less, this, nor news and lens */
  if (w.length === 4 && /[^suia]s$/.test(w) && w !== 'news' && w !== 'lens') return w.slice(0, 3);
  if (w.length <= 4) return w;
  /* expire, expires, expired → expir: a final e goes too, so every form is one word (agree, agreed → agre; close,
     closed → clos: the s left once "ed" goes is the word's own, not a plural) */
  const r0 = w.replace(/(?:ies)$/, 'y').replace(/(?:sses)$/, 'ss');
  const r1 = r0.replace(/(?:ing|ed)$/, '');
  const r = r1 !== r0 ? r1 : r0.replace(/([^s])s$/, '$1');
  return r.length >= 5 ? r.replace(/e$/, '') : r;
}
