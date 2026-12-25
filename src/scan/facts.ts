// What a scanned paper says about itself: who it is from, what it is, its date, a day it is due or ends, its total, and
// a name made from them. Rules only, from the words the offline reader found; what is not clear is left out.
import { classify, dateAt, factsOf, type Cat } from '../library/sort';

export interface Word { s: string; x: number; y: number; w: number; h: number }
export interface Line { text: string; h: number; y: number }
export interface ScanFacts { from?: string; kind?: Cat; date?: string; due?: string; amount?: number; currency?: string; /** the largest words near the top */ title?: string }

/** Words in reading order put into lines; a wide gap (the next column) starts a new one. */
export function linesOf(words: Word[]): Line[] {
  const out: (Line & { x1: number; n: number })[] = [];
  for (const w of words) {
    const l = out[out.length - 1];
    if (l && Math.abs(l.y - (w.y + w.h / 2)) < Math.max(l.h, w.h) * 0.6 && w.x > l.x1 - w.h && w.x - l.x1 < Math.max(l.h, w.h) * 3) { l.text += ` ${w.s}`; l.x1 = w.x + w.w; l.h = (l.h * l.n + w.h) / (l.n + 1); l.n++; }
    else out.push({ text: w.s, h: w.h, y: w.y + w.h / 2, x1: w.x + w.w, n: 1 });
  }
  return out.map(({ text, h, y }) => ({ text, h, y }));
}

/* words that start with a capital on many papers and name no one */
const PLAIN = new Set(`dear the this that these those your you our we us all any and for from with without if in on at to by of is are it not no yes please thank thanks here there how what when where who why new use log call visit see get take pay paid payment payments order orders date dates time sum memo signature signed sign name names first last address city province state country postal code zip phone tel fax email mail web website www page pages total totals subtotal amount amounts balance balances interest rate rates savings offer offers credit debit card cards account accounts number numbers no valid until bill bills invoice invoices receipt receipts statement statements letter form forms report reports customer customers client service services product products personal line transfer cheque cheques check checks bank dollars dollar cents tax taxes hst gst pst vat qty item items description price cash change due terms conditions important notice attention re ref reference subject monthly annual regular special january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday mr mrs ms dr miss toronto ottawa montreal ontario quebec canada street avenue road suite unit floor box station more less transaction transactions information details contact summary period office department section part copy original`.split(' '));
const LEGAL = /\b(?:Ltd|Limited|Inc|Corp|Corporation|LLC|LLP|GmbH|plc|SARL|Pvt)\b\.?/;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** Who a paper is from: a name that comes back on it, above all by itself or in large letters (a logo), or whose web
 *  address is on it; never the person it is written to. Undefined when nothing stands out. */
export function senderOf(lines: Line[]): string | undefined {
  const text = lines.map(l => l.text).join('\n'), mid = median(lines.map(l => l.h)), to = new Set<string>();
  for (const m of text.matchAll(/(?:^|\n)\s*(?:dear|bonjour|cher|chère|estimad[oa]|bill to|ship to|sold to|attention|attn)\b[ :]*([^\n,]{2,60})/gi)) for (const w of m[1].toLowerCase().split(/[^\p{L}]+/u)) to.add(w);
  const seen = new Map<string, { n: number; as: string }>(), add = (raw: string, n: number) => { const as = raw.replace(/[.,:;®™*]+$/, ''), k = as.toLowerCase(); if (as.length < 3 || PLAIN.has(k) || to.has(k)) return; const e = seen.get(k) ?? { n: 0, as }; e.n += n; if (/\p{Ll}/u.test(as)) e.as = as; seen.set(k, e); };
  for (const l of lines) {
    const words = l.text.trim().split(/\s+/), big = l.h > mid * 1.35;
    for (const [i, raw] of words.entries()) {
      const w = raw.replace(/^[("'“]+/, ''); if (!/^\p{Lu}[\p{L}&'’-]{2,}/u.test(w)) continue;
      const caps = !/\p{Ll}/u.test(w), alone = words.length === 1;
      /* (all in capitals is how forms label their boxes: it counts little unless it is large) */
      add(w, caps && !big ? 0.3 : (i ? 1 : 0.8) + (alone ? 1.5 : 0) + (big && words.length <= 3 ? 1.5 : 0));
    }
  }
  /* (its web or mail address: strong when the name itself is on the page) */
  for (const m of text.matchAll(/(?:www\.|@|https?:\/\/)([a-z0-9-]{3,})\.(?:com|ca|org|net|gov|gc|co|bd|uk|fr|de|in)\b/gi)) { const k = m[1].toLowerCase().replace(/-/g, ''); if (/^(gmail|outlook|hotmail|yahoo|icloud)$/.test(k)) continue; const e = seen.get(k); if (e) e.n += 3; else seen.set(k, { n: 2.6, as: m[1][0].toUpperCase() + m[1].slice(1) }); }
  const named = lines.slice(0, 12).find(l => LEGAL.test(l.text) && l.text.length < 60);
  const top = [...seen.values()].sort((a, b) => b.n - a.n);
  if (top[0] && top[0].n >= 4 && (!top[1] || top[0].n >= top[1].n * 1.25)) return top[0].as;
  if (named) { const f = factsOf(named.text).party; if (f && LEGAL.test(f)) return f; }
  return undefined;
}

/** GREENLEAF MARKET as Greenleaf Market; short ones (TD, IBM, CIBC) are left as they are. */
const calm = (s: string) => (/\p{Ll}/u.test(s) ? s : s.replace(/\p{Lu}{5,}/gu, w => w[0] + w.slice(1).toLowerCase()));

const DUE = /(?:offer ends?|ends?(?: on)?|ending|expir(?:es|y|ation)?(?: on| date)?|due(?: by| on| date)?|pay(?:able)? by|before|by|until|till|no later than|deadline|avant le|jusqu'au|échéance|antes del|hasta el|vence(?: el)?)[\s:]*$/i;
/** The first day still to come that something ends or is due. */
export function dueOf(text: string, today: string): string | undefined {
  let best: string | undefined;
  for (let at = 0, k = 0; k < 60; k++) {
    const d = dateAt(text.slice(at)); if (!d) break;
    const from = at + d.at;
    if (DUE.test(text.slice(Math.max(0, from - 30), from).replace(/\s+/g, ' ')) && d.v >= today && d.v < `${Number(today.slice(0, 4)) + 6}` && (!best || d.v < best)) best = d.v;
    at = from + Math.max(1, d.len);
  }
  return best;
}

/** The headline: the largest words in the upper half, two or three lines of them at most. */
export function titleOf(lines: Line[]): string | undefined {
  const bottom = Math.max(0, ...lines.map(l => l.y)), up = lines.filter(l => l.y < bottom * 0.5 && /\p{L}{3}/u.test(l.text)); if (!up.length) return undefined;
  const h = Math.max(...up.map(l => l.h)); if (h < median(lines.map(l => l.h)) * 1.3) return undefined;
  const first = up.findIndex(l => l.h > h * 0.85); let out = '';
  for (const l of up.slice(first, first + 3)) { if (l.h < h * 0.75) break; const next = `${out} ${l.text}`.trim(); if (next.length > 44) break; out = next; }
  return out.replace(/[.,:;]+$/, '').trim() || undefined;
}

export function scanFacts(lines: Line[], today: string): ScanFacts {
  const text = lines.map(l => l.text).join('\n'), sorted = classify({ path: '', name: 'scan.pdf', text }), f = sorted.facts, out: ScanFacts = {};
  const kind = sorted.cat === 'other' ? (/(?:^|\n)\s*(?:dear|bonjour|chère?|estimad[oa]|sehr geehrte)\b/i.test(text) ? 'letter' : undefined) : sorted.cat as Cat;
  if (kind) out.kind = kind;
  const money = kind === 'invoice' || kind === 'receipt' || kind === 'statement';
  const from = senderOf(lines) ?? (kind === 'receipt' || kind === 'invoice' ? f.party : undefined); if (from) out.from = calm(from);
  const due = dueOf(text, today); if (due) out.due = due;
  /* (its own date: not one still to come, nor one of the last century) */
  if (f.date && f.date !== due && f.date <= today && f.date > `${Number(today.slice(0, 4)) - 25}`) out.date = f.date;
  /* (on any other paper the largest amount is an example or a limit, not its total) */
  if (money && f.amount !== undefined && f.currency) { out.amount = f.amount; out.currency = f.currency; }
  const title = titleOf(lines); if (title) out.title = title;
  return out;
}

/** A name a person would give it: "Northwind letter 2026-12-25"; null when nothing is known. */
export function scanName(f: ScanFacts, today: string, kindName: (k: Cat) => string): string | null {
  const kind = f.kind ? kindName(f.kind) : '', base = f.from ? `${f.from.replace(LEGAL, '').replace(/[ ,]+$/, '')} ${kind ? kind.toLowerCase() : ''}`.trim() : f.title ?? kind;
  return base ? `${base} ${f.date ?? today}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim() : null;
}
