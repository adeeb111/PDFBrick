// The text side of Read aloud (aloud.ts), kept apart so it can be tested without a window.

/** Sentences of a page, joined into pieces of a sensible length for one utterance. */
export function pieces(text: string): string[] {
  const flat = text.replace(/-\n(?=\w)/g, '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const out: string[] = [];
  for (const s of flat.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [flat]) {
    const t = s.trim(); if (!t) continue;
    if (out.length && out[out.length - 1].length + t.length < 220) out[out.length - 1] += ` ${t}`;
    else if (t.length <= 400) out.push(t);
    else for (let k = 0; k < t.length; k += 300) out.push(t.slice(k, k + 300));
  }
  return out;
}
