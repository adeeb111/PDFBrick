// A message that corrects the plan just shown: "no, without the page numbers", "no, pages 2-3", "change it to FINAL",
// "not that, rotate it", "the lease instead", or only "no". The plan is changed as said, or it is called off: a plan the
// person has just turned down is never left with a Run button (chat-ui.ts marks it).
import type { WorkStep } from '../workflow/steps';
import type { OpenFile } from './plan-files';
import { permissionsSaid, unreadIn } from './coverage';

/** What a correction comes to: the steps now and what of it was not read, or a line to say when nothing is left to run. */
export type Corrected = { steps: WorkStep[]; rest: string; questions: string[]; fixed: [string, string][] } | { say: string };

export const CALLED_OFF = 'That plan is called off. Nothing was run.';
export const NOT_CHANGED = 'I did not understand that change, so the plan above is called off. Say the whole request again.';
const BARE = /^\W*(?:no|nope|nah|no\s+thanks?|stop(?:\s+(?:it|that))?|cancel(?:\s+(?:it|that))?|undo(?:\s+(?:it|that))?|never\s*mind|forget\s+(?:it|that)|not\s+(?:that|this)(?:\s+one)?|scrap\s+(?:it|that)|scratch\s+that|do\s*n['’]?t(?:\s+do\s+(?:it|that))?|do\s+not(?:\s+do\s+(?:it|that))?|wrong|that['’]?s\s+(?:wrong|not\s+(?:it|right|what\s+i\s+(?:want|meant|asked)(?:ed)?)))\W*$/i;
const LEAD = /^\W*(?:no|nope|nah|wait|sorry|oops|actually|hmm|well|(?:no\s+)?i\s+(?:meant|mean|said)|wrong)\b[\s,.:;!-]*/i;
const ANEW = /^\W*(?:not\s+(?:that|this)(?:\s+one)?|scrap\s+that|scratch\s+that|forget\s+that|undo\s+that|cancel\s+that|never\s*mind(?:\s+that)?|instead|rather|(?:only|just)(?=\s+(?!the\s+first|the\s+last|pages?|page|keep)))\b[\s,.:;!-]*/i;
const QUESTION = /^\W*(?:what|when|where|who|whose|which|why|how|is|are|was|were|does|did)\b|\?\s*$/i;
const HUE = 'red|blue|green|black|gr[ae]y|orange|yellow|purple';

/** The plan's steps after `text`, when it corrects them; null when it is a message of its own. */
export async function correct(text: string, last: WorkStep[], open: OpenFile[], kinds?: Record<string, number>): Promise<Corrected | null> {
  if (BARE.test(text)) return { say: CALLED_OFF };
  const { understand } = await import('./understand'), { whereNamed, blankSaid } = await import('./plan-files');
  let t = text.trim(), lead = false, anew = false;
  for (let i = 0; i < 4; i++) {
    const m = LEAD.exec(t) ?? ANEW.exec(t); if (!m || !m[0]) break;
    if (LEAD.exec(t) === null) anew = true;
    lead = true; t = t.slice(m[0].length);
  }
  if (!t.trim()) return { say: CALLED_OFF };
  if (QUESTION.test(t)) return null;
  const late = /[\s,]+(?:instead|rather)\W*$/i.test(t), body = t.replace(/[\s,]+(?:instead|rather|please)\W*$/i, '').replace(/[.!]+$/, '').trim();
  const steps = structuredClone(last), at = (id: string) => steps.find(s => s.step === id), done = (questions: string[] = []): Corrected => ({ steps, rest: '', questions, fixed: [] });
  const mark = at('watermark') ?? at('stamp');
  /* the colour, the words */
  const hue = new RegExp(`^(?:(?:make|turn|change)\\s+(?:it|that|the\\s+watermark)\\s+(?:to\\s+)?|in\\s+)?(${HUE})$`, 'i').exec(body);
  if (hue && at('watermark')) { const u = await understand(`watermark in ${hue[1]}`); at('watermark')!.params.color = u.steps[0].params.color; return done(); }
  const say = /^(?:(?:change|set|switch)\s+(?:it|that|the\s+(?:watermark|stamp|text|words?))\s+(?:to|into)(?:\s+say)?|(?:make|let|have)\s+(?:it|that|the\s+(?:watermark|stamp|text))\s+(?:say|read)|it\s+should\s+(?:say|read|be)|with\s+the\s+words?)\s+["“']?([^"”]{1,80}?)["”']?$/i.exec(body);
  if (say && mark) {
    const words = say[1].trim(), u = await understand(words, { kinds: kinds as never });
    if (/^["“']/.test(say[0].slice(say[0].length - words.length - 1)) || !u.steps.some(s => s.step !== 'stamp')) { if (mark.step === 'watermark') mark.params.text = words.toUpperCase(); else mark.params.word = words[0].toUpperCase() + words.slice(1); return done(); }
  }
  /* which way, which pages, where the numbers go */
  const way = /^(?:(?:rotate|turn)\s+(?:it|them|that)\s+)?(?:(?:to\s+the|by|make\s+it)\s+)?(left|right|(?:counter-?|anti-?)?clockwise|180|90|270|upside\s+down)(?:\s+degrees?)?$/i.exec(body);
  if (way && at('rotate')) { at('rotate')!.params.by = /^(?:left|counter|anti|270)/i.test(way[1]) ? 270 : /^(?:180|upside)/i.test(way[1]) ? 180 : 90; return done(); }
  if (at('pages') && /^(?:only\s+|just\s+|keep\s+(?:only\s+)?|to\s+)?(?:the\s+)?(?:pages?\b|first\b|last\b|\d)/i.test(body)) {
    const u = await understand(`keep ${/^(?:only\s+|just\s+|keep\s+|to\s+)?\d/i.test(body) ? `pages ${body.replace(/^\D+/, '')}` : body.replace(/^(?:only|just|keep(?:\s+only)?|to)\s+/i, '')}`);
    if (u.steps.length === 1 && u.steps[0].step === 'pages' && !unreadIn(u.rest).words.length) { at('pages')!.params.which = u.steps[0].params.which; return done(); }
  }
  if (at('numbers') && !at('watermark') && /^(?:(?:put|move)\s+(?:it|them)\s+)?(?:at|on|in|to|start\w*|from|top|bottom)\b/i.test(body)) {
    const u = await understand(`add page numbers ${body.replace(/^(?:put|move)\s+(?:it|them)\s+/i, '')}`), s = u.steps[0];
    if (u.steps.length === 1 && s.step === 'numbers' && !unreadIn(u.rest).words.length) { const now = at('numbers')!; if (/\b(?:top|bottom|left|right)\b/i.test(body)) now.params.pos = s.params.pos; if (/\bstart|\bfrom\b/i.test(body)) now.params.start = s.params.start; return done(u.questions); }
  }
  /* "allow printing but no copying", said of the password just asked for */
  const told = at('protect') ? permissionsSaid(body) : null;
  if (told) {
    let left = body.toLowerCase().replace(/[‘’]/g, "'"); for (const s of told.said) left = left.replace(s, ' ');
    if (!unreadIn(left.replace(/\b(?:but|only)\b/g, ' ')).words.length && !(await understand(left)).steps.length) { for (const k of ['print', 'copy', 'edit'] as const) if (told[k] !== undefined) at('protect')!.params[k] = told[k]; return done(); }
  }
  /* the same for another file */
  const files = whereNamed(body, open);
  if (files.length && (lead || late || /^(?:use|for|with|on|do|take)\b/i.test(body))) {
    const left = unreadIn(blankSaid(body, files).replace(/\b(?:use|for|with|on|do|take|same|only)\b/gi, m => '|'.repeat(m.length)));
    if (!left.words.length && !(await understand(body)).steps.length) return done();
  }
  if (!lead) return null;
  const u = await understand(t, { kinds: kinds as never, ...(anew ? {} : { last }) });
  if (u.somePages === 'change') return { say: u.questions[0] };
  if (!u.steps.length || (u.followUp && JSON.stringify(u.steps) === JSON.stringify(last))) return { say: NOT_CHANGED };
  return { steps: u.steps, rest: u.rest, questions: u.questions, fixed: u.fixed.map(f => [f.said, f.word]) };
}
/** True when the message turns down or changes the plan before it, whatever comes of it. */
export const turnsDown = (text: string) => BARE.test(text) || LEAD.test(text) || ANEW.test(text) || /\binstead\W*$/i.test(text);
