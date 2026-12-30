// A pattern a person typed (a regex) can take for ever on one line of text ("(a+)+$"), and nothing can stop it once it
// runs on the window's own thread. So it runs in a worker, which is ended when its time is up.

/** Where a pattern matches in one text: each match's place and length (empty matches are left out). */
export type Found = [at: number, len: number][];
/** The matches in each text, at most `most` in one text. */
export function matchesIn(re: RegExp, texts: string[], most: number): Found[] {
  return texts.map(s => { const out: Found = []; for (const m of s.matchAll(re)) { if (!m[0]) continue; out.push([m.index ?? 0, m[0].length]); if (out.length >= most) break; } return out; });
}

export class TooSlow extends Error {}
/** One search's pattern, asked text after text; `end` lets its worker go. */
export class PatternRun {
  private worker: Worker | null = null; private seq = 0;
  constructor(private re: RegExp) {}
  /** The matches in these texts; throws TooSlow when they take longer than `ms`. */
  find(texts: string[], most: number, ms: number): Promise<Found[]> {
    const here = () => matchesIn(this.re, texts, most);
    if (typeof Worker === 'undefined') return Promise.resolve().then(here);
    return new Promise((res, rej) => {
      let w: Worker;
      try { w = this.worker ??= new Worker(new URL('./pattern.worker.ts', import.meta.url), { type: 'module' }); } catch { res(here()); return; }
      const id = ++this.seq, timer = setTimeout(() => { this.end(); rej(new TooSlow('too slow')); }, Math.max(1, ms));
      w.onmessage = (e: MessageEvent<{ id: number; found: Found[] }>) => { if (e.data.id !== id) return; clearTimeout(timer); res(e.data.found); };
      w.onerror = w.onmessageerror = () => { clearTimeout(timer); this.end(); rej(new Error('the pattern could not be run')); };
      w.postMessage({ id, source: this.re.source, flags: this.re.flags, texts, most });
    });
  }
  end() { this.worker?.terminate(); this.worker = null; }
}
