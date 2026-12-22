// Stoic philosophy, built into how Ask meets a hard moment: what is in your power and what is not, that it is our view
// of things that troubles us, wanting what happens rather than what we wished. From three public-domain texts shipped
// with the app (stoic.json): Marcus Aurelius' Meditations, Epictetus' Enchiridion and Discourses. In conversation it is
// one short line, at most once a day, after a setback or trouble with someone: never in a crisis, a loss, while you
// vent, or when you said no more quotes. "A Stoic thought" asks for one; questions about them are answered from the
// texts, with the place.

import { todayHere } from '../core/today';

export interface Passage { book: 'Meditations' | 'Enchiridion' | 'Discourses'; where: string; text: string }
let pack: Promise<Passage[]> | null = null;
export const stoicPassages = () => pack ??= import('./stoic.json').then(m => (m.default as unknown as { passages: Passage[] }).passages).catch(() => { pack = null; return []; });
export const AUTHOR: Record<Passage['book'], string> = { Meditations: 'Marcus Aurelius', Enchiridion: 'Epictetus', Discourses: 'Epictetus' };

/** The lines Ask may add in conversation: exact words from Higginson's Enchiridion (1865), and where they are. */
export const LINES = {
  control: { text: 'There are things which are within our power, and there are things which are beyond our power.', where: 'Enchiridion, Chapter I' },
  views: { text: 'Men are disturbed not by things, but by the views which they take of things.', where: 'Enchiridion, Chapter V' },
  events: { text: 'Demand not that events should happen as you wish; but wish them to happen as they do happen, and you will go on well.', where: 'Enchiridion, Chapter VIII' },
};
const FOR: Record<string, keyof typeof LINES> = { setback: 'events', receiving: 'views', frust: 'control', stress: 'control' };

const KEY = 'pdfbrick.ask.stoic';
const today = todayHere;
/** No more Stoic lines in conversation ("no more quotes"); asking for one still works. */
export function quotesOff(off?: boolean): boolean {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}') as { day?: string; off?: boolean }; if (off !== undefined) localStorage.setItem(KEY, JSON.stringify({ ...s, off })); return off ?? !!s.off; } catch { return false; }
}
/** The line to add after a reply of this kind, or null: at most once a day, and never when turned off. */
export function stoicLine(kind: string, now = new Date()): string | null {
  const which = FOR[kind];
  if (!which) return null;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}') as { day?: string; off?: boolean };
    if (s.off || s.day === today(now)) return null;
    localStorage.setItem(KEY, JSON.stringify({ ...s, day: today(now) }));
  } catch { return null; }
  const l = LINES[which];
  return `Epictetus put it this way: “${l.text}” (${l.where})`;
}

/** "a Stoic thought": a short passage, one of the plainest, different each time. */
export async function thought(rnd = Math.random): Promise<{ text: string; where: string; book: Passage['book'] } | null> {
  const ps = (await stoicPassages()).filter(p => p.book !== 'Discourses');
  const short = ps.flatMap(p => p.text.split(/(?<=[.;!?])\s+(?=[A-Z])/).filter(s => { const w = s.split(/\s+/).length; return w >= 8 && w <= 32 && /[.!?]$/.test(s) && !/\b(thee|thou|thy|hath|doth)\b/i.test(s); }).map(s => ({ ...p, text: s })));
  return short.length ? short[Math.floor(rnd() * short.length)] : null;
}
