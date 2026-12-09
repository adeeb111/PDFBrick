// The moves of an ordinary conversation, the ones that make talking to Ask feel like talking to someone: news said
// back and asked about, a bad day met kindly, plans echoed, a "just let me vent" honoured by listening instead of
// fixing, "one more thing" answered with "go on", "hello?" with "still here", "wow" after an answer with an offer to go
// over it, and what you tell it about your people kept ("my sister is called Meg": "Meg, got it"). The ideas come from
// PyBot (huggingface/pybot, bot/compose and bot/memory, Apache-2.0; see THIRD-PARTY-NOTICES.md): a reply answers what
// was said, in the person's own words, and never files a feeling as a fact. Messages about files, numbers or tools are
// never read here: those are questions for the files.

export type Move =
  | { key: 'react_awe' | 'handoff' | 'nudge' | 'laugh' | 'insulted' | 'vent' | 'listen' | 'loss' | 'receiving' | 'recall_none' }
  | { key: 'good_news' | 'setback' | 'plan' | 'listen_echo' | 'recall' | 'kept'; v: string; keep?: string };

/** "I got the job" said back as "you got the job": the person's words, turned to face them. */
export function turned(s: string): string {
  const swap: Record<string, string> = { i: 'you', "i'm": "you're", im: "you're", "i've": "you've", ive: "you've", "i'll": "you'll", "i'd": "you'd", me: 'you', my: 'your', mine: 'yours', myself: 'yourself', am: 'are', was: 'were', we: 'you', "we're": "you're", our: 'your', us: 'you' };
  return s.trim().replace(/[.!?]+$/, '').split(/\s+/).map((w, i) => {
    const low = w.toLowerCase(), to = swap[low];
    /* "I was" is "you were", but "it was" stays */
    if (low === 'was' && !/^(i|you)$/i.test(s.trim().split(/\s+/)[i - 1] ?? '')) return w;
    return to ?? w;
  }).join(' ');
}
/** The first clause of what they said, short enough to say back (null when it runs too long to echo well). */
function echo(s: string, max = 9): string | null {
  const first = s.split(/[,;]|\s(?:but|and then|because|so)\s/i)[0].trim();
  const t = turned(first);
  return t.split(/\s+/).length <= max ? t.charAt(0).toUpperCase() + t.slice(1) : null;
}

const AWE = /^\s*(?:(?:oh|ah|ooh|well|so|my|good|ok|okay|yeah)\s+)*(wow+|whoa+|woah|omg|gosh|blimey|geez|jeez|nice|neat|cool|impressive|amazing|oh my god|my god|good god)\s*[!.]*\s*$/i;
const HANDOFF = /^\s*(?:ok|okay|also|and|oh)?\s*(one more thing|one more question|quick (?:one|question)|another (?:thing|question)|can i ask (?:you )?(?:something|a question)|i have a question|got a sec(?:ond)?|you got a minute)\s*[.!?]*\s*$/i;
const NUDGE = /^\s*(\?+|hello\s*\?+|helloo+\??|you there\s*\??|are you (?:still )?there\s*\??|anyone(?: there)?\s*\??|hey\s*\?+)\s*$/i;
const LAUGH = /^\s*(lol+|lmao+|lmfao|rofl|ha(?:ha)+h?|he(?:he)+|ha ha(?: ha)*|that'?s (?:funny|hilarious)|so funny)\s*[!.]*\s*$/i;
const INSULT = /\b(?:you'?re|you are|ur)\s+(?:so\s+)?(?:useless|stupid|dumb|no help|rubbish|terrible|hopeless|bad at this|pointless)\b|\b(?:stupid|useless|dumb)\s+(?:bot|thing|app)\b/i;
const VENT = /\b(?:(?:do ?n'?t|do not) (?:want|need) (?:any )?(?:advice|solutions|you to fix (?:it|anything))|just (?:want|need) to (?:vent|rant|talk)|let me (?:vent|rant)|just listen|need to get (?:this|it) off my chest)\b/i;
const LOSS = /\b(passed away|died|has died|lost my (?:mum|mom|mother|dad|father|wife|husband|partner|son|daughter|brother|sister|grand\w+|friend|best friend|dog|cat|baby)|funeral|put (?:him|her|my \w+) down)\b/i;
const GOOD = /^\s*(?:guess what|good news|great news|finally)?[\s,!.]*(?:i|we)\s+(?:just\s+|finally\s+|actually\s+)?(?:got (?:the job|the offer|promoted|engaged|married|accepted|in|a raise|my (?:licen[cs]e|visa|results|degree|citizenship))|passed|won|landed|graduated|bought (?:a|our|my) (?:house|home|car|flat|place)|finished|got a new job|had (?:a|the) baby|are having a baby|got approved|closed the deal)\b/i;
const SETBACK = /^\s*(?:ugh|well|so)?[\s,]*(?:i|we)\s+(?:just\s+)?(?:lost (?:my|our) (?:job|wallet|phone|keys|bag)|got (?:fired|laid off|sacked|rejected|turned down|dumped|robbed|scammed)|was (?:laid off|fired|rejected|robbed|scammed)|failed (?:my|the)|didn'?t get (?:the|it|in)|crashed (?:my|the|our) car|missed (?:my|the|our) (?:flight|train|bus))|\b(?:my|our)\s+(?:car|phone|laptop|computer|pc|flight|wallet|bike|bag|fridge|washer|heater|furnace|internet|wifi|tv|printer)\s+(?:also\s+|just\s+|finally\s+)?(?:broke(?: down)?|got stolen|was stolen|died|got cancell?ed|was cancell?ed|crashed|stopped working|won'?t (?:start|turn on|work)|isn'?t working|is broken|is dead|quit on me)\b/i;
const PLAN = /^\s*(?:so\s+)?(?:i'?m|i am|we'?re|we are|i'?ll be|we'?ll be)\s+(?:going|flying|moving|heading|travelling|traveling|driving|off)\s+(?:to|back to|home|abroad)\b.{0,60}$|^\s*(?:i'?m|i am|we'?re|we are)\s+starting\s+(?:a new|my new|at)\b.{0,50}$/i;
const RECEIVING = /\bmy\s+(boss|manager|landlord|neighbou?r|teacher|client|customer|colleague|co-?worker|ex|roommate|flatmate)\s+(?:keeps?|always|never|won'?t|wouldn'?t|refuses?|ignored|ignores|yelled|shouted|blamed)\b/i;
const PEOPLE = /\bmy\s+(sister|brother|wife|husband|son|daughter|mum|mom|mother|dad|father|partner|boss|manager|friend|best friend|dog|cat|grandma|grandpa|uncle|aunt|cousin)(?:'s name is| is called| is named|'s called| named| called)\s+([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?)/u;
const RECALL = /^\s*(?:what (?:were|are|was) we (?:talking about|on|doing)|where were we|what did (?:i|we) (?:just )?ask)\s*\??\s*$/i;

/* remembering a person you named ("my sister is called Meg"): "ask" first (the default), "always" or "never" */
const PEOPLE_KEY = 'pdfbrick.ask.keeppeople', PENDING = 'pdfbrick.ask.keeppending';
export const keepPeople = (): 'ask' | 'always' | 'never' => { try { const v = localStorage.getItem(PEOPLE_KEY); return v === 'always' || v === 'never' ? v : 'ask'; } catch { return 'ask'; } };
export const setKeepPeople = (v: 'ask' | 'always' | 'never') => { try { localStorage.setItem(PEOPLE_KEY, v); } catch { /* this session only */ } };
export const askToKeep = (text: string) => { try { sessionStorage.setItem(PENDING, JSON.stringify({ text, at: Date.now() })); } catch { /* not asked */ } };
/** What Ask asked to remember in the last 5 minutes, waiting for yes or no. */
export const pendingKeep = (): string | null => { try { const p = JSON.parse(sessionStorage.getItem(PENDING) || 'null') as { text: string; at: number } | null; return p && Date.now() - p.at < 5 * 60_000 ? p.text : null; } catch { return null; } };
export const clearKeep = () => { try { sessionStorage.removeItem(PENDING); } catch { /* nothing waiting */ } };

const KEY = 'pdfbrick.ask.listen';
/** "Just let me vent": the next few messages are listened to, not fixed (4 messages, or 20 minutes). */
function listening(now: number): boolean {
  try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null') as { left: number; until: number } | null; return !!s && s.left > 0 && now < s.until; } catch { return false; }
}
function listen(now: number, left: number) { try { sessionStorage.setItem(KEY, JSON.stringify({ left, until: now + 20 * 60_000 })); } catch { /* this message only */ } }
function heard(now: number) { try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null') as { left: number; until: number } | null; if (s) listen(now, s.left - 1); } catch { /* nothing to count */ } }
export const stopListening = () => { try { sessionStorage.removeItem(KEY); } catch { /* not kept */ } };

/** The move a message makes, or null when it is a question for the files (or nothing this reads). `raw` is the
 *  message as typed (names keep their capitals); `lastKind` is the kind of Ask's reply before it. */
export function moveOf(text: string, raw: string, opts: { techy: boolean; lastKind?: string; prev?: string; now?: number; /** the message is a thanks, a bye, a "never mind" (intent.ts): not a thing to listen to */ chat?: boolean }): Move | null {
  const now = opts.now ?? Date.now(), t = text.trim();
  if (RECALL.test(t)) return opts.prev ? { key: 'recall', v: opts.prev.replace(/[?.!]+$/, '') } : { key: 'recall_none' };
  if (opts.techy) return null;
  if (VENT.test(t)) { listen(now, 4); return { key: 'vent' }; }
  if (NUDGE.test(t)) return { key: 'nudge' };
  if (HANDOFF.test(t)) return { key: 'handoff' };
  if (LAUGH.test(t)) return { key: 'laugh' };
  if (INSULT.test(t)) return { key: 'insulted' };
  if (AWE.test(t) && opts.lastKind && !['say', 'none'].includes(opts.lastKind)) return { key: 'react_awe' };
  if (LOSS.test(t)) return { key: 'loss' };
  const who = PEOPLE.exec(raw);
  if (who) { const rel = who[1].toLowerCase(); return { key: 'kept', v: who[2], keep: `My ${rel} is ${who[2]}.` }; }
  if (GOOD.test(t) && !/\b(not|n't|never)\b/i.test(t) && !/\?\s*$/.test(t)) { const e = echo(t.replace(/^\s*(?:guess what|good news|great news|finally)[\s,!.]*/i, '')); return { key: 'good_news', v: e ?? 'That' }; }
  if (SETBACK.test(t) && !/\?\s*$/.test(t)) return { key: 'setback', v: echo(t) ?? '' };
  if (RECEIVING.test(t)) return { key: 'receiving' };
  if (PLAN.test(t) && !/\?\s*$/.test(t)) { const e = echo(t); if (e) return { key: 'plan', v: e }; }
  /* while listening: a statement is heard, not searched */
  if (listening(now) && !opts.chat && !/\?\s*$/.test(t) && !/^\s*(what|who|where|when|why|how|which|whose|is|are|was|were|do|does|did|can|could|will|would|should|have|has)\b/i.test(t)) { heard(now); const e = echo(t, 8); return e ? { key: 'listen_echo', v: e } : { key: 'listen' }; }
  return null;
}
