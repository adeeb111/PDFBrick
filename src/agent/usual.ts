// Your usual choices in a tool's options (the compression level, the page size, the format you export to), learned from
// what you pick. Offered, never applied silently: the form starts on your usual choice with "Your usual" beside it, and
// one click puts the tool's own default back. Only choices from a list are learned (never typed text or passwords),
// only while "Learn from what you do" is on, and only on this PC.

import { learningOn } from './memory';

const KEY = 'pdfbrick.ask.usual';
type Counts = Record<string, Record<string, number>>;
const read = (): Counts => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v as Counts : {}; } catch { return {}; } };

/** Counts a choice made in a tool's form. */
export function chose(tool: string, field: string, value: string) {
  if (!tool || !learningOn()) return;
  const all = read(), k = `${tool}|${field}`, c = all[k] ?? {};
  c[value] = (c[value] ?? 0) + 1;
  /* (counts stay small: halved when one passes 50, so a change of habit shows within a few uses) */
  if (c[value] > 50) for (const v of Object.keys(c)) c[v] = Math.floor(c[v] / 2);
  all[k] = c;
  const keys = Object.keys(all);
  if (keys.length > 400) delete all[keys[0]];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ }
}

/** Your usual choice for a field: picked at least 3 times and at least two times in three, and not the default already. */
export function usual(tool: string, field: string, fallback: string): string | null {
  if (!tool || !learningOn()) return null;
  const c = read()[`${tool}|${field}`];
  if (!c) return null;
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const [best, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return n >= 3 && n >= total * 2 / 3 && best !== fallback ? best : null;
}

/** Forgets every usual choice ("Start fresh" in Memory). */
export function forgetUsual() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }

/** Every usual choice learned now: the tool, the option and the choice. */
export function usualList(): { tool: string; field: string; value: string }[] {
  return Object.keys(read()).map(k => { const [tool, field] = k.split('|'); return { tool, field, value: usual(tool, field, '\u0000') ?? '' }; }).filter(x => x.value);
}
