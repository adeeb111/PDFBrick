// Runs a flow over a basket. Files are taken in a fixed order; each brick takes the items it understands (narrowed by
// "only" and "first") and passes the rest through. A file a brick fails on leaves the basket and goes to Review with
// the reason; the rest carry on. A "required" brick with nothing to do, or a "must pass" brick that fails, stops the
// run. The Stop button ends it after the current item.
import { byName } from './kinds';
import { expand } from './flowfile';
import { brick, type BrickCtx } from './registry';
import { StopRun, type BrickStep, type Flow, type Item, type ModuleSource } from './types';

export interface Review { files: string[]; why: string }
export interface RunResult {
  /** Items a brick made or changed: these are written out. */
  outputs: Item[];
  /** Items no brick touched (kept where they are, not copied). */
  untouched: Item[];
  review: Review[];
  notes: string[];
  /** Why the run ended early, if it did. */
  stopped?: string;
  /** What each brick saw, for the run view: items before and after it. */
  trace: { brick: string; before: number; after: number; took: number; nothing: boolean }[];
}

export const takes = (s: BrickStep, items: Item[]) => {
  const b = brick(s.brick)!;
  const ok = items.filter(it => b.takes.includes(it.kind) && (!s.only || s.only.includes(it.kind)));
  return s.first ? ok.slice(0, s.first) : ok;
};

const origin = (it: Item) => [...new Set(it.sources.map(s => s.file))];

export async function runFlow(flow: Flow, input: Item[], ctx: BrickCtx, modules: ModuleSource = () => undefined): Promise<RunResult> {
  const { steps, from } = expand(flow, modules);
  const start = new Set(input.map(i => i.id));
  let basket = [...input].sort(byName);
  const review: Review[] = [], notes: string[] = [], trace: RunResult['trace'] = [];
  const done = (stopped?: string): RunResult => ({ outputs: basket.filter(i => !start.has(i.id)), untouched: basket.filter(i => start.has(i.id)), review, notes, stopped, trace });
  try {
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], b = brick(s.brick);
      const label = `${i + 1}. ${b?.label ?? s.brick}${from[i] ? ` (in ${from[i]})` : ''}`;
      if (!b) throw new StopRun(`${label}: this PDFBrick does not have that brick`, i);
      const before = basket.length, took = takes(s, basket);
      if (!took.length) {
        trace.push({ brick: label, before, after: before, took: 0, nothing: true });
        if (s.required) throw new StopRun(`${label} found nothing to work on, and it is marked required`, i);
        notes.push(`${label}: nothing to do`);
        continue;
      }
      const mode = s.mode ?? (b.mode === 'both' ? 'each' : b.mode);
      const groups = mode === 'each' ? took.map(t => [t]) : [took];
      for (const g of groups) {
        if (ctx.stop.now) throw new StopRun('stopped by you', i);
        let out: Item[];
        try { out = await b.run(g, s.params, ctx); }
        catch (e) {
          const why = `${label}: ${(e as Error)?.message ?? e}`;
          if (s.mustPass) throw new StopRun(why, i);
          review.push({ files: [...new Set(g.flatMap(origin))], why });
          basket = basket.filter(x => !g.includes(x));
          continue;
        }
        const at = basket.indexOf(g[0]);
        basket = [...basket.slice(0, at).filter(x => !g.includes(x)), ...out, ...basket.slice(at).filter(x => !g.includes(x))];
      }
      trace.push({ brick: label, before, after: basket.length, took: took.length, nothing: false });
    }
  } catch (e) {
    if (e instanceof StopRun) return done(e.message);
    throw e;
  }
  return done();
}
