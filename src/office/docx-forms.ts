// The answers of a Word form. What a field shows and what the file holds under it are two things: a check box has its
// state, a date its day, a list the value behind the choice, and a field tied to the document's data shows that data
// again when Word opens it. An answer given in Write is put into all of them, in the field's own way of writing it.
import { strFromU8, strToU8 } from 'fflate';

const MONTHS = (lid: string, how: 'long' | 'short') => Array.from({ length: 12 }, (_, m) => part(new Date(Date.UTC(2024, m, 15)), lid, { month: how, day: 'numeric' }, 'month'));
function part(d: Date, lid: string, o: Intl.DateTimeFormatOptions, k: string): string {
  const say = (l: string) => new Intl.DateTimeFormat(l, { ...o, timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(d).find(p => p.type === k)?.value ?? '';
  try { return say(lid || 'en'); } catch { return say('en'); }
}
const TOKEN = /'([^']*)'|yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d/g;
/** The format a field was read with: Word's, and the language of its month and day names when not English. */
export const formatOf = (cc: string) => { const [f, lid = 'en-US'] = cc.split('@@'); return { fmt: f || 'yyyy-MM-dd', lid }; };
/** A day (2026-08-15) as a date field writes it (d MMMM yyyy: 15 August 2026). */
export function dateAs(day: string, cc: string): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(day); if (!m) return day;
  const { fmt, lid } = formatOf(cc), d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return fmt.replace(TOKEN, (t: string, own?: string) => own !== undefined ? own : t === 'yyyy' ? m[1] : t === 'yy' ? m[1].slice(2) : t === 'MMMM' ? part(d, lid, { month: 'long', day: 'numeric' }, 'month') : t === 'MMM' ? part(d, lid, { month: 'short', day: 'numeric' }, 'month') : t === 'MM' ? m[2] : t === 'M' ? String(+m[2]) : t === 'dddd' ? part(d, lid, { weekday: 'long' }, 'weekday') : t === 'ddd' ? part(d, lid, { weekday: 'short' }, 'weekday') : t === 'dd' ? m[3] : String(+m[3]));
}
/** The day some words are, written as the field writes dates or as 2026-08-15; nothing for other words. */
export function dayOf(words: string, cc: string): string | undefined {
  const s = words.replace(/\s+/g, ' ').trim(), { fmt, lid } = formatOf(cc), quote = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const real = (y: number, mo: number, d: number) => { const r = new Date(Date.UTC(y, mo - 1, d)); return r.getUTCFullYear() === y && r.getUTCMonth() === mo - 1 && r.getUTCDate() === d ? r.toISOString().slice(0, 10) : undefined; };
  const iso = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (iso) return real(+iso[1], +iso[2], +iso[3]);
  let re = '', at = 0; const names: string[] = [];
  for (const m of fmt.matchAll(TOKEN)) {
    re += quote(fmt.slice(at, m.index)); at = m.index + m[0].length;
    if (m[1] !== undefined) re += quote(m[1]); else if (/^ddd/.test(m[0])) re += '\\p{L}+\\.?'; else { names.push(m[0]); re += m[0] === 'yyyy' ? '(\\d{4})' : m[0] === 'yy' || m[0] === 'MM' || m[0] === 'dd' ? '(\\d\\d)' : /^MMM/.test(m[0]) ? '([\\p{L}.]+)' : '(\\d{1,2})'; }
  }
  const got = new RegExp(`^${(re + quote(fmt.slice(at))).replace(/\s+/g, ' ')}$`, 'iu').exec(s); if (!got) return undefined;
  let y = 0, mo = 0, d = 0;
  names.forEach((n, i) => {
    const v = got[i + 1];
    if (n[0] === 'y') y = n === 'yy' ? 2000 + +v : +v; else if (n[0] === 'd') d = +v;
    else if (n.length < 3) mo = +v; else for (const l of [lid, 'en']) for (const how of ['long', 'short'] as const) if (!mo) mo = MONTHS(l, how).findIndex(x => x.toLowerCase().replace(/\.$/, '') === v.toLowerCase().replace(/\.$/, '')) + 1;
  });
  return y && mo && d ? real(y, mo, d) : undefined;
}

const text = (v: string) => v.replace(/&(lt|gt|amp|quot|apos);/g, (_m, n: string) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n]!));
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const get = (x: string, el: string) => new RegExp(`<${el}\\b[^>]*?\\s\\w+:val="([^"]*)"`).exec(x)?.[1];
/** A field's settings with the answer `now` in them. A tie to the document's data is marked (w:pbv, what the data is to say)
 *  for storeAnswers. The settings as they were when the field says what it said (`was`). */
export function answered(pr: string, now: string, was: string): string {
  const said = now.trim(); if (said === was.trim()) return pr;
  let x = pr.replace(/<w:showingPlcHdr\b[^>]*\/>/g, ''), value = said;
  if (/<w14:checkbox\b/.test(x)) {
    const code = parseInt(get(x, 'w14:checkedState') ?? '2612', 16), on = /[\u2611\u2612\u2713\u2714]/.test(said) || (code > 0 && code < 0x110000 && said.includes(String.fromCodePoint(code)));
    value = on ? 'true' : 'false';
    x = /<w14:checked\b/.test(x) ? x.replace(/<w14:checked\b[^>]*\/>/, () => `<w14:checked w14:val="${on ? 1 : 0}"/>`) : x.replace(/<w14:checkbox\b[^>]*?(\/?)>/, (_m, shut: string) => `<w14:checkbox><w14:checked w14:val="${on ? 1 : 0}"/>${shut ? '</w14:checkbox>' : ''}`);
  } else if (/<w:date\b/.test(x)) {
    const day = dayOf(said, `${text(get(x, 'w:dateFormat') ?? 'yyyy-MM-dd')}@@${get(x, 'w:lid') ?? 'en-US'}`), as = get(x, 'w:storeMappedDataAs') ?? 'dateTime';
    if (day) value = as === 'text' ? said : as === 'date' ? day : `${day}T00:00:00`;
    /* (words that are no day: the field holds none, rather than the day it had) */
    x = x.replace(/<w:date\b[^>]*?(\/?)>/, (_m, shut: string) => `<w:date${day ? ` w:fullDate="${day}T00:00:00Z"` : ''}${shut}>`);
  } else if (/<w:(?:dropDownList|comboBox)\b/.test(x)) {
    for (const m of x.matchAll(/<w:listItem\b[^>]*\/?>/g)) { const v = /\sw:value="([^"]*)"/.exec(m[0])?.[1], d = /\sw:displayText="([^"]*)"/.exec(m[0])?.[1] ?? v; if (d !== undefined && text(d).trim() === said) { value = text(v ?? d); break; } }
    x = x.replace(/<w:(dropDownList|comboBox)\b([^>]*?)\s*(\/?)>/, (_m, k: string, a: string, shut: string) => `<w:${k}${a.replace(/\sw:lastValue="[^"]*"/, '')} w:lastValue="${esc(value)}"${shut}>`);
  }
  return x.replace(/<(w|w15):dataBinding\b/g, m => `${m} w:pbv="${esc(value)}"`);
}
/** A check box's mark as the form draws it (its own character and its font), for one ticked or cleared here. */
export function boxMark(pr: string, now: string): { mark: string; font: string } | undefined {
  if (!/<w14:checkbox\b/.test(pr)) return undefined;
  const on = /[\u2611\u2612]/.test(now); if (!on && !/\u2610/.test(now)) return undefined;
  const el = new RegExp(`<w14:${on ? 'checkedState' : 'uncheckedState'}\\b[^>]*>`).exec(pr)?.[0], code = parseInt(/w14:val="([0-9A-Fa-f]+)"/.exec(el ?? '')?.[1] ?? '', 16);
  return el && code > 0 && code < 0x110000 ? { mark: String.fromCodePoint(code), font: /w14:font="([^"]*)"/.exec(el)?.[1] ?? '' } : undefined;
}

/** The answers put into the data their fields are tied to (customXml, or the document's properties), so Word shows them and
 *  not the old ones. Where that cannot be done the tie is taken off: the answer stays, and the loss is named (losses.ts). */
export function storeAnswers(body: string, parts: Record<string, Uint8Array>): string {
  return body.replace(/<(?:w|w15):dataBinding\b[^>]*?\sw:pbv="([^"]*)"[^>]*\/>/g, (m, v: string) => {
    const path = text(/\sw:xpath="([^"]*)"/.exec(m)?.[1] ?? ''), id = (/\sw:storeItemID="([^"]*)"/.exec(m)?.[1] ?? '').toLowerCase(), n = storeOf(parts, id);
    const next = n && v.length < 100_000 ? put(strFromU8(parts[n]), path, v) : undefined; if (!n || next === undefined) return '';
    parts[n] = strToU8(next); return m.replace(/\sw:pbv="[^"]*"/, '');
  });
}
function storeOf(parts: Record<string, Uint8Array>, id: string): string | undefined {
  if (id === '{6c3c8bc8-f283-45ae-878a-bab7291924a1}') return parts['docProps/core.xml'] ? 'docProps/core.xml' : undefined;
  if (id === '{6668398d-a668-4e3e-a5eb-62b293d839f1}') return parts['docProps/app.xml'] ? 'docProps/app.xml' : undefined;
  if (!id) return undefined;
  for (const [n, b] of Object.entries(parts)) if (/^customXml\/itemProps[^/]*\.xml$/i.test(n) && strFromU8(b).toLowerCase().includes(`"${id}"`)) {
    const props = n.slice(n.lastIndexOf('/') + 1), rel = Object.keys(parts).find(r => /^customXml\/_rels\//i.test(r) && strFromU8(parts[r]).includes(`"${props}"`)), item = rel?.replace(/_rels\/|\.rels$/g, '');
    if (item && parts[item]) return item;
  }
  return undefined;
}
/* one element's (or attribute's) value in some XML, found by a plain path (/ns0:form[1]/ns0:name[1]); the rest of the XML
   stays letter for letter */
function put(xml: string, path: string, v: string): string | undefined {
  const steps = [...path.matchAll(/\/(@)?(?:[\w.-]+:)?([\w.-]+)(?:\[(\d+)\])?/g)]; if (!steps.length || steps.map(s => s[0]).join('') !== path) return undefined;
  let from = 0, to = xml.length, head: { at: number; tag: string } | undefined;
  for (const s of steps) {
    if (s[1]) {
      if (!head) return undefined;
      const a = new RegExp(`(\\s(?:[\\w.-]+:)?${s[2].replace(/[.-]/g, '\\$&')}=)("[^"]*"|'[^']*')`).exec(head.tag); if (!a) return undefined;
      const at = head.at + a.index + a[1].length; return `${xml.slice(0, at)}"${v}"${xml.slice(at + a[2].length)}`;
    }
    let nth = Number(s[3] ?? 1), depth = 0, start = -1, found = false; const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)((?:[\w.-]+:)?([\w.-]+))(?:"[^"]*"|'[^']*'|[^<>"'])*?(\/?)>/g; re.lastIndex = from;
    for (let t = re.exec(xml); t && t.index < to; t = re.exec(xml)) {
      if (!t[2]) continue;
      if (t[1]) { depth--; if (start >= 0 && !depth) { to = t.index; from = start; found = true; break; } if (depth < 0) return undefined; continue; }
      if (!depth && start < 0 && t[3] === s[2] && !--nth) {
        head = { at: t.index, tag: t[0] };
        if (t[4]) { if (s !== steps[steps.length - 1]) return undefined; return `${xml.slice(0, t.index)}${t[0].replace(/\s*\/>$/, '>')}${v}</${t[2]}>${xml.slice(re.lastIndex)}`; }
        start = re.lastIndex;
      }
      if (!t[4]) depth++;
    }
    if (!found) return undefined;
  }
  return /<(?!!\[CDATA)/.test(xml.slice(from, to)) ? undefined : `${xml.slice(0, from)}${v}${xml.slice(to)}`;
}
