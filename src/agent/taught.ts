/* Phase 1 of the Ask review (backlog/ask-architecture-review.md): what Ask says about itself, answers you taught it,
   and not asking for the same thing twice.
   - "what's it doing", "what is this", "what am I using": the app's own description, before any search.
   - "When I ask that, say …": an answer, kept as yours (never mixed with what your files say), shown in Memory, used
     only after the app's own knowledge and the safety checks, and only for the question taught or a close rewording.
     An answer that names the app ("say PDFBrick") is answered with the app's own description, not a search for it.
   - A question asked again with nothing found: said once how to teach it, instead of the same "not found". */
import { read, store } from './memory';

export interface Taught { q: string; a: string; at: number }

export const SELF = 'You\'re in PDFBrick, an offline editor for PDFs and Office files (Write, Sheets, Slides), with Draw, Data and its PDF tools. I\'m Ask: I find things in your files and answer with the file and page.';
export const TEACH_HINT = 'I still can\'t answer that. To teach me, say: when I ask that, say … (your answer).';
export const TAUGHT_WHICH = 'Which question? Say: when I ask "…", say … (your answer).';
export const TAUGHT_SECRET = 'I don\'t keep numbers, emails or passwords in a taught answer. Say it without them.';
export const TAUGHT_FULL = 'Your taught answers are full. Remove some in Memory first.';
const MAX = 100;

/* a question about the app itself, not about a file (when a file is attached or named, "what is this" is about it) */
const SELF_Q = /^\W*(?:(?:hey|hi|ok|so|um+|and)\W+)*(?:what(?:'s|s| is| does)\s+(?:this|it|this app|the app|this thing|this program)(?:\s+(?:doing|do|for|about|actually|exactly|even))*|what\s+(?:app|program)\s+is\s+(?:this|it)|what\s+am\s+i\s+(?:using|looking at|in)|what\s+is\s+going\s+on(?:\s+here)?|where\s+am\s+i)\W*$/i;
export const selfQuestion = (text: string, attached: number) => !attached && SELF_Q.test(text.trim().replace(/[’`]/g, '\''));

const FILLER = new Set(['the', 'a', 'an', 'um', 'umm', 'ok', 'okay', 'hey', 'hi', 'please', 'so', 'actually', 'just', 'like']);
const words = (s: string) => s.toLowerCase().replace(/[’`]/g, '\'').replace(/\bwhat's\b/g, 'what is').replace(/\bit's\b/g, 'it is').replace(/n't\b/g, ' not').match(/[\p{L}\p{N}]+/gu)?.filter(w => !FILLER.has(w)) ?? [];
/** The same question, worded nearly the same: at least 80% of the words in common. */
export function sameQuestion(a: string, b: string): boolean {
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return false;
  let both = 0; for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.8;
}

const TEACH = /^\s*(?:when(?:ever)?|if)\s+i\s+(?:ask|say|type)\s+(?:you\s+)?(.+?)\s*,?\s+(?:then\s+)?(?:you\s+)?(?:should\s+)?(?:say|answer|reply|respond|tell me|provide|give(?: me)?|show(?: me)?)\b\s*(?:with\s+)?:?\s*(.+?)\s*$/i;
const unq = (s: string) => s.trim().replace(/^["“'‘]+|["”'’.!]+$/g, '').trim();
/** "When I ask that, say PDFBrick" (that: the question before), "if I ask "who made this", say Adeeb". */
export function answerTeaching(text: string, prev?: string): { q: string; a: string } | { which: true } | null {
  const m = TEACH.exec(text);
  if (!m) return null;
  const a = unq(m[2]);
  let q = unq(m[1]);
  if (/^(?:that|this|it|that question|this question|the same)$/i.test(q)) q = prev?.trim() ?? '';
  if (!q || !a) return { which: true };
  return { q: q.slice(0, 200), a: a.slice(0, 600) };
}

export const taughtAnswers = (): Taught[] => read<Taught>('answers');
/** Keeps it (replacing an answer for the same question). False when the answers are full. */
export function keepAnswer(q: string, a: string): boolean {
  const l = taughtAnswers().filter(x => !sameQuestion(x.q, q));
  l.push({ q, a, at: Date.now() });
  return l.length <= MAX && store('answers', l);
}
export function forgetAnswer(q: string) { store('answers', taughtAnswers().filter(x => x.q !== q)); }
export const taughtFor = (text: string): Taught | null => taughtAnswers().find(x => sameQuestion(x.q, text)) ?? null;
/** "say PDFBrick", "tell me about this app": an answer that is the app itself, said from its own description. */
export const namesApp = (a: string) => /^(?:about\s+)?(?:pdf\s?brick|this app|the app|the program)(?:\s+app)?$/i.test(unq(a)) || /^(?:explain|describe|tell (?:me )?about)\s+(?:pdf\s?brick|this app|the app)$/i.test(unq(a));

/* the questions this session that found nothing; asked again, the reply says how to teach it (once) */
const NONE = 'pdfbrick.ask.unanswered';
export function againUnanswered(text: string): boolean {
  let l: { q: string; hinted?: boolean }[] = [];
  try { l = JSON.parse(sessionStorage.getItem(NONE) ?? '[]'); } catch { /* none kept */ }
  const hit = l.find(x => sameQuestion(x.q, text));
  if (hit) { if (hit.hinted) return false; hit.hinted = true; } else l = [...l.slice(-9), { q: text.slice(0, 200) }];
  try { sessionStorage.setItem(NONE, JSON.stringify(l)); } catch { /* not kept */ }
  return !!hit;
}
