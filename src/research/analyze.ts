/* Looking across sources, by rules (no AI): numbers that disagree (two sources backing one finding give different
   values in the same unit: "below 1 ms" and "2 ms"), how many sources each year has (the timeline), and the
   screening counts of a systematic review (found, screened, kept, left out and why), drawn as the PRISMA flow. */
import type { Finding, Source } from './library';

export interface Quantity { value: number; unit: string; text: string }
const UNIT = new Set(['ms', 'µs', 'ns', 's', 'min', 'h', 'days', '%', 'dB', 'dBm', 'Hz', 'kHz', 'MHz', 'GHz', 'bps', 'kbps', 'Mbps', 'Gbps', 'Tbps', 'B', 'KB', 'MB', 'GB', 'TB', 'm', 'km', 'cm', 'mm', 'kg', 'g', 'W', 'kW', 'MW', 'V', '°C', 'K', 'USD', 'EUR', 'CAD', 'GBP']);
const UNITS: Record<string, string> = { sec: 's', second: 's', seconds: 's', minute: 'min', minutes: 'min', hour: 'h', hours: 'h', day: 'days', days: 'days', percent: '%', us: 'µs', $: 'USD', '€': 'EUR', '£': 'GBP' };
/* a number as sources write it: thousands grouped by commas (1,234), the South Asian way (1,23,456), by spaces or
   apostrophes (1 234, 1'234), by points before a decimal comma (1.234,5), or a decimal point or comma (1.5, 1,5) */
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?|\d{1,3}(?:[ \u00a0\u202f'\u2019]\d{3})+(?:[.,]\d+)?|\d{1,3}(?:\.\d{3})+,\d+|\d+(?:[.,]\d+)?`;
const QUANTITY = new RegExp(String.raw`(?<![\w.,'\u2019])([-\u2212](?=[\d$€£]))?(\$|€|£|(?:USD|EUR|CAD|GBP)\s?)?(${NUMBER})\s?(ms|µs|us|ns|sec|seconds?|minutes?|min|hours?|days?|percent|%|dBm|dB|kHz|MHz|GHz|Hz|Tbps|Gbps|Mbps|kbps|bps|TB|GB|MB|KB|km|cm|mm|kg|kW|MW|°C|USD|EUR|CAD|GBP|€|£|\$|s|h|m|g|W|V|K|B)?(?![\w])`, 'g');
/** A number's value from how it is written (see NUMBER). */
const valueOf = (n: string) => {
  const t = n.replace(/[ \u00a0\u202f'\u2019]/g, ''), dot = t.lastIndexOf('.'), comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) return Number(comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  if (comma >= 0) return Number(/^(?!0+,)\d{1,3}(,\d{3})+$|^(?!0+,)\d{1,2}(,\d{2})+,\d{3}$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
  return Number(t);
};
/** The quantities in a sentence: a number with a unit ("1 ms", "99.999 %", "10 Gbps", "$1,200", "1 200 EUR", "-10 °C"). */
export function quantities(text: string): Quantity[] {
  const out: Quantity[] = [];
  for (const m of text.matchAll(QUANTITY)) {
    const cur = m[2]?.trim(), raw = m[4], v = valueOf(m[3]), value = m[1] ? -v : v;
    if (!Number.isFinite(value)) continue;
    const unit = cur ? (UNITS[cur] ?? cur) : raw ? (UNITS[raw] ?? UNITS[raw.toLowerCase()] ?? raw) : '';
    if (!unit || !UNIT.has(unit)) continue;
    out.push({ value, unit, text: m[0].trim() });
  }
  return out;
}

export interface Disagreement { unit: string; values: { ref: string; value: number; text: string }[] }
/** Where a finding's backing sources give different values in the same unit (each source's passage, or its note).
 *  A source already marked as saying otherwise, or a settled finding, is left alone: that was decided. */
export function disagreements(f: Finding): Disagreement[] {
  if (f.settled) return [];
  const by = new Map<string, { ref: string; value: number; text: string }[]>();
  for (const e of f.ev) {
    if (e.against) continue;
    for (const q of quantities(`${e.quote ?? ''} ${e.note ?? ''}`)) {
      const list = by.get(q.unit) ?? []; if (!list.some(x => x.ref === e.ref && x.value === q.value)) list.push({ ref: e.ref, value: q.value, text: q.text }); by.set(q.unit, list);
    }
  }
  const out: Disagreement[] = [];
  for (const [unit, values] of by) {
    const refs = new Set(values.map(v => v.ref));
    if (refs.size < 2) continue;
    /* only when two different sources give values that differ by more than rounding (5 %) */
    const vs = values.map(v => v.value), lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo > Math.max(Math.abs(hi), Math.abs(lo)) * 0.05) out.push({ unit, values });
  }
  return out;
}

/** The year of a source's date as written: 2020, "2020a" (a second work that year), "2020-05", "c. 1850". */
const yearOf = (y: unknown): number => { const m = /(?:^|\D)(\d{3,4})(?!\d)/.exec(String(y ?? '')); return m ? Number(m[1]) : 0; };

/** Sources per year (oldest to newest, years with none included between), and the undated ones. */
export function byYear(sources: Pick<Source, 'year' | 'tag'>[]): { years: { year: number; tags: string[] }[]; undated: number } {
  const map = new Map<number, string[]>(); let undated = 0;
  for (const s of sources) { const y = yearOf(s.year); if (!y) { undated++; continue; } map.set(y, [...(map.get(y) ?? []), s.tag]); }
  if (!map.size) return { years: [], undated };
  const lo = Math.min(...map.keys()), hi = Math.max(...map.keys()), years: { year: number; tags: string[] }[] = [];
  /* a span over 60 years shows only the years that have sources, so one old classic does not stretch it flat */
  if (hi - lo > 60) for (const y of [...map.keys()].sort((a, b) => a - b)) years.push({ year: y, tags: map.get(y)! });
  else for (let y = lo; y <= hi; y++) years.push({ year: y, tags: map.get(y) ?? [] });
  return { years, undated };
}

/** A systematic review's counts: found, screened, kept, left out (by reason) and still to screen. */
export function screening(sources: Pick<Source, 'screen' | 'why'>[]) {
  const out = sources.filter(s => s.screen === 'out'), reasons = new Map<string, number>();
  for (const s of out) { const r = s.why?.trim() || ''; reasons.set(r, (reasons.get(r) ?? 0) + 1); }
  return { found: sources.length, screened: sources.filter(s => s.screen).length, kept: sources.filter(s => s.screen === 'in').length, left: out.length, todo: sources.filter(s => !s.screen).length, reasons: [...reasons].sort((a, b) => b[1] - a[1]) };
}

/* the review table's questions, per topic, kept on this computer */
const Q_KEY = 'pdfbrick.research.questions';
export function questions(topic: string): string[] { try { const v = JSON.parse(localStorage.getItem(Q_KEY) || '{}'); return Array.isArray(v[topic]) ? v[topic].filter((q: unknown) => typeof q === 'string').slice(0, 12) : []; } catch { return []; } }
export function setQuestions(topic: string, qs: string[]) { try { const v = JSON.parse(localStorage.getItem(Q_KEY) || '{}'); v[topic] = qs.slice(0, 12); localStorage.setItem(Q_KEY, JSON.stringify(v)); } catch { /* this session only */ } }
