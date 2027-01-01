// What MindBot keeps that the app says itself (../agent/told.ts), read through MindBot's own functions: in its worker in
// the app, in the same thread in the tests.
import type { MindBot } from 'mindbot';
import { dayKey, type Told } from '../agent/told';

export async function toldBy(bot: MindBot, now = new Date()): Promise<Told> {
  const kept = (await bot.mind()).notes.map(n => n.q), moments: Record<string, string> = {};
  for (const q of kept) {
    const key = /^line (?!said:)(.+)$/.exec(q)?.[1], own = key ? await bot.moment(key, '{v}') : null;
    if (key && own) moments[key] = own;
  }
  const timed = kept.some(q => /^(?:wish|every) /.test(q));
  return { day: dayKey(now), words: timed ? (await bot.today(now)).words : null, moments, timed };
}
