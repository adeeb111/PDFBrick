// What a short message is doing, when Ask's fixed patterns do not catch the way it was put: "cheers mate", "nah forget
// it", "hmm you sure about that?", "that's not what i asked". Each kind of message has a handful of examples; a message
// is the kind whose example it is nearest to, by its words and by its letters, and only when it is near enough. It reads
// short messages only (up to 8 words), and never one about a file, a tool or a number: those are questions.

export type Act = 'thanks' | 'greet' | 'how' | 'bye' | 'joke' | 'praise' | 'who' | 'sorry' | 'bored' | 'frust' | 'cancel' | 'correct' | 'doubt' | 'clarify' | 'yes' | 'no';

const EXAMPLES: Record<Act, string[]> = {
  thanks: ['thanks', 'thank you', 'thanks a lot', 'thank you so much', 'cheers', 'much appreciated', 'appreciate it', 'thanks bro', 'thanks mate', 'thank you very much', 'many thanks', 'thanks buddy'],
  greet: ['hello', 'hi there', 'hey there', 'good morning', 'good afternoon', 'good evening', 'hey buddy', 'hello friend', 'yo', 'howdy'],
  how: ['how are you', 'how are you doing', 'what is up', 'how is it going', 'how have you been', 'how is your day', 'you good', 'how are things'],
  bye: ['bye', 'goodbye', 'see you later', 'good night', 'talk to you later', 'catch you later', 'i am off', 'see you tomorrow', 'take care'],
  joke: ['tell me a joke', 'say something funny', 'make me laugh', 'know any jokes', 'got a joke'],
  praise: ['good job', 'well done', 'you are great', 'nice work', 'you are awesome', 'good bot', 'you are the best', 'that was helpful', 'perfect', 'you rock', 'brilliant', 'amazing'],
  who: ['who are you', 'what are you', 'are you a bot', 'are you human', 'are you real', 'what is your name'],
  sorry: ['sorry', 'my bad', 'oops', 'my mistake', 'apologies'],
  bored: ['i am bored', 'so bored', 'nothing to do'],
  frust: ['ugh', 'this is annoying', 'so annoying', 'still not working', 'this is frustrating', 'come on', 'not again'],
  cancel: ['never mind', 'forget it', 'cancel', 'stop', 'forget that', 'no need', 'leave it', 'skip it', 'drop it', 'ignore that'],
  correct: ['that is not what i meant', 'that is wrong', 'not what i asked', 'wrong answer', 'that is not right', 'no i meant something else', 'you got it wrong', 'that is incorrect'],
  doubt: ['are you sure', 'really', 'is that right', 'is that correct', 'show me the proof', 'where did you get that', 'how do you know', 'double check that', 'check again', 'prove it', 'you sure', 'you sure about that', 'sure about that'],
  clarify: ['what do you mean', 'explain that', 'i do not understand', 'say that again', 'what', 'huh', 'explain again', 'in simple words'],
  yes: ['yes', 'yes please', 'sure', 'go ahead', 'ok', 'okay', 'alright', 'sounds good', 'absolutely', 'do it', 'ok cool', 'cool', 'great thanks'],
  no: ['no', 'no thanks', 'nope', 'not now', 'no thank you', 'nah'],
};
/** The line the fixed patterns in talk.ts understand, for the kinds they already answer. */
export const CANON: Partial<Record<Act, string>> = { thanks: 'thanks', greet: 'hello', how: 'how are you', bye: 'bye', joke: 'tell me a joke', praise: 'good job', who: 'who are you', sorry: 'sorry', bored: 'bored', frust: 'ugh' };

const words = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
const grams = (s: string) => { const x = ` ${words(s).join(' ')} `, out = new Set<string>(); for (let i = 0; i + 3 <= x.length; i++) out.add(x.slice(i, i + 3)); return out; };
const dice = <T,>(a: Set<T>, b: Set<T>) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return (2 * n) / (a.size + b.size); };

/* the examples, read once */
const READY = (Object.entries(EXAMPLES) as [Act, string[]][]).flatMap(([act, xs]) => xs.map(x => ({ act, w: new Set(words(x)), g: grams(x) })));
/* words that say what a message is about: its words count more than "the", "a", "that" */
const LIGHT = new Set('a an the is it that this i you me my your to of so very just please mate bro buddy now then oh hmm um well'.split(' '));

/** The kind of a short message and how sure (0 to 1), or null when it is not near enough to any. */
export function intentOf(text: string, near = 0.72): { act: Act; score: number } | null {
  const ws = words(text);
  if (!ws.length || ws.length > 8 || /\d/.test(text)) return null;
  const w = new Set(ws), g = grams(text), heavy = new Set(ws.filter(x => !LIGHT.has(x)));
  let best: { act: Act; score: number } | null = null;
  for (const e of READY) {
    const eh = new Set([...e.w].filter(x => !LIGHT.has(x)));
    const score = 0.45 * dice(w, e.w) + 0.2 * dice(heavy.size ? heavy : w, eh.size ? eh : e.w) + 0.35 * dice(g, e.g);
    if (!best || score > best.score) best = { act: e.act, score };
  }
  return best && best.score >= near ? best : null;
}

/** "thanks! now what's the total?": the thanks, and the question after it to answer. */
export function thanksFirst(text: string): { rest: string } | null {
  const m = /^\s*(?:thanks?(?: you)?(?: so much| a lot)?|thx|ty|cheers|appreciate it|great|perfect|nice|awesome|cool)(?:\s+for\s+(?:that|this|it|the help|everything|your help))?\s*[,.!;:–—-]+\s*(?:now|and|also|next|then|ok|so)?\s*[,]?\s*(.{4,})$/i.exec(text);
  return m ? { rest: m[1] } : null;
}
