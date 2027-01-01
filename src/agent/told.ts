// What you told Ask that the app says itself, outside a reply: your words for a moment ("when a file is done say
// Sorted") and today's words (a wish or a reminder for this date). MindBot keeps what you tell it; this is a copy of the
// few lines the app needs at once, renewed after each message, after a change in Memory and on a new day (mindbot/client.ts).

export interface Told {
  /** the day the words are for, "2026-12-26" */
  day: string;
  /** today's words, or null when nothing is set for today */
  words: string | null;
  /** your words for a moment by its key ("done.file"), {v} where its fact goes */
  moments: Record<string, string>;
  /** something is set for a date or a time, so the app has to look again */
  timed: boolean;
}

const KEY = 'pdfbrick.ask.told';
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The copy, or null when there is none yet. */
export function toldNow(): Told | null {
  try { const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Told | null; return t && typeof t.day === 'string' && t.moments && typeof t.moments === 'object' ? t : null; } catch { return null; }
}
/** Keeps the copy; true when today's words changed. */
export function keepTold(t: Told): boolean {
  const was = toldNow();
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* said again after the next message */ }
  return (was?.day === t.day ? was.words : null) !== t.words;
}
/** Your words for a moment, its fact put in. */
export const toldMoment = (key: string, v = ''): string | null => { const own = toldNow()?.moments[key]; return typeof own === 'string' ? own.replace(/\{v\}/g, () => v).replace(/\s{2,}/g, ' ').trim() : null; };
/** The words for a day, when the copy is of that day. */
export const toldWords = (now: Date): string | null => { const t = toldNow(); return t?.day === dayKey(now) ? t.words : null; };
