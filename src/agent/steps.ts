// "Explain…", "walk me through…", "how does … work": the answer one step at a time, the way a good teacher gives it:
// one idea a step, in the order the source gives them, shown one by one (Next, or "next"), every step still from the
// file it came from. A numbered or bulleted list in the source is its steps; otherwise its sentences, short ones joined
// to the next so no step is a fragment. The words are the source's own: nothing is added.

/** A request to have something explained: answered step by step. */
export const wantsSteps = (q: string) =>
  /^\s*(?:please\s+|can you\s+|could you\s+)?(?:explain|walk me through|teach me|break (?:it |this )?down|help me understand|show me how|how (?:does|do|did|can|should|would)\b(?!\s+(?:much|many|long|often|far)\b)|how to\b|what are the steps|step by step)/i.test(q)
  && !/^\s*how (?:are|r) (?:you|u)\b/i.test(q);

/** The question inside a request to explain: "explain how to merge PDFs" asks "how to merge PDFs" (the asking words are
 *  not words to look for). */
export const withoutLead = (q: string) => q.replace(/^\s*(?:please\s+|can you\s+|could you\s+)?(?:explain|walk me through|teach me|break (?:it |this )?down|help me understand)(?:\s+(?:to me|for me))?[\s,:]*/i, '').trim() || q;

/** "next", "go on", "continue": the next step of the explanation on screen. */
export const asksNext = (q: string) => /^\s*(?:next|next step|go on|continue|and then\??|then what\??|ok,? next|keep going|more)\s*[.!?]*\s*$/i.test(q);

/** The steps of a text: its list items when it has them, else its sentences (a short one joined to the next), at most
 *  `max`; null when there is only one step (then it is just the answer). */
export function stepsOf(text: string, max = 8): string[] | null {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const listed = lines.filter(l => /^(?:\d{1,2}[.)]|[-•*·]|step \d+[:.])\s+/i.test(l));
  let steps = listed.length >= 2 ? listed.map(l => l.replace(/^(?:\d{1,2}[.)]|[-•*·]|step \d+[:.])\s+/i, '')) : [];
  if (!steps.length) {
    /* (a "short: line" run, as the app's own Learn cards are written, is one step each) */
    const colon = text.split(/(?<=[.!?])\s+(?=[A-Z][\w ]{2,30}:\s)/);
    const sents = colon.length >= 3 ? colon : text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/);
    for (const s of sents.map(x => x.trim()).filter(Boolean)) {
      const last = steps[steps.length - 1];
      if (last && (last.split(/\s+/).length < 7 || s.split(/\s+/).length < 5)) steps[steps.length - 1] = `${last} ${s}`;
      else steps.push(s);
    }
  }
  steps = steps.filter(s => /\p{L}/u.test(s));
  if (steps.length < 2) return null;
  /* (more than `max`: the rest joined into the last step, so nothing is dropped) */
  return steps.length > max ? [...steps.slice(0, max - 1), steps.slice(max - 1).join(' ')] : steps;
}
