// Running a workflow from Workflow Studio: on files chosen or open here (results are downloaded, or opened), or on a
// folder (the same runner as watched folders and the command line), and the dry run of either.
import { controller, renderer, state, refresh } from '../app/state';
import { toast, download, readFiles, openPicker } from '../app/dom';
import { askForm } from '../app/form';
import { sessionPasswords, sessionSigners, signFields, takeSigner, type Workflow } from './steps';
import { runFlow } from '../bricks/run';
import { checkAgain, dryRun, type DryRun } from '../bricks/dryrun';
import { appProbe } from '../bricks/probe';
import { itemsFrom } from '../bricks/builders';
import { studioFlow, moduleSource } from '../bricks/studio-flow';
import { batchLine, batchOf, fileOf, runPanel, verdict } from './bricks-ui';
import { logRun, logFolder } from './runlog';
import { during } from './active';
import * as W from './watch';
import { parkSheet, showTabOf } from '../app/sheet-tabs';
import { t, tn } from '../i18n/i18n';
import { may, refused as notAllowed, rightsOf, type What } from '../core/rights';

export interface Input { name: string; bytes: Uint8Array; /** the file open here it came from: read again for Run them again */ doc?: string }
export interface Dirs { inDir: string; outDir: string }
/** What Run them again works on. */
export type Again = { files: Input[] } | Dirs;
export interface Screen { log(s: string): void; panel(html: string): void; stop: { now: boolean } }
/** A dry run and what it was of: its hashes say which files changed since. */
export interface Checked { dry: DryRun; inDir?: string }

export function pick(accept = ''): Promise<Input[]> {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accept;
    i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
    openPicker(i);
  });
}
export const openInputs = (): Input[] => controller.list().map(d => ({ name: d.name, bytes: controller.current(d.id).bytes, doc: d.id }));
const asItems = (inputs: Input[], id: string) => itemsFrom(inputs.map(x => ({ name: x.name, size: x.bytes.length, read: async () => x.bytes, head: x.bytes.subarray(0, 8) })), id);

/** Run by hand: what a step needs and is never saved (a password, a certificate) is asked for now when it was not given
 *  since PDFBrick started. True when nothing is missing. */
async function ready(f: Workflow, s: Pick<Screen, 'log'>): Promise<boolean> {
  if (!await password(f)) { s.log(t('Not run: the Add password step needs a password.')); return false; }
  if (!await signer(f)) { s.log(t('Not run: the Sign with certificate step needs your certificate.')); return false; }
  return true;
}
async function signer(f: Workflow): Promise<boolean> {
  if (!f.steps.some(s => s.step === 'sign-cert') || sessionSigners.get(f.id)) return true;
  /* (the file chosen stays chosen when only the password was wrong) */
  for (let said = '', file = ''; ;) {
    const v = await askForm(t('{name}: your certificate', { name: f.name }), signFields(f.id, file), t('Run'), said);
    if (!v) return false;
    file = String(v._p12 ?? '');
    try { await takeSigner(f.id, v); } catch (e) { said = `${(e as Error).message}.`; continue; }
    if (sessionSigners.get(f.id)) return true;
    said = t('Choose your certificate file.');
  }
}
async function password(f: Workflow): Promise<boolean> {
  if (!f.steps.some(s => s.step === 'protect') || sessionPasswords.get(f.id)) return true;
  const v = await askForm(t('{name}: password', { name: f.name }), [{ k: 'text', id: 'pw', label: t('Password to open the results'), value: '', password: true }, { k: 'note', text: t('Kept only until PDFBrick closes; never saved with the workflow.') }], t('Run'));
  if (v?.pw) sessionPasswords.set(f.id, String(v.pw));
  return !!v?.pw;
}

/** Runs the workflow on the files. Returns the ones not done (for Run them again), or null when it did not start. */
export async function runOnFiles(f: Workflow, inputs: Input[], s: Screen, openRes: boolean, last: Checked | null): Promise<Again | null> {
  if (!await ready(f, s)) return null;
  const started = Date.now(), run = `by-hand-${started.toString(36)}`, flow = studioFlow(f);
  // a file open here is run as it is now
  inputs = inputs.map(x => (x.doc && controller.list().some(d => d.id === x.doc) ? { ...x, bytes: controller.current(x.doc).bytes } : x));
  /* (a workflow makes other files out of it) */
  inputs = inputs.filter(x => {
    const no = x.doc && (['copy', 'edit'] as What[]).find(w => !may(x.doc!, w));
    if (no) { const why = `${x.name}: ${notAllowed(no, rightsOf(x.doc!))}`; s.log(why); toast(why, 'bad'); }
    return !no;
  });
  if (!inputs.length) return null;
  s.log(tn(inputs.length, '— {name}: {n} file —', '— {name}: {n} files —', { name: f.name }));
  let items = asItems(inputs, 'i');
  const label = items.map(it => it.sources[0].file), refused: { files: string[]; why: string }[] = [];
  // a file changed since the dry run is checked again; one that can no longer be read is not run
  if (last && !last.inDir) {
    const { hash } = await import('../bricks/safe');
    for (const [k, it] of items.entries()) {
      const was = last.dry.hashes[label[k]];
      if (!was || was === await hash(inputs[k].bytes)) continue;
      const c = await checkAgain(it, appProbe, flow, moduleSource);
      s.log(t('{name}: changed since the dry run; checked again: {result}', { name: label[k], result: c.mark === 'full' ? t('reads fully') : c.why.join('; ') }));
      if (c.mark === 'none') refused.push({ files: [label[k]], why: c.why.join('; ') });
    }
    items = items.filter(it => !refused.some(x => x.files.includes(it.sources[0].file)));
  }
  let seq = 0;
  const r = await during(f.name, s.stop, () => runFlow(flow, items, { log: s.log, renderer, flowId: f.id, stop: s.stop, id: () => `s${seq++}` }, moduleSource));
  r.review.unshift(...refused);
  r.notes.forEach(s.log);
  r.review.forEach(v => s.log(t('Not done: {files}: {why}', { files: v.files.join(', '), why: v.why })));
  const bad = new Map(r.review.flatMap(v => v.files.map(n => [n, v.why] as const)));
  const none = (r.stopped && !r.byYou) || (f.allOrNothing && (bad.size || r.byYou));
  if (none && !r.stopped) s.log(t('Nothing written: a file failed, and this workflow is all or nothing.'));
  const outputs = none ? [] : r.outputs, from = new Map<string, string[]>();
  // two results with one name are both kept: the second is "name (2).ext" (Windows sees A.pdf and a.pdf as one name)
  const files: { name: string; bytes: Uint8Array }[] = [], taken = new Set<string>();
  for (const o of outputs) {
    const m = /^(.*?)(\.[^.]*)?$/.exec(o.name)!;
    let name = o.name;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${m[1]} (${k})${m[2] ?? ''}`;
    taken.add(name.toLowerCase());
    files.push({ name, bytes: await o.read() });
    for (const x of new Set(o.sources.map(y => y.file))) from.set(x, [...from.get(x) ?? [], name]);
  }
  // one line in the run log per input file, with only what came from it
  const at = Date.now(), idle = label.filter(n => !bad.has(n) && !from.has(n)), why = r.stopped ?? (none ? t('not written: another file failed, and this flow is all or nothing') : t('no brick in this flow works on this kind of file'));
  logRun(...label.map(n => ({ at, run, flow: f.name, file: n, ok: from.has(n), result: from.has(n) ? t('Done') : bad.get(n) ?? why, outputs: from.get(n) ?? [], ms: Math.round(r.ms[n] ?? 0), source: 'manual' as const })));
  const again = inputs.filter((_x, k) => bad.has(label[k]) || (idle.includes(label[k]) && (none || r.byYou)));
  const batch = batchOf({ total: label.length, cut: r.stopped || none ? why : undefined, review: r.review, idle, done: label.filter(n => from.has(n)).length, bytesIn: inputs.reduce((n, x) => n + x.bytes.length, 0), bytesOut: files.reduce((n, x) => n + x.bytes.length, 0) });
  if (label.length > 1) s.log(batchLine(batch));
  s.panel(runPanel(r, files.map(x => x.name), idle, again.length ? t('Change the workflow, or the file open here, then run only the files not done. A file you mended in another program has to be chosen again.') : '', batch));
  const end = verdict(r, idle.length);
  if (!files.length) { s.log(`${end} ${t('Nothing to save.')}`); return { files: again }; }
  const pdfs = openRes ? files.filter(x => /\.pdf$/i.test(x.name)) : [], save = files.filter(x => !pdfs.includes(x));
  if (save.length === 1) await download(save[0].name, save[0].bytes, 'application/octet-stream');
  else if (save.length) {
    const { zipSync } = await import('fflate');
    await download(`${fileOf(f.name)}.zip`, zipSync(Object.fromEntries(save.map(x => [x.name, x.bytes])), { level: 0 }), 'application/zip');
  }
  s.log(t('{how} ({n} s)', { how: end, n: Math.round((Date.now() - started) / 100) / 10 }));
  if (pdfs.length) {
    const { openFiles } = await import('../app/actions');
    await openFiles(pdfs);
    state.workspace = 'home'; refresh('chrome', 'workspace', 'status');
    // the results are behind Studio: it makes way, unless something is left to look at in it
    if (!again.length && !idle.length) document.dispatchEvent(new CustomEvent('pdfbrick-studio-done'));
    else { const el = document.querySelector<HTMLElement>('.wfstudio'); /* (behind first, then in front: the tabs then know the opened files, and do not send it behind them a frame later) */ parkSheet(); if (el) showTabOf(el); toast(tn(pdfs.length, '{n} result is open behind Workflow Studio.', '{n} results are open behind Workflow Studio.')); }
  }
  return { files: again };
}

const folder = (say: string) => { toast(say); return W.pickFolder().catch(e => { toast(String(e), 'bad'); return null; }); };

/** Runs the workflow on every file in a folder (desktop app): results to a folder you pick, originals into Done, or
 *  Review with the reason, inside the folder. Returns the folders, or null when it did not start. */
export async function runOnFolder(f: Workflow, s: Screen, last: Checked | null, dirs?: Dirs): Promise<Dirs | null> {
  const inDir = dirs?.inDir ?? last?.inDir ?? await folder(t('Pick the folder whose files to run.'));
  if (!inDir) return null;
  const outDir = dirs?.outDir ?? await folder(t('Now pick the folder for the results of {folder}.', { folder: W.shown(inDir) }));
  // (results going into another watched folder run on from there; only a way back into this one is refused)
  const loop = outDir && W.loopProblem({ flowId: '', inDir, outDir }, W.watches());
  if (loop) toast(loop, 'bad');
  if (!outDir || loop || !await ready(f, s)) { await W.release(...[inDir, outDir].filter(x => !!x) as string[]); return null; }
  const [{ runFolder, retryReview }, { appDisk }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk')]), d = appDisk(), flow = studioFlow(f);
  let seq = 0;
  s.log(t('— {name}: {folder} —', { name: f.name, folder: W.shown(inDir) }));
  await W.oneRun({ inDir, outDir }, () => during(f.name, s.stop, async () => {
    if (dirs) { const back = await retryReview(d, inDir, W.heldHere); if (back.length) s.log(t('Back from Review: {files}', { files: back.join(', ') })); }
    const r = await runFolder(d, { inDir, outDir, flow, modules: moduleSource, hashes: last && W.norm(last.inDir ?? '') === W.norm(inDir) ? last.dry.hashes : undefined, allOrNothing: f.allOrNothing, probe: appProbe, held: W.heldHere, ctx: { log: s.log, renderer, flowId: f.id, stop: s.stop, id: () => `f${seq++}` } });
    r.notes.forEach(s.log);
    r.wrote.forEach(w => s.log(t('Wrote {file}', { file: w })));
    r.review.forEach(v => s.log(t('Not done: {files}: {why}', { files: v.files.join(', '), why: v.why })));
    logFolder(r, { flow: f.name, source: 'manual', from: W.shown(inDir), to: W.shown(outDir) });
    const all = [...new Set([...r.taken, ...r.back])], batch = batchOf({ total: all.length, cut: r.stopped, review: r.review, idle: r.back, done: all.filter(n => (r.made[n]?.length ?? 0) > 0).length, bytesIn: 0, bytesOut: 0 });
    if (all.length > 1) s.log(batchLine(batch));
    s.panel(runPanel(r, r.wrote, r.back, r.review.length ? t('They are in Review, each with its reason. Fix them, then:') : '', batch));
    s.log(r.taken.length || r.back.length ? verdict(r, r.back.length) : t('No file was taken.'));
  }));
  return { inDir, outDir };
}

/** What each brick would do, on files chosen now or on a folder: nothing is moved or written. */
export async function dryOn(f: Workflow, what: 'files' | 'folder', given?: Input[]): Promise<Checked | null> {
  const flow = studioFlow(f);
  if (what === 'files') {
    const inputs = given ?? await pick();
    return inputs.length ? { dry: await dryRun(flow, asItems(inputs, 'd'), appProbe, moduleSource) } : null;
  }
  const inDir = await folder(t('Pick the folder whose files to run.'));
  if (!inDir) return null;
  const [{ filesIn }, { appDisk }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk')]);
  return { dry: await dryRun(flow, await filesIn(appDisk(), inDir), appProbe, moduleSource), inDir };
}
