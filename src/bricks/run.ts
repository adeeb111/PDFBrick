// Runs a flow over a basket. Files are taken in a fixed order; each brick takes the items it understands (narrowed by
// "only" and "first") and passes the rest through. A file a brick fails on leaves the basket and goes to Review with
// the reason; the rest carry on. A "required" brick with nothing to do, or a "must pass" brick that fails, stops the
// run. The Stop button ends it after the current item: only what every brick has finished with is kept.
import { byName } from './kinds';
import { expand } from './flowfile';
import { brick, type BrickCtx } from './registry';
import { limitProblem, unnamed } from './limits';
import { LIMITS } from './safe';
import { plainWhy } from '../workflow/steps';
import { t } from '../i18n/i18n';
import { StopRun, type BrickStep, type Flow, type Item, type ModuleSource } from './types';

/** Signing comes last: anything that changes the file after it would break the signature. */
export const signedTooSoon = (steps: BrickStep[]) => { const i = steps.findIndex(s => s.brick === 'sign-cert'); return i >= 0 && i < steps.length - 1 ? t('Sign with certificate must be the last step: a step after it would break the signature') : undefined; };

export interface Review { files: string[]; why: string }
export interface RunResult {
  /** Items a brick made or changed: these are written out. */
  outputs: Item[];
  /** Items no brick touched (kept where they are, not copied). */
  untouched: Item[];
  /** Of those, the ones left for another run only because a brick takes at most so many files. */
  held: Item[];
  review: Review[];
  notes: string[];
  /** Why the run ended early, if it did. */
  stopped?: string;
  /** Ended by the Stop button: what is not done goes back, to be run again. */
  byYou?: boolean;
  /** What each brick saw, for the run view: items before and after it. */
  trace: { brick: string; before: number; after: number; took: number; nothing: boolean; beforeNames: string[]; afterNames: string[] }[];
  /** How long the bricks worked on each file, in milliseconds (work on several at once is shared out). */
  ms: Record<string, number>;
}
const names = (items: Item[]) => items.slice(0, 200).map(i => i.name);

type Like = Pick<Item, 'kind' | 'final'>;
const could = (s: BrickStep, it: Like) => { const b = brick(s.brick); return !it.final && !!b?.takes.includes(it.kind) && (!s.only?.length || s.only.includes(it.kind)); };
/** The files a brick takes from the basket. */
export const takes = <T extends Like>(s: BrickStep, items: T[]): T[] => { const ok = items.filter(it => could(s, it)); return s.first ? ok.slice(0, s.first) : ok; };

/** A brick's name, with the folded brick it is in. */
export const brickLabel = (s: BrickStep, from?: string) => { const b = brick(s.brick), l = b ? t(b.label) : s.brick; return from ? t('{brick} (in {folded})', { brick: l, folded: from }) : l; };
/** The files an item was made from. */
export const origin = (it: Item) => [...new Set(it.sources.map(s => s.file))];

export async function runFlow(flow: Flow, input: Item[], ctx: BrickCtx, modules: ModuleSource = () => undefined): Promise<RunResult> {
  const { steps, from } = expand(flow, modules);
  const start = new Set(input.map(i => i.id));
  const review: Review[] = [], notes: string[] = [], trace: RunResult['trace'] = [], ms: Record<string, number> = {}, t0 = Date.now();
  let basket: Item[] = [], at = 0, rest: Item[] = [];
  /** Asked between files, also by bricks that work on many at once: ends the run on Stop and at the time limit. */
  const check = () => {
    if (ctx.stop.now) throw new StopRun(t('stopped by you'), at, true);
    if (Date.now() - t0 > LIMITS.runMs) throw new StopRun(t('the run took longer than {n} hours, the limit', { n: LIMITS.runMs / 3_600_000 }), at);
  };
  const done = (stop?: StopRun): RunResult => {
    let outputs = basket.filter(i => !start.has(i.id));
    if (stop?.byYou) {
      /* half-done work is not a result: a file still waiting for a brick goes back, with everything made from it */
      const undone = new Set(basket.filter(i => rest.includes(i) || steps.slice(at + 1).some(s => could(s, i))).flatMap(origin));
      for (let n = -1; n !== outputs.length;) { n = outputs.length; outputs = outputs.filter(o => { const back = origin(o).some(f => undone.has(f)); if (back) origin(o).forEach(f => undone.add(f)); return !back; }); }
    }
    const untouched = basket.filter(i => start.has(i.id));
    return { outputs, untouched, held: untouched.filter(i => steps.some(s => s.first && could(s, i))), review, notes: [...notes, ...new Set(outputs.flatMap(o => o.losses))], stopped: stop?.message, byYou: stop?.byYou, trace, ms };
  };
  try {
    const soon = signedTooSoon(steps); if (soon) throw new StopRun(soon, 0);
    // limits first: a file too large, with too many pages or pixels, or unpacking too big goes to Review, named
    /* (by name, unless a step is to take them as they were put in) */
    for (const it of steps.some(s => s.params.order === 'as-is') ? input : [...input].sort(byName)) {
      check();
      let why = '';
      try { why = unnamed(it.name, await limitProblem(it)); } catch (e) { why = t('could not be read: {why}', { why: plainWhy(e) }); }
      if (why) review.push({ files: origin(it), why }); else basket.push(it);
    }
    for (let i = 0; i < steps.length; i++) {
      at = i; rest = [];
      const s = steps[i], b = brick(s.brick);
      const label = `${i + 1}. ${brickLabel(s, from[i])}`;
      if (!b) throw new StopRun(t('{brick}: this PDFBrick does not have that brick', { brick: label }), i);
      const before = basket.length, took = takes(s, basket);
      const was = names(basket);
      if (!took.length) {
        trace.push({ brick: label, before, after: before, took: 0, nothing: true, beforeNames: was, afterNames: was });
        if (s.required) throw new StopRun(t('{brick} found nothing to work on, and it is marked required', { brick: label }), i);
        notes.push(t('{brick}: nothing to do', { brick: label }));
        continue;
      }
      const groups = b.mode === 'each' ? took.map(x => [x]) : [took];
      rest = [...took];
      for (const g of groups) {
        check();
        let out: Item[];
        const rejected: { it: Item; why: string }[] = [], began = Date.now();
        ctx.reject = (it, why) => { rejected.push({ it, why }); };
        ctx.check = check;
        /* (a file that goes to Review on its own is named by the line it stands in: its reason does not name it again) */
        const alone = (it: Item, why: string) => { const from = origin(it); return from.length === 1 ? unnamed(from[0], why) || why : why; };
        try { out = await b.run(g, s.params, ctx); }
        catch (e) {
          if (e instanceof StopRun) throw e;
          const why = t('{brick}: {why}', { brick: label, why: plainWhy(e) });
          if (s.mustPass) throw new StopRun(why, i);
          /* files set aside with their own reason keep it */
          for (const x of rejected) review.push({ files: origin(x.it), why: t('{brick}: {why}', { brick: label, why: alone(x.it, x.why) }) });
          const other = g.filter(x => !rejected.some(r => r.it === x));
          if (other.length) review.push({ files: [...new Set(other.flatMap(origin))], why: other.length === 1 ? t('{brick}: {why}', { brick: label, why: alone(other[0], plainWhy(e)) }) : why });
          basket = basket.filter(x => !g.includes(x));
          rest = rest.filter(x => !g.includes(x));
          continue;
        }
        finally {
          ctx.reject = undefined; ctx.check = undefined;
          const files = [...new Set(g.flatMap(origin))], each = (Date.now() - began) / files.length;
          for (const f of files) ms[f] = (ms[f] ?? 0) + each;
        }
        for (const x of rejected) review.push({ files: origin(x.it), why: t('{brick}: {why}', { brick: label, why: alone(x.it, x.why) }) });
        if (s.mustPass && rejected.length) throw new StopRun(t('{brick}: {why}', { brick: label, why: rejected[0].why }), i);
        /* what was made from a rejected file goes with it, matched by the files it came from (a brick may return a copy);
           a result made from others too no longer names the rejected file as a source */
        if (rejected.length) {
          const bad = new Set(rejected.flatMap(x => origin(x.it)));
          out = out.filter(o => !rejected.some(x => x.it === o) && origin(o).some(f => !bad.has(f))).map(o => (origin(o).some(f => bad.has(f)) ? { ...o, sources: o.sources.filter(x => !bad.has(x.file)) } : o));
        }
        const here = basket.indexOf(g[0]);
        basket = [...basket.slice(0, here).filter(x => !g.includes(x)), ...out, ...basket.slice(here).filter(x => !g.includes(x))];
        rest = rest.filter(x => !g.includes(x));
      }
      trace.push({ brick: label, before, after: basket.length, took: took.length, nothing: false, beforeNames: was, afterNames: names(basket) });
    }
  } catch (e) {
    if (e instanceof StopRun) return done(e);
    throw e;
  }
  return done();
}
