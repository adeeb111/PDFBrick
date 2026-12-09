// What Ask learns from your files, by itself: the names that come back across them (a company, a person, a project),
// and the lines that are in nearly every file (a footer, a disclaimer). Counts, never conclusions: "seen in 6 files",
// with the files, never "so this means…".
//
// It is worked out from the files indexed now, only while the app is open, and kept for this session only: a file you
// delete takes what was learned from it away, and nothing is learned in the background. Boilerplate is never hidden:
// lines made only of it are listed after the others.

import { factsOf, sameName } from './ontology';
import type { Doc } from './find';

export interface Learned {
  files: number;
  /** names seen in more than one file, most files first */
  names: { name: string; files: { path: string; name: string }[] }[];
  /** lines in nearly every file (at least 3, and half of them) */
  repeated: { line: string; files: number }[];
}

const SENT = /(?<=[.!?])\s+|\n+/;
const key = (s: string) => s.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
let last: { sig: string; out: Learned } | null = null;

/** What the files indexed now teach (worked out once per set of files: the same files give it back at once). */
export function learnedFrom(docs: Doc[]): Learned {
  const own = docs.filter(d => !d.path.startsWith('pack:') && !d.path.startsWith('pin:')).slice(0, 5000);
  let h = 0x811c9dc5;
  for (const d of own) { const s = `${d.path}\u0000${d.modified ?? ''}\u0000${d.rev ?? ''}|`; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); }
  const sig = `${own.length}:${h >>> 0}`;
  if (last?.sig === sig) return last.out;
  const names = new Map<string, { name: string; files: Map<string, string> }>();
  const lines = new Map<string, { line: string; files: Set<string> }>();
  for (const d of own) {
    try {
      for (const p of factsOf(d).parties) {
        const k = sameName(p);
        if (k.length < 3) continue;
        const e = names.get(k) ?? { name: p, files: new Map() };
        e.files.set(d.path, d.name); names.set(k, e);
      }
    } catch { /* a file that cannot be read for its facts teaches nothing */ }
    /* (the first 200 sentences of a file are enough to find its footer and its disclaimer) */
    let n = 0;
    for (const u of d.units) for (const s of u.text.split(SENT)) {
      if (++n > 200) break;
      const t = s.trim();
      if (t.length < 25 || t.length > 300) continue;
      const k = key(t);
      const e = lines.get(k) ?? { line: t, files: new Set() };
      e.files.add(d.path); lines.set(k, e);
    }
  }
  const out: Learned = {
    files: own.length,
    names: [...names.values()].filter(e => e.files.size >= 2).sort((a, b) => b.files.size - a.files.size).slice(0, 50)
      .map(e => ({ name: e.name, files: [...e.files].map(([path, name]) => ({ path, name })) })),
    repeated: own.length >= 3 ? [...lines.values()].filter(e => e.files.size >= 3 && e.files.size >= own.length * 0.5).sort((a, b) => b.files.size - a.files.size).slice(0, 50)
      .map(e => ({ line: e.line, files: e.files.size })) : [],
  };
  last = { sig, out };
  return out;
}

/** A passage made only of lines that are in nearly every file (a footer, a disclaimer). */
export function boilerplate(text: string, l: Learned): boolean {
  if (!l.repeated.length) return false;
  const keys = new Set(l.repeated.map(r => key(r.line)));
  const ss = text.split(SENT).map(s => s.trim()).filter(s => s.length >= 25);
  return ss.length > 0 && ss.every(s => keys.has(key(s)));
}

/** "What have you learned from my files?" */
export const ASKS_LEARNED = /^\s*what (?:have you|did you) (?:learn(?:ed|t)?|pick(?:ed)? up|notice(?:d)?)(?: from| about| in)? (?:my |the )?(?:files|documents|folders|pc|computer)?\s*\??$|^\s*what do you know from my (?:files|documents)\s*\??$/i;
