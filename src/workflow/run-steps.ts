// A workflow run on files already in memory, for the Terminal (flow) and pdfbrick flow FILE.flow.json: the same engine
// as Studio (bricks/run.ts), with each result and each failure told by the file's place in the list given.
import { renderer } from '../app/state';
import { stepWhy, said, type Workflow } from './steps';
import { t, tn } from '../i18n/i18n';

/** A result of the steps. from: the inputs it came from (their places in the list given): one, or all of a merge. */
export interface Made { name: string; bytes: Uint8Array; from: number[] }

/** Returns the results, without saving them anywhere (the caller decides). Each input that cannot go through is named in
 *  `failed` with why, by its place in the list (two files of one name from two folders are two entries), never just left
 *  out: a merge with a file missing does not happen at all. */
export async function runSteps(f: Workflow, inputs: { name: string; bytes: Uint8Array }[], log: (s: string) => void, failed = new Map<number, string>()): Promise<Made[]> {
  const fail = (k: number, why: string) => { if (!failed.has(k)) failed.set(k, why); };
  // a workflow with every step removed would only copy the files: it is refused, each file told why
  if (!f.steps.length) { log(t('This workflow has no steps. Add one in Workflow Studio, then run it again.')); inputs.forEach((_, k) => fail(k, t('the workflow has no steps'))); return []; }
  const [{ runFlow }, { itemsFrom }, { studioFlow, moduleSource }, { brick }] = await Promise.all([import('../bricks/run'), import('../bricks/builders'), import('../bricks/studio-flow'), import('../bricks/registry')]);
  const flow = studioFlow(f);
  // a workflow of PDF steps only (1.0's kind): every file becomes a PDF first
  if (flow.steps.every(s => 'brick' in s && (brick(s.brick)?.takes.every(k => k === 'pdf') ?? false))) flow.steps.unshift({ brick: 'topdf', params: {} });
  const items = itemsFrom(inputs.map(x => ({ name: x.name, size: x.bytes.length, read: async () => x.bytes, head: x.bytes.subarray(0, 8) })));
  const place = new Map(items.map((it, k) => [it.sources[0].file, k]));
  let seq = 0;
  const r = await runFlow(flow, items, { log, renderer, flowId: f.id, stop: { now: false }, id: () => `s${seq++}` }, moduleSource);
  r.notes.forEach(log);
  for (const x of r.review) for (const n of x.files) { const why = stepWhy(new Error(x.why), t('the workflow')); log(said(n, why)); fail(place.get(n)!, why); }
  for (const u of r.untouched) fail(place.get(u.sources[0].file)!, t('no brick in this flow works on this kind of file'));
  if (r.stopped) { log(t('Stopped: {why}', { why: r.stopped })); inputs.forEach((_, k) => fail(k, r.stopped!)); return []; }
  // a merge with a file missing would look complete: it is not made, and the files that stopped are named
  if (failed.size && f.steps.some(s => s.step === 'merge' || s.step === 'combine')) {
    const names = [...failed.keys()].map(k => inputs[k].name), list = names.slice(0, 5).join(', ');
    log(names.length > 5 ? t('Not merged: {names} and {more} more did not get this far. Fix them or leave them out, then run again.', { names: list, more: names.length - 5 })
      : tn(names.length, 'Not merged: {names} did not get this far. Fix it or leave it out, then run again.', 'Not merged: {names} did not get this far. Fix them or leave them out, then run again.', { names: list }));
    return [];
  }
  const out: Made[] = [];
  for (const o of r.outputs) out.push({ name: o.name, bytes: await o.read(), from: [...new Set(o.sources.map(s => place.get(s.file)!))] });
  return out;
}
