// Readers for files from other kinds of work, each turned into something PDFBrick edits: a sheet (rows), a document
// (HTML) or a drawing. Plain text formats only here (EPUB and photos have their own files); every reader takes what the
// format defines and leaves the rest out, and never reaches the network.
import { parseSafeXml } from './zip';
import { binaryOf } from '../rebuild/ooxml';
import { t } from '../i18n/i18n';

export type Rows = string[][];

// a vCard 2.1 quoted-printable value ends a line with = when it goes on (a soft break), whether or not the next line
// starts with a space; that is joined first, then the folding of RFC 5545 and 6350
const unfold = (t: string) => t.replace(/\r\n?/g, '\n').replace(/(^[^:\n]*QUOTED-PRINTABLE[^:\n]*:(?:[^\n]*=\n[ \t]?)+[^\n]*)/gim, m => m.replace(/=\n[ \t]?/g, '')).replace(/\n[ \t]/g, '');
/** Folding done on the bytes, before they are decoded: a line may be folded between the bytes of one UTF-8
 *  character (RFC 5545 3.1), which decoding the halves separately would turn into two replacement marks. */
export function unfoldBytes(b: Uint8Array): Uint8Array {
  // UTF-16 text has a zero byte in every pair: it is unfolded as text
  if (b[0] === 0xff || b[0] === 0xfe || b.subarray(0, 1024).includes(0)) return b;
  // one character per byte, so the text unfolding (with its quoted-printable rule) works on the bytes themselves
  const t = unfold(binaryOf(b)), out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
}
/** \n is a line break, \\ a backslash, \, and \; the marks themselves: read in one pass, so \\n is a backslash and n. */
const unesc = (v: string) => v.replace(/\\([nN,;\\:])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
/** Quoted-printable (vCard 2.1, as phones export): =C3=BC is the bytes of ü in the property's CHARSET (UTF-8 if none). */
function unQp(v: string, charset: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const h = v[i] === '=' ? /^[0-9A-Fa-f]{2}/.exec(v.slice(i + 1, i + 3)) : null;
    if (h) { bytes.push(parseInt(h[0], 16)); i += 2; continue; }
    const c = v.codePointAt(i)!; if (c > 0xffff) i++;
    bytes.push(...new TextEncoder().encode(String.fromCodePoint(c)));
  }
  let dec: TextDecoder;
  try { dec = new TextDecoder(charset || 'utf-8'); } catch { dec = new TextDecoder('utf-8'); }
  return dec.decode(Uint8Array.from(bytes)).replace(/\r\n?/g, '\n');
}
/** Splits on separators that are not escaped with a backslash (ADR:;;Suite A\; west;Ottawa keeps "Suite A; west"). */
const splitEsc = (v: string, sep: string) => { const out: string[] = []; let cur = ''; for (let i = 0; i < v.length; i++) { if (v[i] === '\\' && i + 1 < v.length) { cur += v[i] + v[i + 1]; i++; } else if (v[i] === sep) { out.push(cur); cur = ''; } else cur += v[i]; } out.push(cur); return out; };
/** XML and HTML character references: &amp; &lt; &#38; &#x26; … */
export const decodeEntities = (v: string) => v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, e: string) => {
  const l = e.toLowerCase();
  if (l[0] === '#') { const n = l[1] === 'x' ? parseInt(l.slice(2), 16) : Number(l.slice(1)); return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : all; }
  return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' } as Record<string, string>)[l] ?? all;
});

// ---------------------------------------------------------------- calendars (.ics) and contacts (.vcf), RFC 5545 / 6350
interface Prop { name: string; params: Record<string, string>; value: string }
function props(block: string): Prop[] {
  const out: Prop[] = [];
  for (const l of block.split('\n')) {
    // the name and parameters end at the first colon outside quotes; quotes in the value mean nothing
    // (SUMMARY:Bob said "hello) and a quoted parameter may hold ; and : (CN="Smith; Jane")
    let q = false, i = 0;
    const parts: string[] = []; let cur = '';
    for (; i < l.length; i++) { const c = l[i]; if (c === '"') q = !q; if (!q && c === ':') break; if (!q && c === ';') { parts.push(cur); cur = ''; } else cur += c; }
    if (i >= l.length) continue;
    parts.push(cur);
    const [name, ...ps] = parts, params: Record<string, string> = {};
    for (const p of ps) {
      const e = p.indexOf('=');
      let k = (e < 0 ? p : p.slice(0, e)).toUpperCase();
      const v = e < 0 ? '' : p.slice(e + 1).replace(/^"|"$/g, '');
      // vCard 2.1 names a type or an encoding bare (TEL;WORK;VOICE, NOTE;QUOTED-PRINTABLE)
      if (e < 0) { if (/^(QUOTED-PRINTABLE|BASE64|B|8BIT|7BIT)$/.test(k)) params.ENCODING = k; else if (k) params.TYPE = params.TYPE ? `${params.TYPE},${k}` : k; continue; }
      if (k === 'TYPE' && params.TYPE) { params.TYPE += `,${v}`; continue; }
      k = k.trim(); params[k] = v;
    }
    const raw = l.slice(i + 1), value = /^(QUOTED-PRINTABLE|QP)$/i.test(params.ENCODING ?? '') ? unQp(raw, params.CHARSET ?? '') : raw;
    // vCard groups (item1.TEL, work.FN) only say which properties belong together
    out.push({ name: name.toUpperCase().replace(/^[\w-]+\./, ''), params, value });
  }
  return out;
}
/** Set by icsRows and vcfRows: what is missing when the file is cut short (it ends inside an entry, or before the
 *  calendar's END line), or ''. The entries before the cut are still read. */
export let cutShort = '';
function blocks(text: string, kind: string, what: string, wrapper?: string): string[] {
  const out: string[] = [], re = new RegExp(`BEGIN:${kind}\\n([\\s\\S]*?)\\nEND:${kind}`, 'gi'), t = unfold(text);
  // components inside (an event's VALARM) are left out: their DESCRIPTION is the reminder's, not the event's
  for (const m of t.matchAll(re)) out.push(m[1].replace(/^BEGIN:(\w[\w-]*)\n[\s\S]*?\nEND:\1$/gim, ''));
  const begun = (t.match(new RegExp(`^BEGIN:${kind}\\s*$`, 'gim')) ?? []).length;
  cutShort = begun > out.length ? `the file is cut short: it ends part-way through ${what} ${out.length + 1}, which was left out`
    : wrapper && new RegExp(`^BEGIN:${wrapper}`, 'im').test(t) && !new RegExp(`^END:${wrapper}`, 'im').test(t) ? `the file is cut short: it has no END:${wrapper} line, so ${what}s after the last one read may be missing` : '';
  return out;
}
/** 20261128T190000Z → 2026-11-28 19:00 UTC; 20261128 → 2026-11-28 (all day). The zone is said, never converted. */
export function icsDate(p: Prop | undefined): string {
  if (!p) return '';
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return p.value;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return day;
  return `${day} ${m[4]}:${m[5]}${m[6] && m[6] !== '00' ? `:${m[6]}` : ''}${m[7] ? ' UTC' : p.params.TZID ? ` ${p.params.TZID}` : ''}`;
}
/** How far a named zone's clock is from UTC at a moment, in ms; null for a zone this computer does not know. */
function zoneOff(zone: string): ((t: number) => number) | null {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: zone.replace(/^\//, ''), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return t => { const x = Object.fromEntries(f.formatToParts(new Date(t)).map(q => [q.type, q.value])); return Date.UTC(+x.year, +x.month - 1, +x.day, +x.hour, +x.minute, +x.second) - t; };
  } catch { return null; }
}
/** The moment a zone's clock shows a wall time: the offset at a UTC guess is taken off (twice, for a change of offset). */
const inZone = (wall: number, off: (t: number) => number) => wall - off(wall - off(wall));
/** DTSTART plus DURATION (P1D, PT1H30M, P1W): the end an event without DTEND has. */
function icsEnd(start: Prop | undefined, dur: Prop | undefined): string {
  const m = start && /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(start.value.trim());
  const d = dur && /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(dur.value.trim());
  if (!m || !d) return '';
  const ms = ((Number(d[2] ?? 0) * 7 + Number(d[3] ?? 0)) * 86400 + Number(d[4] ?? 0) * 3600 + Number(d[5] ?? 0) * 60 + Number(d[6] ?? 0)) * 1000 * (d[1] === '-' ? -1 : 1);
  const p2 = (n: number) => String(n).padStart(2, '0');
  // a floating time (no Z, no time zone) is this computer's clock time: days are added on the calendar and hours as
  // real time, so an event across a daylight-saving change ends at the right clock time
  if (m[4] && !m[7] && !start!.params.TZID) {
    const sign = d[1] === '-' ? -1 : 1, days = (Number(d[2] ?? 0) * 7 + Number(d[3] ?? 0)) * sign, exact = (Number(d[4] ?? 0) * 3600 + Number(d[5] ?? 0) * 60 + Number(d[6] ?? 0)) * 1000 * sign;
    const l = new Date(+m[1], +m[2] - 1, +m[3] + days, +m[4], +(m[5] ?? 0), +(m[6] ?? 0)), e = new Date(l.getTime() + exact);
    return icsDate({ ...start!, value: `${e.getFullYear()}${p2(e.getMonth() + 1)}${p2(e.getDate())}T${p2(e.getHours())}${p2(e.getMinutes())}${p2(e.getSeconds())}` });
  }
  let end = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) + ms;
  // the same in a named zone, by that zone's clock (one this computer does not know has no changes)
  const off = m[4] && !m[7] ? zoneOff(start!.params.TZID) : null;
  if (off) {
    const exact = (Number(d[4] ?? 0) * 3600 + Number(d[5] ?? 0) * 60 + Number(d[6] ?? 0)) * 1000 * (d[1] === '-' ? -1 : 1), wall = end - exact;
    /* (a date past what a calendar has stays as counted) */
    if (exact) try { const at = inZone(wall, off) + exact; end = at + off(at); } catch { /* as counted */ }
  }
  const t = new Date(end);
  const v = `${t.getUTCFullYear()}${p2(t.getUTCMonth() + 1)}${p2(t.getUTCDate())}${m[4] ? `T${p2(t.getUTCHours())}${p2(t.getUTCMinutes())}${p2(t.getUTCSeconds())}${m[7] ?? ''}` : ''}`;
  return icsDate({ ...start!, value: v });
}

/** The moment a DTSTART names, in ms, for putting events in order: a UTC time as it is, a time in a named zone
 *  turned to UTC (a zone this computer does not know counts as UTC), and a date or a floating time as if UTC. */
export function icsMoment(p: Prop | undefined): number {
  const m = p && /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return Number.POSITIVE_INFINITY;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const zone = m[4] && !m[7] ? p!.params.TZID : undefined;
  if (!zone) return wall;
  const off = zoneOff(zone); if (!off) return wall;
  try { return inZone(wall, off); } catch { return wall; }
}
/** An all-day event's DTEND (a date) is the day after it ends (RFC 5545 3.6.1): the last day is shown. */
function lastDay(end: string, start: string): string {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(end) || !day.test(start)) return end;
  const d = new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  if (Number.isNaN(d.getTime())) return end;
  const v = d.toISOString().slice(0, 10);
  return v < start ? start : v;
}
export function icsRows(text: string): Rows {
  const rows = blocks(text, 'VEVENT', 'event', 'VCALENDAR').map(b => {
    const ps = props(b), get = (n: string) => ps.find(p => p.name === n);
    const org = get('ORGANIZER'), start = icsDate(get('DTSTART'));
    const end = get('DTEND') ? icsDate(get('DTEND')) : icsEnd(get('DTSTART'), get('DURATION'));
    return { at: icsMoment(get('DTSTART')), row: [start, lastDay(end, start), unesc(get('SUMMARY')?.value ?? ''), unesc(get('LOCATION')?.value ?? ''),
      org ? org.params.CN || org.value.replace(/^mailto:/i, '') : '', get('RRULE') ? 'repeats' : '', unesc(get('DESCRIPTION')?.value ?? '').slice(0, 300)] };
  }).sort((a, b) => a.at - b.at || a.row[0].localeCompare(b.row[0])).map(x => x.row);
  return [['Start', 'End', 'Title', 'Location', 'Organizer', 'Repeats', 'Notes'], ...rows];
}

export function vcfRows(text: string): Rows {
  const rows = blocks(text, 'VCARD', 'contact').map(b => {
    const ps = props(b), all = (n: string) => ps.filter(p => p.name === n), one = (n: string) => unesc(all(n)[0]?.value ?? '');
    // N is family;given;additional;prefix;suffix → "Dr. Jane Alice Doe Jr."
    const n = splitEsc(all('N')[0]?.value ?? '', ';').map(unesc);
    const name = one('FN') || [n[3], n[1], n[2], n[0], n[4]].map(x => x?.trim()).filter(Boolean).join(' ');
    const tel = all('TEL').map(p => `${p.value.replace(/^tel:/i, '')}${p.params.TYPE ? ` (${[...new Set(p.params.TYPE.toLowerCase().split(',').map(x => x.trim()).filter(Boolean))].join(', ')})` : ''}`).join(', ');
    const adr = all('ADR').map(p => splitEsc(p.value, ';').map(x => unesc(x).trim()).filter(Boolean).join(', ')).join(' | ');
    const org = splitEsc(all('ORG')[0]?.value ?? '', ';').map(x => unesc(x).trim()).filter(Boolean).join(', ');
    return [name, org, one('TITLE'), tel, all('EMAIL').map(p => p.value).join(', '), adr, one('BDAY'), one('NOTE').slice(0, 300)];
  }).sort((a, b) => a[0].localeCompare(b[0]));
  return [['Name', 'Organization', 'Title', 'Phone', 'Email', 'Address', 'Birthday', 'Note'], ...rows];
}

// ---------------------------------------------------------------- bank exports: OFX / QFX (SGML or XML) and QIF
const ofxDate = (v: string) => { const m = /^(\d{4})(\d{2})(\d{2})/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : v; };
const tag = (b: string, t: string) => { const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b); return m ? decodeEntities(m[1].trim()) : ''; };

export function ofxRows(text: string): { rows: Rows; currency: string } {
  const out: { row: string[]; acct: string; ccy: string }[] = [];
  // each statement (a bank account's STMTRS, a card's CCSTMTRS) has its own account and currency
  const stmts = [...text.matchAll(/<(STMTRS|CCSTMTRS)>([\s\S]*?)(?=<\/\1>|<STMTRS>|<CCSTMTRS>|$)/gi)].map(m => m[2]);
  for (const s of stmts.length ? stmts : [text]) {
    const id = tag(s, 'ACCTID'), acct = id ? `…${id.replace(/\s/g, '').slice(-4)}` : '', ccy = tag(s, 'CURDEF').toUpperCase();
    for (const m of s.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
      const b = m[1];
      // an amount is read as QIF amounts are: 12,50 (a comma decimal, which OFX allows) and +250.00 are numbers
      out.push({ row: [ofxDate(tag(b, 'DTPOSTED')), tag(b, 'NAME') || tag(b, 'PAYEE'), qifAmount(tag(b, 'TRNAMT')), tag(b, 'TRNTYPE').toLowerCase(), tag(b, 'MEMO'), tag(b, 'CHECKNUM')], acct, ccy });
    }
  }
  out.sort((a, b) => a.row[0].localeCompare(b.row[0]));
  // a file cut short inside its last transaction: that one is not in the list, and the file must say so
  const opened = (text.match(/<STMTTRN>/gi) ?? []).length;
  if (opened > out.length || (opened && !/<\/BANKTRANLIST>/i.test(text))) throw new Error(t('the file is cut short: it ends part-way through its transactions ({n} of them could be read). Download the statement again', { n: out.length }));
  // several accounts or currencies: each row says its own, as for CAMT, and nothing is labelled with the first one's
  const accounts = new Set(out.map(x => x.acct)), currencies = [...new Set(out.map(x => x.ccy).filter(Boolean))];
  const split = accounts.size > 1 || currencies.length > 1;
  return { rows: [['Date', 'Payee', 'Amount', 'Type', 'Memo', 'Cheque', ...(split ? ['Account', 'Currency'] : [])], ...out.map(x => (split ? [...x.row, x.acct, x.ccy] : x.row))], currency: currencies.length === 1 ? currencies[0] : '' };
}

/** QIF dates are written many ways (12/31'26, 31/12/2026, 2026-12-31); kept as written, with '/' and ' for the year shown plainly. */
/** 12,50 is twelve and a half (a comma before exactly two digits); 1.234,50 and 1,234.50 are grouped thousands. */
export function qifAmount(v: string): string {
  // a leading + only says money in: +250.00 is 250.00
  const t = v.trim().replace(/\s/g, '').replace(/^\+/, '').replace(/^(\d[\d.,]*)-$/, '-$1');
  if (/^[-+]?\d+,\d{1,2}$/.test(t)) return t.replace(',', '.');
  if (/^[-+]?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) return t.replace(/\./g, '').replace(',', '.');
  return t.replace(/,/g, '');
}
export function qifRows(text: string): Rows {
  const out: Rows = [];
  let cur: Record<string, string> = {}, header = '', splits: { cat: string; amt: string; memo: string }[] = [];
  const keep = () => { out.push([(cur.D ?? '').replace("'", '/'), cur.P ?? '', qifAmount(cur.T ?? cur.U ?? ''), cur.L ?? '', cur.M ?? '', cur.N ?? '', splits.map(x => `${x.cat || '(no category)'} ${qifAmount(x.amt)}${x.memo ? ` (${x.memo})` : ''}`).join('; ')]); };
  let meta = false;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trimEnd();
    if (!l) continue;
    // !Account (and !Option, !Clear) blocks describe the account, not a transaction; !Type: starts the transactions
    if (l.startsWith('!')) { header = l.toLowerCase(); cur = {}; continue; }
    meta = header.startsWith('!account') || header.startsWith('!option') || header.startsWith('!clear') || /^!type:(cat|class|memorized|security|prices)/.test(header);
    if (l === '^') { if (!meta && Object.keys(cur).length) keep(); cur = {}; splits = []; continue; }
    const k = l[0], v = l.slice(1).trim();
    // a split transaction repeats S (category), $ (amount) and E (memo) once per part: every part is kept
    if (k === 'S') { splits.push({ cat: v, amt: '', memo: '' }); continue; }
    if (k === '$' && splits.length) { splits[splits.length - 1].amt = v; continue; }
    if (k === 'E' && splits.length) { splits[splits.length - 1].memo = v; continue; }
    if (!(k in cur)) cur[k] = v;
  }
  /* a file whose last transaction has no closing ^ still keeps it */
  if (!meta && Object.keys(cur).length) keep();
  return [['Date', 'Payee', 'Amount', 'Category', 'Memo', 'Number', 'Split into'], ...out];
}

// ---------------------------------------------------------------- references: BibTeX and RIS
export interface Ref { type: string; key: string; authors: string[]; year: string; title: string; venue: string; volume: string; pages: string; doi: string; url: string; /** authors that are organisations (a name wholly in braces): never split into surname and initials */ corporate?: string[] }

const MONTHS: Record<string, string> = { jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June', jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December' };
const ACCENTS: Record<string, string> = Object.fromEntries(Object.entries({ '"': 0x308, "'": 0x301, '`': 0x300, '^': 0x302, '~': 0x303, '=': 0x304, '.': 0x307, u: 0x306, v: 0x30c, H: 0x30b, c: 0x327, k: 0x328, r: 0x30a, d: 0x323, b: 0x331 }).map(([k, c]) => [k, String.fromCharCode(c)]));
const LETTERS: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', aa: 'å', AA: 'Å', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ' };
/** LaTeX accents and letters as BibTeX files write them ({\"u}, \'{e}, {\'\i}, \c{c}, \ss) turned into the letters. */
export function latexText(v: string): string {
  const base = (x: string) => (x === '\\i' ? 'i' : x === '\\j' ? 'j' : x);
  return v
    .replace(/\\([cuvHkrdb])(?:\s*\{\s*(\\[ij]|[A-Za-z])\s*\}|\s+(\\[ij]|[A-Za-z])(?![A-Za-z]))/g, (_, a: string, x?: string, y?: string) => base((x ?? y)!) + ACCENTS[a])
    .replace(/\\(["'`^~=.])\s*(?:\{\s*(\\[ij](?![A-Za-z])|[A-Za-z])\s*\}|(\\[ij](?![A-Za-z])|[A-Za-z]))/g, (_, a: string, x?: string, y?: string) => base((x ?? y)!) + ACCENTS[a])
    .replace(/\\(ss|aa|AA|ae|AE|oe|OE|o|O|l|L|i|j)(?![A-Za-z])(?:\{\}|\s)?/g, (_, l: string) => LETTERS[l])
    .replace(/\\([&%$#_])/g, '$1')
    .normalize('NFC');
}
/** In a "quoted" value an accent is written in braces ({\"u}); \" outside them is a quote mark, so only the braced
 *  parts are turned into letters. */
function inBraces(v: string): string {
  let out = '', d = 0, s = 0;
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\') { i++; continue; }
    if (v[i] === '{' && d++ === 0) { out += v.slice(s, i); s = i; }
    else if (v[i] === '}' && d > 0 && --d === 0) { out += latexText(v.slice(s, i + 1)); s = i + 1; }
  }
  return out + v.slice(s);
}
/** Splits a BibTeX name list on "and" outside braces: {Research and Development} is one corporate author. */
function bibNames(v: string): string[] {
  const out: string[] = []; let d = 0, cur = '';
  for (let i = 0; i < v.length; i++) {
    const c = v[i]; if (c === '{') d++; else if (c === '}') d--;
    if (d === 0 && /^\s+and\s+/i.test(v.slice(i)) && /\s/.test(c)) { const m = /^\s+and\s+/i.exec(v.slice(i))!; out.push(cur); cur = ''; i += m[0].length - 1; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map(a => a.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}
/** The names in a BibTeX list written wholly in braces ({World Health Organization}): organisations. */
function bibCorporate(v: string): string[] {
  const wholly = (n: string) => { if (n[0] !== '{') return false; let d = 0; for (let i = 0; i < n.length; i++) { if (n[i] === '{') d++; else if (n[i] === '}' && --d === 0) return i === n.length - 1; } return false; };
  const out: string[] = []; let d = 0, cur = '';
  for (const c of `${v} and `) { if (c === '{') d++; else if (c === '}') d--; cur += c; if (d === 0 && /\s+and\s+$/i.test(cur)) { const n = cur.replace(/\s+and\s+$/i, '').trim(); if (wholly(n)) out.push(n.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()); cur = ''; } }
  return out;
}
/** Entries the last bibtex or ris left out because the file ends inside them. */
export let cutRefs = 0;
export function bibtex(text: string): Ref[] {
  const out: Ref[] = [], strings: Record<string, string> = {};
  cutRefs = 0;
  // entries open with { or ( and run to the matching close
  const re = /@(\w+)\s*([{(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const open = m[2];
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth; i++) { const c = text[i]; if (c === '{' || (open === '(' && c === '(')) depth++; else if (c === '}' || (open === '(' && c === ')')) depth--; }
    // the file ends before the entry closes: it is cut short, and a half entry is not listed as a reference
    if (depth) { cutRefs++; break; }
    const kind = m[1].toLowerCase(), whole = text.slice(re.lastIndex, i - 1);
    re.lastIndex = i;
    if (kind === 'comment' || kind === 'preamble') continue;
    /* an entry may be its key alone (@misc{onlykey}) */
    const head = kind === 'string' ? null : /^\s*([^,\s]*)\s*,/.exec(whole) ?? /^\s*([^,\s]+)\s*$/.exec(whole);
    if (kind !== 'string' && !head) continue;
    const body = head ? whole.slice(head[0].length) : whole, f: Record<string, string> = {};
    // a value is pieces joined with #: {braced}, "quoted", a number or a @string name
    const value = (j: number): [string, string, number] => {
      let raw = '', plain = '';
      for (;;) {
        while (/\s/.test(body[j] ?? '')) j++;
        if (body[j] === '{') { let d = 0; const s = j; for (; j < body.length; j++) { if (body[j] === '{') d++; else if (body[j] === '}' && --d === 0) break; } raw += latexText(body.slice(s + 1, j)); j++; }
        // (an escaped quote, \", is part of the text, not its end)
        else if (body[j] === '"') { let d = 0, e = j + 1; for (; e < body.length; e++) { if (body[e] === '\\') { e++; continue; } if (body[e] === '{') d++; else if (body[e] === '}') d--; else if (body[e] === '"' && d === 0) break; } raw += inBraces(body.slice(j + 1, e)).replace(/\\"/g, '"'); j = e + 1; }
        else { const w = /^[^\s,#}]+/.exec(body.slice(j))?.[0] ?? ''; j += w.length; const k = w.toLowerCase(); raw += strings[k] ?? MONTHS[k] ?? w; }
        while (/\s/.test(body[j] ?? '')) j++;
        if (body[j] === '#') { j++; continue; }
        break;
      }
      plain = raw.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
      return [raw, plain, j];
    };
    const fr = /([\w-]+)\s*=\s*/g;
    let g: RegExpExecArray | null;
    const rawF: Record<string, string> = {};
    while ((g = fr.exec(body))) { const [raw, plain, j] = value(fr.lastIndex); rawF[g[1].toLowerCase()] = raw; f[g[1].toLowerCase()] = plain; fr.lastIndex = Math.max(j, fr.lastIndex); }
    if (kind === 'string') { for (const [k, v] of Object.entries(rawF)) strings[k] = v; continue; }
    out.push({ type: kind, key: head![1], authors: bibNames(rawF.author ?? rawF.editor ?? ''), corporate: bibCorporate(rawF.author ?? rawF.editor ?? ''), year: f.year ?? '', title: f.title ?? '',
      venue: f.journal ?? f.booktitle ?? f.publisher ?? f.school ?? f.institution ?? '', volume: f.volume ?? '', pages: (f.pages ?? '').replace(/--/g, '–'), doi: f.doi ?? '', url: f.url ?? '' });
  }
  return out;
}

export function ris(text: string): Ref[] {
  const out: Ref[] = [];
  let r: Ref | null = null, last = '';
  // a line with no tag carries on the line before it (a long title wrapped by the program that wrote the file)
  const lines: [string, string][] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^([A-Z][A-Z0-9])  - ?(.*)$/.exec(line);
    if (m) { lines.push([m[1], m[2]]); last = m[1]; }
    else if (line.trim() && lines.length && last !== 'ER') lines[lines.length - 1][1] += ` ${line.trim()}`;
  }
  for (const [k, v] of lines) {
    /* a new TY before the open entry's ER: that entry ends here, it is not thrown away */
    if (k === 'TY' && r) out.push({ ...r, pages: r.pages.replace(/^–/, '') });
    if (k === 'TY') { r = { type: v.trim().toLowerCase(), key: '', authors: [], year: '', title: '', venue: '', volume: '', pages: '', doi: '', url: '' }; continue; }
    if (!r) continue;
    if (k === 'ER') { out.push({ ...r, pages: r.pages.replace(/^–/, '') }); r = null; continue; }
    if (k === 'AU' || k === 'A1') r.authors.push(v.trim());
    else if ((k === 'PY' || k === 'Y1' || k === 'DA') && !r.year) r.year = v.trim().slice(0, 4);
    else if ((k === 'TI' || k === 'T1') && !r.title) r.title = v.trim();
    else if ((k === 'JO' || k === 'T2' || k === 'JF' || k === 'PB') && !r.venue) r.venue = v.trim();
    else if (k === 'VL') r.volume = v.trim();
    else if (k === 'SP') r.pages = v.trim() + r.pages;
    else if (k === 'EP') r.pages = `${r.pages}–${v.trim()}`;
    else if (k === 'DO') r.doi = v.trim();
    else if (k === 'UR' && !r.url) r.url = v.trim();
  }
  // a reference with no ER line at the end of the file: the file is cut short inside it
  cutRefs = r ? 1 : 0;
  return out;
}

// ---------------------------------------------------------------- sequences: FASTA
export function fastaRows(text: string): Rows {
  const out: Rows = [];
  let head: string | null = null, seq = '';
  const flush = () => {
    if (head === null) return;
    // GC % of the bases that are known to be G/C or A/T/U (S is G or C, W is A or T); N and other ambiguity codes are
    // left out of the count, so they do not water it down
    const s = seq.toUpperCase(), len = s.length, nuc = len > 0 && /^[ACGTUNRYSWKMBDHV-]+$/.test(s);
    const known = s.match(/[ACGTUSW]/g)?.length ?? 0;
    const gc = nuc && known ? ((s.match(/[GCS]/g)?.length ?? 0) / known * 100).toFixed(1) : '';
    const [id, ...desc] = head.split(/\s+/);
    out.push([id, desc.join(' '), String(len), gc, s.slice(0, 30) + (len > 30 ? '…' : '')]);
  };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (line.startsWith('>')) { flush(); head = line.slice(1).trim(); seq = ''; }
    else if (line.startsWith(';')) continue;
    else seq += line.replace(/[\s\d]+/g, ''); /* position numbers some tools print are not sequence */
  }
  flush();
  return [['ID', 'Description', 'Length', 'GC %', 'Starts with'], ...out];
}

// ---------------------------------------------------------------- subtitles: SRT and WebVTT
export interface Cue { start: string; end: string; text: string }
/** The tags subtitles use (italic, bold, underline, font, WebVTT's class, voice, language and ruby, and its timestamps):
 *  only these are taken out, so "x < 5 and y > 3" in what is said stays. */
const SUB_TAGS = /<\/?(?:i|b|u|s|font|c|v|lang|ruby|rt)(?:[\s.][^<>]*)?>|<\d{1,2}(?::\d{2}){1,2}(?:[.,]\d+)?>/gi;
export function subtitles(text: string): Cue[] {
  const out: Cue[] = [];
  const t = text.replace(/^﻿/, '').replace(/\r/g, '');
  // a line of only spaces still separates cues
  for (const block of t.split(/\n(?:[ \t]*\n)+/)) {
    const lines = block.split('\n');
    // WebVTT comments and styling are not cues, whatever they contain
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(lines[0] ?? '')) continue;
    const i = lines.findIndex(l => /-->/.test(l));
    if (i < 0) continue;
    const m = /([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[i]);
    if (!m) continue;
    // 00:01.100 → 00:00:01.100; whole seconds stay short (00:00:01,000 → 00:00:01)
    const tidy = (s: string) => s.replace(',', '.').replace(/^(\d):(\d{2}(?:\.\d+)?)$/, '0$1:$2').replace(/^(\d{1,2}:\d{2}(?:\.\d+)?)$/, '00:$1').replace(/^(\d):/, '0$1:').replace(/\.0+$/, '');
    out.push({ start: tidy(m[1]), end: tidy(m[2]), text: decodeEntities(lines.slice(i + 1).join('\n').replace(SUB_TAGS, '')).trim() });
  }
  return out;
}

// ---------------------------------------------------------------- maps: GPX, KML and GeoJSON
export interface Shape { name: string; kind: 'point' | 'line' | 'area'; pts: [number, number, number?][]; /** an area's holes (a lake in a park) */ holes?: [number, number, number?][][] }  /* lon, lat, elevation */
/** A real position: two numbers, and a latitude on the globe. null, text and 95° north are not places. */
const placeOk = (x: [unknown, unknown, unknown?]) => typeof x[0] === 'number' && typeof x[1] === 'number' && Number.isFinite(x[0]) && Number.isFinite(x[1]) && Math.abs(x[1]) <= 90 && Math.abs(x[0]) <= 180;
/** Points left out of the last map read because they were not real places; the shapes keep their other points. */
export let badPoints = 0;
/** Shapes left out of the last map read because they could not be read at all (a GeoJSON feature with no
 *  coordinates); the rest of the file is drawn. */
export let badShapes = 0;
const keepGood = <T extends [unknown, unknown, unknown?]>(pts: T[]) => { const ok = pts.filter(placeOk); badPoints += pts.length - ok.length; return ok; };
/** A number written in a file; missing or empty text is no number (Number of null or '' is 0: the equator). */
const num = (s: string | null | undefined) => (s == null || s.trim() === '' ? NaN : Number(s));

export function gpx(text: string): Shape[] {
  const doc = parseSafeXml(text);
  const pt = (e: Element): [number, number, number?] => { const el = num(e.getElementsByTagName('ele')[0]?.textContent); return [num(e.getAttribute('lon')), num(e.getAttribute('lat')), Number.isFinite(el) ? el : undefined]; };
  const nm = (e: Element) => e.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
  const out: Shape[] = []; badPoints = 0; badShapes = 0;
  for (const t of Array.from(doc.getElementsByTagName('trk'))) for (const s of Array.from(t.getElementsByTagName('trkseg'))) out.push({ name: nm(t), kind: 'line', pts: Array.from(s.getElementsByTagName('trkpt')).map(pt) });
  for (const r of Array.from(doc.getElementsByTagName('rte'))) out.push({ name: nm(r), kind: 'line', pts: Array.from(r.getElementsByTagName('rtept')).map(pt) });
  for (const w of Array.from(doc.getElementsByTagName('wpt'))) out.push({ name: nm(w), kind: 'point', pts: [pt(w)] });
  // one bad point is left out, not the whole track
  return out.map(s => ({ ...s, pts: keepGood(s.pts) })).filter(s => s.pts.length);
}

export function kml(text: string): Shape[] {
  const doc = parseSafeXml(text); badPoints = 0; badShapes = 0;
  // a point that is not a real place is left out and counted, as for GPX and GeoJSON; "lon, lat" with a space after
  // the comma is one point, not two
  const coords = (s: string) => keepGood(s.trim().replace(/\s*,\s*/g, ',').split(/\s+/).filter(Boolean).map(c => { const [lo, la, el] = c.split(',').map(num); return [lo, la, Number.isFinite(el) ? el : undefined] as [number, number, number?]; }));
  const out: Shape[] = [];
  for (const pm of Array.from(doc.getElementsByTagName('Placemark'))) {
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
    for (const p of Array.from(pm.getElementsByTagName('Point'))) out.push({ name, kind: 'point', pts: coords(p.getElementsByTagName('coordinates')[0]?.textContent ?? '') });
    for (const l of Array.from(pm.getElementsByTagName('LineString'))) out.push({ name, kind: 'line', pts: coords(l.getElementsByTagName('coordinates')[0]?.textContent ?? '') });
    for (const g of Array.from(pm.getElementsByTagName('Polygon'))) {
      // the holes too (a lake in a park), as GeoJSON keeps them
      const holes = Array.from(g.getElementsByTagName('innerBoundaryIs')).map(h => coords(h.getElementsByTagName('coordinates')[0]?.textContent ?? '')).filter(h => h.length > 2);
      out.push({ name, kind: 'area', pts: coords(g.getElementsByTagName('outerBoundaryIs')[0]?.getElementsByTagName('coordinates')[0]?.textContent ?? ''), ...(holes.length ? { holes } : {}) });
    }
    // phones and GPS trackers write a track as gx:Track (in a gx:MultiTrack when it has breaks): its gx:coord points
    // are "lon lat alt", separated by spaces
    const named = (e: Element, local: string) => Array.from(e.getElementsByTagName('*')).filter(x => x.localName === local || x.tagName.endsWith(`:${local}`));
    for (const tr of named(pm, 'Track')) {
      const pts = named(tr, 'coord').map(c => { const [lo, la, el] = (c.textContent ?? '').trim().split(/\s+/).map(num); return [lo, la, Number.isFinite(el) ? el : undefined] as [number, number, number?]; });
      out.push({ name, kind: 'line', pts: keepGood(pts) });
    }
  }
  /* a placemark with no usable coordinates is counted, as GeoJSON counts a shape it leaves out */
  const kept = out.filter(s => s.pts.length);
  badShapes += out.length - kept.length;
  return kept;
}

export function geojson(text: string): Shape[] {
  const out: Shape[] = [];
  // any part that is not the list it should be (null coordinates, no geometries, no features) is treated as empty:
  // that shape is left out and counted, never the end of the whole file
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const p = (x: unknown): [number, number, number?] => (Array.isArray(x) ? [x[0], x[1], x[2]] : [NaN, NaN]);
  const ring = (r: unknown) => list(r).map(p);
  const add = (g: { type?: string; coordinates?: unknown; geometries?: unknown } | null | undefined, name: string, depth = 0) => {
    if (!g || typeof g !== 'object' || depth > 8) { badShapes++; return; }
    const c = g.coordinates, before = out.length;
    if (g.type === 'Point') { if (Array.isArray(c)) out.push({ name, kind: 'point', pts: [p(c)] }); }
    else if (g.type === 'MultiPoint') list(c).forEach(x => out.push({ name, kind: 'point', pts: [p(x)] }));
    else if (g.type === 'LineString') out.push({ name, kind: 'line', pts: ring(c) });
    else if (g.type === 'MultiLineString') list(c).forEach(l => out.push({ name, kind: 'line', pts: ring(l) }));
    else if (g.type === 'Polygon') { const rs = list(c); if (rs.length) out.push({ name, kind: 'area', pts: ring(rs[0]), holes: rs.slice(1).map(ring) }); }
    else if (g.type === 'MultiPolygon') list(c).forEach(pg => { const rs = list(pg); if (rs.length) out.push({ name, kind: 'area', pts: ring(rs[0]), holes: rs.slice(1).map(ring) }); });
    else if (g.type === 'GeometryCollection') { const bad = badShapes; list(g.geometries).forEach(x => add(x as typeof g, name, depth + 1)); if (out.length === before && badShapes === bad) badShapes++; return; }
    if (out.length === before || out.slice(before).every(s => !s.pts.length)) badShapes++;
  };
  // the JSON parser's own words name positions and quote damaged bytes; the person is told what it means
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(t('it is not valid GeoJSON (the file may be damaged or cut short)')); }
  if (!j || typeof j !== 'object') throw new Error(t('it is not valid GeoJSON (the file may be damaged or cut short)'));
  badPoints = 0; badShapes = 0;
  const feats: unknown[] = j.type === 'FeatureCollection' ? list(j.features) : j.type === 'Feature' ? [j] : [{ geometry: j, properties: {} }];
  for (const f of feats) {
    const ft = f as { geometry?: Parameters<typeof add>[0]; properties?: { name?: unknown; title?: unknown } } | null;
    add(ft?.geometry, String(ft?.properties?.name ?? ft?.properties?.title ?? ''));
  }
  return out.map(s => ({ ...s, pts: keepGood(s.pts), ...(s.holes ? { holes: s.holes.map(h => keepGood(h)).filter(h => h.length > 2) } : {}) })).filter(s => s.pts.length).map(s => (s.holes && !s.holes.length ? { name: s.name, kind: s.kind, pts: s.pts } : s));
}

/** The size of a drawn map, said for its longer side ("about 13 km across", "about 50 km tall"), or '' under 0.05 km.
 *  lo1 to lo2 is the span of longitudes as drawn (it may pass 180 degrees): measured along it, not the short way
 *  round between its two edges. */
export function extentNote(lo1: number, lo2: number, la1: number, la2: number): string {
  const across = (lo2 - lo1) * 111.32 * Math.cos((((la1 + la2) / 2) * Math.PI) / 180), tall = (la2 - la1) * 111.2;
  const [v, word] = across >= tall ? [across, 'across'] : [tall, 'tall'];
  return v > 0.05 ? `about ${v < 10 ? v.toFixed(1) : Math.round(v)} km ${word}` : '';
}

/** Great-circle length of a line in km (haversine), and the climb and descent when heights are given. */
export function measure(pts: [number, number, number?][]) {
  let km = 0, up = 0, down = 0;
  // heights from one known height to the next, over points that have none
  let last = pts[0]?.[2] !== undefined && isFinite(pts[0][2]!) ? pts[0][2]! : undefined;
  for (let i = 1; i < pts.length; i++) {
    const [lo1, la1] = pts[i - 1], [lo2, la2, e2] = pts[i], r = Math.PI / 180;
    const a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
    km += 6371.0088 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (e2 !== undefined && isFinite(e2)) { if (last !== undefined) { if (e2 > last) up += e2 - last; else down += last - e2; } last = e2; }
  }
  return { km, up, down };
}
