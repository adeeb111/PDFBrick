// Ask's one voice, and what you tell it. There are no personas and no moods to pick: you change Ask by telling it, and
// it keeps what you said on this PC.
//   your name      "call me Adeeb"                                -> it greets you by it
//   its words      "when a file is done say Sorted, boss"          -> your line for that moment, in place of Ask's
//                  "when I say thanks, say anytime boss"           -> your reply to your own words
//                  "say it like 'Done and dusted' instead"         -> rewrites the line Ask just said
//   your dates     "on Oct 22 wish me happy anniversary"           -> every year, as Ask's first words that day
//                  "remind me Dec 26 I'm off to NYC"               -> once, that day
//   small talk     "no small talk" / "you can talk again"          -> facts only, or back
//   what it knows  "what have you been told?" / "forget my birthday"
//   what to keep   "remember my blood pressure pill is 5 mg"           -> kept as you said it, answered back when you ask
//   every so often "remind me every day at 8pm to take my pills"       -> while the app is open, at that time
// What you tell it to keep is kept, health included: it is yours, on your PC. What you only mention in passing (being
// sick, a loss) is answered with care and not kept. Your own words are used as you wrote them, whatever they are. The
// one thing you cannot change is the crisis line. Facts never change with how Ask talks.

import { store, KEYS } from './memory';

export interface Card { q: string; a: string; year?: number; asked?: boolean; at: number }
/* (only cards with words: a damaged entry, null or a number, is left out, as it made every look-up throw, R5C-12) */
const cards = (): Card[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEYS.life) || '[]'); return Array.isArray(v) ? v.filter((c): c is Card => !!c && typeof c === 'object' && typeof (c as Card).q === 'string') : []; } catch { return []; } };
export const lifeGet = (q: string): Card | undefined => cards().find(c => c.q === q);
/** Keeps a card (a = null takes it away). */
export function lifeSet(q: string, a: string | null, more: Partial<Card> = {}): boolean {
  const rest = cards().filter(c => c.q !== q);
  return store('life', a === null ? rest : [...rest, { q, a, at: Date.now(), ...more }]);
}
/** Your own line for a moment ("done.file") or for words you say ("said:thanks"), if you gave one. */
export const lineFor = (key: string) => lifeGet(`line ${key}`)?.a;
/** Whether Ask makes small talk (you can say "no small talk"). */
export const talkOn = () => lifeGet('talk')?.a !== 'off';

/* the moments in PDFBrick you can give words to, and how you might name them */
export const MOMENTS: [string, string, RegExp][] = [
  ['app.greet', 'you open Ask', /^(?:i open (?:ask|the app|pdfbrick|it)|(?:ask|the app|pdfbrick) opens|i come (?:in|back)|i start (?:the app|pdfbrick))$/],
  ['done.file', 'a file is done', /^(?:(?:a |the )?(?:file|job|conversion|flow) (?:is |gets )?(?:done|ready|saved|converted|finished)|(?:you|it) (?:finish|finishes|are done|is done)|it'?s done)$/],
  ['busy.long', 'a job takes long', /^(?:(?:it|a job|a flow|a conversion) (?:takes|is taking) (?:long|a while|forever)|it'?s taking long)$/],
  ['busy.working', 'a job is running', /^(?:(?:you(?:'re| are)|it(?:'s| is)) working|a (?:job|flow) is running|while (?:you|it)(?:'re| are| is)? working)$/],
  ['busy.stopped', 'a job is stopped', /^(?:i stop (?:it|a job|a flow)|(?:it|a job|a flow) (?:is |gets )?stopped)$/],
  ['empty.search', 'nothing is found', /^(?:nothing (?:is )?found|you find nothing|there'?s no match|you can'?t find (?:it|anything))$/],
  ['drop.received', 'you drop files in', /^(?:i (?:drop|attach) (?:files|a file|something)(?: in)?|files (?:come|arrive))$/],
  ['check.found', 'a check finds problems', /^(?:a check finds (?:problems|something)|there are problems|you find problems)$/],
  ['error.soft', 'something fails', /^(?:something (?:fails|breaks|goes wrong)|there'?s an error)$/],
];
export const MOMENT_NAME = Object.fromEntries(MOMENTS.map(([k, n]) => [k, n])) as Record<string, string>;
/** Ask's own words for a moment, when you have given it none: what the app shows (a toast, a busy card) uses this. */
export const MOMENT_LINES: Record<string, string[]> = {
  'app.greet': ['Ready when you are, {addr}.', 'What are we looking at today?', 'Drop a file in whenever you like.'],
  'done.file': ['Done. {v}.', 'All done: {v}.'],
  'busy.long': ['Big one. Grab a coffee, I\'ll keep going.', 'Still on it. Taking a while, but nothing is stuck.'],
  'busy.working': ['Working on {v}.', 'On {v} now. I\'ll keep going.'],
  'busy.stopped': ['Stopped. What was done so far is kept.'],
  'empty.search': ['Nothing found for that.', 'Nothing there. Try other words?'],
  'drop.received': ['Got the files.', 'Files in. I\'m on it.'],
  'check.found': ['{v} to look at. The rest looks fine.'],
  'error.soft': ['That one didn\'t work. Everything else is fine.'],
};

const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?', DAY = '\\d{1,2}(?:st|nd|rd|th)?';
const DATE = `(?:${MON}\\s+${DAY}|${DAY}\\s+(?:of\\s+)?${MON}|\\d{1,2}[/-]\\d{1,2})`;
const ONCE = '(?:,?\\s*(?:just|only)\\s+this\\s+year|,?\\s*this\\s+year\\s+only|,?\\s*just\\s+once|,?\\s*once)';
const WISH = [
  new RegExp(`^\\s*(?:please\\s+)?on\\s+(?<d>${DATE})\\s*,?\\s*(?<v>wish me|remind me|tell me|say)\\b\\s*(?:to\\s+|that\\s+|of\\s+)?(?<a>.*?)\\s*(?<once>${ONCE})?\\s*[.!]?$`, 'is'),
  new RegExp(`^\\s*(?:please\\s+)?(?<v>wish me|remind me|tell me|say)\\b\\s*(?<a>.*?)\\s*,?\\s+on\\s+(?<d>${DATE})\\s*(?<once>${ONCE})?\\s*[.!]?$`, 'is'),
  new RegExp(`^\\s*(?:please\\s+)?(?<v>remind me)\\s+(?:on\\s+)?(?<d>${DATE})\\s*,?\\s*(?:to\\s+|that\\s+)?(?<a>.*?)\\s*(?<once>${ONCE})?\\s*[.!]?$`, 'is'),
];
const MOMENT_SAY = /^\s*(?:from now on,?\s*)?(?:whenever|when|if|once)\s+(?<m>.+?)\s*[,:]?\s+(?:say|tell me|show|write|greet me with|reply|answer)\s+['"“]?(?<a>.+?)['"”]?\s*$/is;
const SAID_SAY = /^\s*(?:from now on,?\s*)?(?:whenever|when|if)\s+i\s+(?:say|write|type)\s+['"“]?(?<w>[^'"”,]+?)['"”]?\s*,?\s+(?:you\s+)?(?:say|reply|answer|respond)(?:\s+with)?\s+['"“]?(?<a>.+?)['"”]?\s*$/is;
const INSTEAD = /^\s*(?:(?:no,?\s*)?say it like|next time,? say|say|reply|instead,? say)\s+['"“](?<a>.+?)['"”]\s*(?:instead|next time|from now on)?\s*[.!]?$|^\s*(?:next time|from now on),?\s+say\s+['"“]?(?<b>.+?)['"”]?\s*$/is;
const NAME = /^\s*(?:please\s+)?(?:call me|my name is|i'?m called|you can call me)\s+(?<n>[\p{L}][\p{L}' .-]{0,30}?)\s*[.!]?$/iu;
const TOLD = /^\s*what\s+(?:have\s+you\s+been\s+told|did\s+i\s+tell\s+you|do\s+you\s+know\s+about\s+me|do\s+you\s+remember\s+about\s+me|have\s+i\s+told\s+you)\s*\??$/i;
const QUIET = /^\s*(?:please\s+)?(?:no (?:more )?(?:jokes|small talk|chit ?chat)|stop (?:the )?(?:jokes|small talk|chatting)|less talk(?:ing)?|just the facts|talk less|facts only)\s*(?:please|from now on)?\s*[.!]?$/i;
const NORMAL = /^\s*(?:please\s+)?(?:back to normal|talk normally|be yourself again|you can (?:talk|joke|chat) again|small talk (?:is )?(?:ok|fine|on))\s*[.!]?$/i;
const FORGET = /^\s*(?:please\s+)?forget\s+(?:(?:my|the)\s+)?(?<w>birthday|name|exam|trip|(?:date\s+|wish\s+(?:on\s+)?|reminder\s+(?:on\s+)?)?(?:on\s+)?.+?|line\s+for\s+.+?)\s*[.!]?$/i;

const FACT = /^\s*(?:please\s+)?(?:remember|note|keep in mind|don'?t forget|make a note)(?: that)?\s+(?<f>.{3,300}?)\s*[.!]?$/is;
const EVERY = /^\s*(?:please\s+)?remind me\s+(?<when>every\s+(?:day|morning|evening|night|weekday|week|month|(?:mon|tues|wednes|thurs|fri|satur|sun)day)|daily|weekly|monthly)(?:\s+on\s+the\s+(?<dom>\d{1,2})(?:st|nd|rd|th)?)?(?:\s+at\s+(?<t>\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?\s*,?\s*(?:to\s+|that\s+|about\s+|of\s+)?(?<a>.+?)\s*[.!]?$/is;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** "8", "8pm", "20:30", "8:15 am" as "HH:MM", or null. */
export function timeOf(s: string): string | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s.trim());
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] ?? 0), ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
}
export interface Every { rule: string; at: string; what: string }

export type Instruction =
  | { kind: 'name'; name: string } | { kind: 'line'; key: string; words: string } | { kind: 'wish'; md: string; what: string; how: 'wish' | 'remind' | 'say'; once: boolean }
  | { kind: 'told' } | { kind: 'talk'; on: boolean } | { kind: 'forget'; q: string } | { kind: 'fact'; text: string } | { kind: 'every'; every: Every };

/** What a message asks of Ask's voice, or null. `lastKey` is the moment Ask last spoke for ("say it like … instead"). */
export function instruction(text: string, lastKey?: string, mdOf?: (s: string) => string | null): Instruction | null {
  const t = text.trim();
  if (!t || t.length > 300) return null;
  if (TOLD.test(t)) return { kind: 'told' };
  if (QUIET.test(t)) return { kind: 'talk', on: false };
  if (NORMAL.test(t)) return { kind: 'talk', on: true };
  const ev = EVERY.exec(t);
  if (ev) {
    const w = ev.groups!.when.toLowerCase().replace(/^every\s+/, '');
    let what = ev.groups!.a.trim(), at = ev.groups!.t ? timeOf(ev.groups!.t) : null;
    /* "remind me every day to take my pills at 8pm": the time can come at the end */
    const tail = /\s+at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)$/i.exec(what);
    if (!at && tail && timeOf(tail[1])) { at = timeOf(tail[1]); what = what.slice(0, tail.index).trim(); }
    const dow = /day$/.test(w) && w !== 'day' && w !== 'weekday' ? DAYS.findIndex(d => w.startsWith(d)) : -1;
    const rule = w === 'weekday' ? 'weekday' : dow >= 0 ? `dow:${dow}` : /^(week|weekly)$/.test(w) ? 'dow:1' : /^(month|monthly)$/.test(w) ? `month:${Math.min(28, +(ev.groups!.dom ?? 1)) || 1}` : 'day';
    const fallback = w === 'morning' ? '08:00' : w === 'evening' ? '18:00' : w === 'night' ? '21:00' : '09:00';
    if (what) return { kind: 'every', every: { rule, at: at ?? fallback, what: what.replace(/^(?:me\s+)?to\s+/i, '') } };
  }
  const fact = FACT.exec(t);
  if (fact && !/\b(means|stands for|is short for)\b/i.test(t) && !/\bbirthday\b/i.test(t)) return { kind: 'fact', text: fact.groups!.f.trim() };
  const n = NAME.exec(t);
  if (n) return { kind: 'name', name: n.groups!.n.trim().replace(/^./, c => c.toUpperCase()) };
  for (const rx of WISH) {
    const m = rx.exec(t);
    if (!m || !mdOf) continue;
    const md = mdOf(m.groups!.d);
    if (!md) continue;
    const v = m.groups!.v.toLowerCase();
    let what = (m.groups!.a ?? '').trim().replace(/^["'“”,.: ]+|["'“”,.: ]+$/g, '').replace(/^(?:me\s+)?(?:a\s+)?/i, '');
    const how = v.startsWith('remind') ? 'remind' : (v === 'say' || v === 'tell me') && what ? 'say' : 'wish';
    if (how === 'wish' && what && !/^(?:happy|a happy|merry|eid|good luck|luck|well|congrat|best wishes|shubho|ramadan)/i.test(what)) what = '';
    /* a reminder is for that day only, a wish comes back every year, unless you say otherwise */
    return { kind: 'wish', md, what, how, once: !!m.groups!.once || how === 'remind' };
  }
  const said = SAID_SAY.exec(t);
  if (said && !/\bi mean\b/i.test(t)) return { kind: 'line', key: `said:${norm(said.groups!.w)}`, words: said.groups!.a.trim() };
  const mo = MOMENT_SAY.exec(t);
  if (mo) {
    const m = mo.groups!.m.trim().toLowerCase();
    const hit = MOMENTS.find(([, , rx]) => rx.test(m));
    if (hit && mo.groups!.a.trim().length <= 120) return { kind: 'line', key: hit[0], words: mo.groups!.a.trim() };
  }
  const ins = INSTEAD.exec(t);
  if (ins && lastKey) { const w = (ins.groups!.a ?? ins.groups!.b ?? '').trim(); if (w && w.length <= 160) return { kind: 'line', key: lastKey, words: w }; }
  const f = FORGET.exec(t);
  if (f) {
    const w = f.groups!.w.toLowerCase();
    if (/^(birthday|name|exam|trip)$/.test(w)) return { kind: 'forget', q: w };
    const md = mdOf?.(w.replace(/^(?:date|wish|reminder)\s+/, '').replace(/^on\s+/, ''));
    if (md) return { kind: 'forget', q: `wish ${md}` };
    const lf = /^line\s+for\s+(.+)$/.exec(w);
    const hit = lf && MOMENTS.find(([, , rx]) => rx.test(lf[1].trim()));
    if (hit) return { kind: 'forget', q: `line ${hit[0]}` };
  }
  return null;
}
export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** What you told Ask about how it talks and about your dates, newest first: [label, card]. */
export function told(sayDate: (md: string) => string): { label: string; q: string }[] {
  const out: { label: string; q: string }[] = [];
  for (const c of [...cards()].sort((a, b) => b.at - a.at)) {
    if (c.q === 'name') out.push({ label: `Calls you ${c.a}`, q: c.q });
    else if (c.q.startsWith('fact ')) out.push({ label: `You told me: ${c.a}`, q: c.q });
    else if (c.q.startsWith('every ')) { const e = everyOf(c); if (e) out.push({ label: `Remind me ${ruleSay(e.rule)} at ${e.at}: ${e.what}`, q: c.q }); }
    else if (c.q === 'talk' && c.a === 'off') out.push({ label: 'No small talk', q: c.q });
    else if (c.q === 'birthday') out.push({ label: `Your birthday · ${sayDate(c.a)}`, q: c.q });
    else if (c.q.startsWith('line said:')) out.push({ label: `When you say “${c.q.slice(10)}”: “${c.a}”`, q: c.q });
    else if (c.q.startsWith('line ')) out.push({ label: `When ${MOMENT_NAME[c.q.slice(5)] ?? c.q.slice(5).replace(/_/g, ' ')}: “${c.a}”`, q: c.q });
    else if (c.q.startsWith('wish ')) {
      const [how, ...w] = c.a.split('|'), what = w.join('|'), when = `${sayDate(c.q.slice(5))}${c.year ? `, ${c.year} only` : ', every year'}`;
      out.push({ label: `${how === 'remind' ? (what ? `Remind me: ${what}` : 'Remind me') : how === 'say' ? `Say “${what}”` : what ? `Wish me ${what}` : 'Wish me'} · ${when}`, q: c.q });
    }
  }
  return out;
}
/** Takes away one thing you told Ask. */
export const forget = (q: string) => lifeSet(q, null);

export const everyOf = (c: Card): Every | null => { try { const e = JSON.parse(c.a) as Every; return e.rule && e.at && e.what ? e : null; } catch { return null; } };
export const ruleSay = (r: string) => r === 'day' ? 'every day' : r === 'weekday' ? 'every weekday' : r.startsWith('dow:') ? `every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][+r.slice(4)]}` : `every month on the ${+r.slice(6)}${['th', 'st', 'nd', 'rd'][+r.slice(6) % 10 > 3 || [11, 12, 13].includes(+r.slice(6)) ? 0 : +r.slice(6) % 10]}`;
/** The repeating reminders you set. */
export const reminders = () => cards().filter(c => c.q.startsWith('every ')).map(c => ({ q: c.q, e: everyOf(c) })).filter((x): x is { q: string; e: Every } => !!x.e);
/** Whether a reminder's day is today. */
export function onDay(rule: string, d: Date): boolean {
  if (rule === 'day') return true;
  if (rule === 'weekday') return d.getDay() >= 1 && d.getDay() <= 5;
  if (rule.startsWith('dow:')) return d.getDay() === +rule.slice(4);
  return d.getDate() === +rule.slice(6);
}

const STOP = new Set('the a an of to and or in on at by for with is are was were be my me i you your what which who when where how do does did have has it its this that'.split(' '));
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w));
/** What you told Ask to keep that a question is about ("what's my blood pressure pill?"), best first. */
export function factsAbout(question: string): string[] {
  const q = words(question);
  if (!q.length) return [];
  return cards().filter(c => c.q.startsWith('fact ')).map(c => {
    const w = new Set(words(c.a));
    const hit = q.filter(x => w.has(x) || [...w].some(y => y.length >= 5 && x.length >= 5 && y.slice(0, 5) === x.slice(0, 5))).length;
    return { a: c.a, s: hit / q.length, hit };
  }).filter(x => x.hit >= 1 && x.s >= 0.5).sort((a, b) => b.s - a.s).map(x => x.a);
}
