// How you talk with Ask shapes how Ask talks back. It watches how you write (short or long, casual or formal, with "!"
// or without) and lets you reshape it by just saying so: "keep it short", "be more casual", "stop saying Sorted", "say
// bills, not invoices", "don't say that again". It learns from how you react, too: a line you laughed at or thanked is
// chosen more, a line you groaned at less, one you told it to drop never again. Only Ask's own lines change; what your
// files say is never reworded. Kept on this computer; Memory shows it and resets it.

interface Shape {
  /** your last messages: words each, and whether casual (lowercase, chat words) */
  seen: { n: number; casual: boolean; bang: boolean }[];
  short?: boolean; tone?: 'casual' | 'formal';
  swaps: [string, string][]; banned: string[];
  weights: Record<string, number>;
  last?: { line: string; at: number };
}
const KEY = 'pdfbrick.ask.style';
const empty = (): Shape => ({ seen: [], swaps: [], banned: [], weights: {} });
function load(): Shape { try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Shape> }; } catch { return empty(); } }
function save(s: Shape) { try { localStorage.setItem(KEY, JSON.stringify({ ...s, seen: s.seen.slice(-30) })); } catch { /* this session only */ } }
export const resetStyle = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } };

/** One of your messages, seen: how long, how casual, with "!" or not. */
export function observe(text: string) {
  const s = load(), words = text.trim().split(/\s+/).filter(Boolean).length;
  if (!words) return;
  const casual = text === text.toLowerCase() || /\b(lol|pls|plz|thx|u|ur|gonna|wanna|ya|yep|nah|bro|mate)\b/i.test(text);
  save({ ...s, seen: [...s.seen, { n: words, casual, bang: text.includes('!') }] });
}
/** How you write, from your last messages (null until there are 6 to go by). */
export function habits(s = load()) {
  if (s.seen.length < 6) return null;
  const n = s.seen.reduce((a, x) => a + x.n, 0) / s.seen.length;
  return { words: Math.round(n), terse: n <= 6, casual: s.seen.filter(x => x.casual).length / s.seen.length >= 0.6, calm: !s.seen.some(x => x.bang) };
}

/** How you reacted to the line Ask just said: up for a laugh, praise or thanks, down for a groan. */
export function react(text: string, now = Date.now()) {
  const s = load();
  if (!s.last || now - s.last.at > 3 * 60_000) return;
  const up = /^\s*(lol+|haha+|ha ha|lmao|nice|love (?:it|that)|good one|thanks?|thx|cheers|perfect|great)\b/i.test(text);
  const down = /^\s*(ugh+|meh|not funny|cringe|stop it|that'?s annoying|annoying|weird|what\??)\s*[.!]*\s*$/i.test(text);
  if (!up && !down) return;
  save({ ...s, weights: { ...s.weights, [s.last.line]: (s.weights[s.last.line] ?? 0) + (up ? 1 : -1) }, last: undefined });
}

/** Which of a moment's lines to say: never one you banned or groaned at twice, more often one you liked, the shortest
 *  when you asked for short or write short yourself. */
export function choose(list: string[], rnd = Math.random): string {
  const s = load(), h = habits(s);
  let ok = list.filter(l => (s.weights[l] ?? 0) > -2 && !s.banned.some(b => l.toLowerCase().includes(b)));
  /* (every line dropped: the least disliked, with any banned words taken out, never one said as it was banned) */
  if (!ok.length) {
    const least = [...list].sort((a, b) => (s.weights[b] ?? 0) - (s.weights[a] ?? 0))[0] ?? '';
    const cleaned = s.banned.reduce((x, b) => x.replace(new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ''), least).replace(/\s+([,.!?])/g, '$1').replace(/^[\s,.!?]+/, '').replace(/\s{2,}/g, ' ').trim();
    return /\p{L}{2}/u.test(cleaned) ? cleaned : 'Okay.';
  }
  if (s.short || (s.short === undefined && h?.terse)) { const min = Math.min(...ok.map(l => l.length)); ok = ok.filter(l => l.length <= min * 1.4); }
  const w = ok.map(l => Math.max(0.2, 1 + (s.weights[l] ?? 0) * 0.6)), sum = w.reduce((a, b) => a + b, 0);
  let r = rnd() * sum;
  for (let i = 0; i < ok.length; i++) { r -= w[i]; if (r <= 0) return ok[i]; }
  return ok[ok.length - 1];
}
/** Ask just said this line (what you say next is your reaction to it). */
export function said(line: string, now = Date.now()) { const s = load(); save({ ...s, last: { line, at: now } }); }

/* (each at the start of a sentence, wherever it is in the line) */
const CASUAL: [RegExp, string][] = [[/(^|[.!?]\s+)Hello\b/g, '$1Hey'], [/(^|[.!?]\s+)Of course\b/g, '$1Sure'], [/\bI am\b/g, "I'm"], [/\bdo not\b/g, "don't"], [/(^|[.!?]\s+)Yes\b/g, '$1Yep']];
const FORMAL: [RegExp, string][] = [[/(^|[.!?]\s+)Hey\b/g, '$1Hello'], [/(^|[.!?]\s+)Yep\b/g, '$1Yes'], [/(^|[.!?]\s+)Sure\b/g, '$1Certainly'], [/(^|[.!?]\s+)Ha[,.] /g, '$1'], [/\bgonna\b/g, 'going to']];
/** One of Ask's lines in your shape: your words for things, your tone, calm when you never use "!". */
export function shape(line: string): string {
  const s = load(), h = habits(s);
  let out = line;
  for (const [a, b] of s.swaps) out = out.replace(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), m => (m[0] === m[0].toUpperCase() ? b[0].toUpperCase() + b.slice(1) : b));
  const tone = s.tone ?? (h?.casual ? 'casual' : undefined);
  for (const [r, to] of tone === 'casual' ? CASUAL : tone === 'formal' ? FORMAL : []) out = out.replace(r, to);
  if (h?.calm) out = out.replace(/!+/g, '.');
  return out;
}

/** What you said to reshape Ask, done, with a line back; null when the message is not that. */
export function shapeCommand(text: string): string | null {
  const t = text.trim().replace(/[.!]+$/, ''), s = load();
  if (/^(?:please\s+)?(?:keep it short(?:er)?|be (?:more )?(?:brief|short|shorter|concise)|shorter (?:answers|replies)|less talk(?:ing)?|talk less)$/i.test(t)) { save({ ...s, short: true }); return 'Got it. Short from now on.'; }
  if (/^(?:you can )?(?:talk more|be (?:more )?chatty|be chattier|longer (?:answers|replies)|say more)$/i.test(t)) { save({ ...s, short: false }); return "Sure, I'll say a bit more."; }
  if (/^(?:be|talk|sound) (?:more )?(?:casual|relaxed|chill)|^less formal$/i.test(t)) { save({ ...s, tone: 'casual' }); return 'Sure, casual it is.'; }
  if (/^(?:be|talk|sound) (?:more )?(?:formal|professional|proper)|^less casual$/i.test(t)) { save({ ...s, tone: 'formal' }); return 'Certainly. I will keep it formal.'; }
  if (/^(?:don'?t|do not|never) say that (?:again|anymore|any more)|^stop saying that$/i.test(t)) {
    if (!s.last) return "Okay. Tell me which words and I won't use them.";
    save({ ...s, weights: { ...s.weights, [s.last.line]: -9 }, last: undefined }); return "Okay, I won't say that again.";
  }
  const ban = /^(?:stop saying|don'?t say|do not say|never say|quit saying)\s+["“']?(.{2,40}?)["”']?$/i.exec(t);
  if (ban) { save({ ...s, banned: [...new Set([...s.banned, ban[1].toLowerCase()])] }); return `Okay, no more “${ban[1]}”.`; }
  /* "say bills, not invoices", "say bills instead of invoices", "call invoices bills" */
  const sayNot = /^say\s+["“']?([\p{L} ]{2,30}?)["”']?\s*,?\s+(?:not|instead of)\s+["“']?([\p{L} ]{2,30}?)["”']?$/iu.exec(t);
  const callAs = /^call\s+(?:the\s+|my\s+)?([\p{L}]{2,30})\s+["“']?([\p{L} ]{2,30}?)["”']?$/iu.exec(t);
  const [to, from] = sayNot ? [sayNot[1], sayNot[2]] : callAs && !/^me$/i.test(callAs[1]) ? [callAs[2], callAs[1]] : [];
  if (to && from && to.toLowerCase() !== from.toLowerCase()) { save({ ...s, swaps: [...s.swaps.filter(([a]) => a.toLowerCase() !== from.toLowerCase()), [from, to]] }); return `Okay, “${to}” from now on.`; }
  if (/^(?:talk normally|reset (?:your|the) (?:style|way you talk)|go back to normal|be yourself)$/i.test(t)) { resetStyle(); return 'Back to my usual way of talking.'; }
  if (/^(?:how do i (?:talk|write)|what(?:'s| is) my style|how do you talk to me)\??$/i.test(t)) return describe() ?? "I haven't got your style yet. Give it a few more messages.";
  return null;
}

/** How Ask talks with you, in a line (Memory shows it). */
export function describe(s = load()): string | null {
  const h = habits(s), parts: string[] = [];
  if (s.short ?? h?.terse) parts.push('short');
  const tone = s.tone ?? (h?.casual ? 'casual' : undefined);
  if (tone) parts.push(tone);
  if (h?.calm) parts.push('no "!"');
  for (const [a, b] of s.swaps) parts.push(`“${b}” for “${a}”`);
  for (const b of s.banned) parts.push(`never “${b}”`);
  const liked = Object.values(s.weights).filter(x => x > 0).length, dropped = Object.values(s.weights).filter(x => x <= -2).length;
  if (liked) parts.push(`${liked} line${liked > 1 ? 's' : ''} you liked`);
  if (dropped) parts.push(`${dropped} dropped`);
  return parts.length ? `How I talk with you: ${parts.join(' · ')}.` : null;
}
