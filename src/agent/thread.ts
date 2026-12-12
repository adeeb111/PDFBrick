// The thread of what you and Ask have talked about, so a long, wandering conversation holds together: "it's still not
// fixed" after "my car broke down" is about the car; "what did I say about my boss?" finds what you said; and the next
// day, once, Ask asks how the thing went ("Did your car get sorted?"). Only what you told it about your plans and your
// days is followed up, never a loss, and each thing at most once. Kept on this computer, for 30 days.

export type Kind = 'good_news' | 'plan' | 'setback' | 'receiving';
interface Turn { at: number; text: string }
interface Open { id: string; kind: Kind; said: string; topic: string; at: number; asked?: boolean; done?: boolean }
interface Thread { turns: Turn[]; open: Open[]; lastSeen?: number; /** "it's fixed" when two things fit: which, asked */ pending?: { good: boolean; ids: string[]; at: number }; /** you said not to keep what we talk about */ off?: boolean }

const KEY = 'pdfbrick.ask.thread', DAY = 86_400_000, KEEP = 30 * DAY;
function load(now = Date.now()): Thread {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Thread>;
    const out: Thread = { turns: (t.turns ?? []).filter(x => now - x.at < KEEP), open: (t.open ?? []).filter(x => now - x.at < KEEP), lastSeen: t.lastSeen, pending: t.pending, off: t.off };
    /* (what is past 30 days is deleted from the computer now, not at the next save) */
    if (out.turns.length !== (t.turns ?? []).length || out.open.length !== (t.open ?? []).length) save(out);
    return out;
  } catch { return { turns: [], open: [] }; }
}
function save(t: Thread): boolean { try { localStorage.setItem(KEY, JSON.stringify({ ...t, turns: t.turns.slice(-300), open: t.open.slice(-40) })); return true; } catch { return false; } }
export const forgetThread = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } };
/** Forgets what you said that `hit` finds (words since redacted from a file): those lines go, and what was to be asked
 *  about them. False when they could not be written out of this computer's copy. */
export function forgetSaid(hit: (text: string) => boolean): boolean {
  const t = load(), turns = t.turns.filter(x => !hit(x.text)), open = t.open.filter(o => !hit(o.said));
  return turns.length === t.turns.length && open.length === t.open.length ? true : save({ ...t, turns, open });
}

/** One of your messages, kept in the thread. Returns how long it was since the one before (for "welcome back"). */
export function heard(text: string, now = Date.now()): number {
  const t = load(now), gap = t.lastSeen ? now - t.lastSeen : Infinity;
  save({ ...t, turns: t.off ? [] : [...t.turns, { at: now, text: masked(text).slice(0, 300) }], lastSeen: now });
  return gap;
}

/** What is never kept as typed: card, account and ID numbers, long numbers, email addresses, what follows
 *  "password", "PIN", "code is", "token is" or "API key:", and anything shaped like a key (sk-…, ghp_…, AKIA…, a JWT,
 *  a long run of letters and digits mixed). */
export function masked(text: string): string {
  const hide = (m: string, sep: string) => `${m.slice(0, m.length - m.trimEnd().split(/\s+/).pop()!.length).trimEnd()}${sep ? ' ' : ''}[hidden]`;
  return text
    .replace(/\b(?:password|passcode|passphrase|pin|pass|code|otp)\b(\s*(?:is|=|:)?\s*)\S+/gi, hide)
    /* (these words are common in speech, so only with "is", "=" or ":" after them) */
    .replace(/\b(?:token|secret|api[ _-]?key|access[ _-]?key|private[ _-]?key)\b(\s*(?:is|=|:)\s*)\S+/gi, hide)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    /* a JSON web token: three dotted parts, the first two starting "eyJ" */
    .replace(/\beyJ[\w-]{6,}\.eyJ[\w-]{6,}\.[\w-]+/g, '[hidden]')
    /* keys by their shape: sk-…, GitHub ghp_/gho_/github_pat_…, AWS AKIA…, Slack xox…, Google AIza… */
    .replace(/\b(?:sk-[\w-]{10,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_\w{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[abposr]-[\w-]{10,}|AIza[\w-]{30,})/g, '[hidden]')
    /* any other long run of letters and digits mixed: a token or password in an unusual shape */
    .replace(/[A-Za-z0-9_+/=-]{20,}/g, w => (/\d/.test(w) && /[A-Za-z]/.test(w) ? '[hidden]' : w))
    .replace(/\b\d(?:[ -]?\d){8,18}\b/g, '[number]');
}
/** "Don't keep what we talk about" (Memory): nothing is kept from then on, and what was kept is deleted. */
export function keepThread(on: boolean) { const t = load(); save(on ? { ...t, off: false } : { turns: [], open: [], off: true }); }
export const threadKept = () => !load().off;

/** "back to the invoices", "anyway, back to my rent question": the last question you asked that names it. */
export function backTo(text: string, now = Date.now()): string | null {
  const m = /^\s*(?:anyway[,.]?\s*)?(?:(?:let'?s\s+)?(?:go(?:ing)?\s+)?back to|returning to|about)\s+(?:the\s+|my\s+)?(.{2,40}?)(?:\s+(?:question|thing|one))?\s*[.!?]*\s*$/i.exec(text);
  if (!m || /^about\b/i.test(text.trim())) return null;
  const want = m[1].toLowerCase().split(/\s+/).filter(w => w.length > 2).map(w => w.replace(/s$/, ''));
  const hit = [...load(now).turns].reverse().find(x => /\?\s*$|^\s*(what|how|when|where|who|which|is|are|did|do|does|can|show|find)\b/i.test(x.text) && want.every(w => x.text.toLowerCase().includes(w)) && !/\bback to\b/i.test(x.text));
  return hit?.text ?? null;
}

/** What a thing of yours is called, said back: "my car broke down" → "your car"; "moving to Dhaka" → "the move to Dhaka". */
export function topicOf(text: string): string {
  const my = /\b(?:my|our)\s+((?:new\s+)?[a-z]+(?:\s+(?:test|exam|interview|flight|appointment|car|job))?)\b/i.exec(text);
  const move = /\b(moving|flying|going|heading|travelling|traveling|driving)\s+(?:back\s+)?to\s+([A-Z][\p{L}]+(?:\s+[A-Z][\p{L}]+)?)/u.exec(text);
  if (move) return `${/moving/i.test(move[1]) ? 'the move' : 'the trip'} to ${move[2]}`;
  if (my) return `your ${my[1].toLowerCase()}`;
  const job = /\b(the job|a new job|the offer|the interview|the exam|the test)\b/i.exec(text);
  return job ? job[1].toLowerCase().replace(/^a /, 'the ') : 'that';
}

/** Something you told Ask about your life that is worth asking about later. */
export function opened(kind: Kind, said: string, text: string, now = Date.now()) {
  const t = load(now), topic = topicOf(text);
  save({ ...t, open: [...t.open.filter(o => o.topic !== topic || topic === 'that'), { id: `${now}`, kind, said, topic, at: now }] });
}

/** "it's still not fixed", "they fixed it", "it went well": a short line about the last thing you told Ask (in the
 *  last 2 days), answered about that thing. */
export function followOn(text: string, now = Date.now()): string | null {
  const s = text.trim();
  if (s.split(/\s+/).length > 12 || /\?\s*$/.test(s)) return null;
  if (!/^(?:it|that|they|he|she|the \w+|still|finally|well|so|update)\b|^(?:it'?s|that'?s|they'?re|he'?s|she'?s)\b/i.test(s)) return null;
  /* "it" is a thing (the car, the move), "he"/"she" a person (the boss); "they" is either, unless "it" is in the line */
  const lead = /^\s*(?:he|she|he'?s|she'?s)\b/i.test(s), thing = !lead && /\b(it|it'?s|that'?s|that)\b/i.test(s), person = lead || (!thing && /\b(they|him|her|them|they'?re)\b/i.test(s));
  const t = load(now);
  const fits = (x: Open) => !x.done && now - x.at < 2 * DAY && x.topic !== 'that' && (thing ? x.kind !== 'receiving' : person ? x.kind === 'receiving' || /^your (?:boss|manager|landlord|ex|\w+mate)/.test(x.topic) : true);
  const cands = [...t.open].reverse().filter(fits);
  /* (a line that names one of them, "the laptop is fixed", is about that one) */
  const named = cands.find(x => new RegExp(`\\b${word(x.topic)}\\b`, 'i').test(s));
  const o = named ?? (cands.length === 1 ? cands[0] : undefined);
  if (!o && cands.length < 2) return null;
  const good = /\b(fixed|sorted|better|worked|went (?:well|great|fine|ok)|got it|done|over|solved|back|approved|accepted|passed|fine now|ok now|all good)\b/i.test(s) && !/\b(not|n'?t|never|still)\b/i.test(s);
  const bad = /\b(still|again|worse|not|n'?t|never|broke|failed|rejected|cancell?ed|no luck|nothing)\b/i.test(s);
  if (!good && !bad) return null;
  /* two things fit and the line names neither: ask which, rather than guess the latest */
  if (!o) {
    const two = cands.slice(0, 3);
    save({ ...t, pending: { good: good && !bad, ids: two.map(x => x.id), at: now } });
    return `${good && !bad ? 'Good news! ' : ''}Do you mean ${two.slice(0, -1).map(x => x.topic).join(', ')} or ${two[two.length - 1].topic}?`;
  }
  return settle(t, o, good && !bad);
}
/** The word a thing goes by ("your car" → car, "the move to Dhaka" → Dhaka). */
const word = (topic: string) => topic.split(/\s+/).pop()!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "the laptop", "my car": the answer to "do you mean your car or your laptop?" (asked in the last 10 minutes). */
export function whichOne(text: string, now = Date.now()): string | null {
  const t = load(now), p = t.pending;
  if (!p || now - p.at > 10 * 60_000 || text.trim().split(/\s+/).length > 6) return null;
  const o = t.open.find(x => p.ids.includes(x.id) && new RegExp(`\\b${word(x.topic)}\\b`, 'i').test(text));
  if (!o) return null;
  return settle({ ...t, pending: undefined }, o, p.good);
}
function settle(t: Thread, o: Open, good: boolean): string {
  if (good) {
    save({ ...t, pending: undefined, open: t.open.map(x => x.id === o.id ? { ...x, done: true } : x) }); return `Good to hear ${o.topic} got sorted.`;
  }
  save({ ...t, pending: undefined });
  return o.kind === 'plan' ? `Ah, ${o.topic} isn't going smoothly then. What's happening?` : o.kind === 'receiving' ? `Again? That sounds exhausting with ${o.topic}.` : `Still? That's dragging on. Sorry about ${o.topic}.`;
}

/** Once, when you come back after a while (6 hours or more): how one thing you told Ask went. Never a loss, never twice,
 *  nothing older than 2 weeks. */
export function callback(gap: number, now = Date.now()): string | null {
  if (gap < 6 * 3_600_000) return null;
  const t = load(now), o = [...t.open].reverse().find(x => !x.asked && !x.done && now - x.at >= 6 * 3_600_000 && now - x.at < 14 * DAY && x.topic !== 'that');
  if (!o) return null;
  save({ ...t, open: t.open.map(x => x === o ? { ...x, asked: true } : x) });
  const q: Record<Kind, string> = { setback: `Did ${o.topic} get sorted?`, plan: `How's ${o.topic} going?`, good_news: `How's ${o.topic} going so far?`, receiving: `Is ${o.topic} still at it?` };
  return q[o.kind];
}

/** "what did I say about my boss?", "did I tell you about the move?": your own words from the thread, with when. */
export function earlier(text: string, now = Date.now()): string | null {
  const m = /^\s*(?:what did i (?:say|tell you) about|did i (?:tell you|mention|say anything) about|what was i saying about|remind me what i said about)\s+(?:my\s+|the\s+)?(.{2,40}?)\s*\??\s*$/i.exec(text);
  if (!m) return null;
  const want = m[1].toLowerCase().split(/\s+/).filter(w => w.length > 2), t = load(now);
  const hits = t.turns.filter(x => want.every(w => x.text.toLowerCase().includes(w)) && !/^\s*(what did i|did i (tell|mention|say))/i.test(x.text)).slice(-3);
  if (!hits.length) return `I don't have anything you said about ${m[1]}.`;
  const when = (at: number) => { const d = Math.floor((now - at) / DAY); return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
  return hits.map(h => `You said “${h.text.replace(/[.!]+$/, '')}” (${when(h.at)}).`).join('\n');
}
