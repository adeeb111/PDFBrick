// Workflow Studio: build a chain of steps once, run it on any number of files.
import { backCrumb } from '../app/nav';
import { PDFDocument } from 'pdf-lib';
import { controller, renderer, state, refresh } from '../app/state';
import { esc, toast, download, readFiles } from '../app/dom';
import { askForm, ask } from '../app/form';
import { STEPS, sessionPasswords, stepWhy, said, mergeName, type Workflow, type Params } from './steps';
import { t, tn, currentLang } from '../i18n/i18n';

import { load, save } from './store';
export { loadFlows } from './store';

export function openStudio() {
  let flows = load(), cur = flows[0]?.id ?? '';
  const el = document.createElement('div');
  el.className = 'studio';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Workflow Studio'));
  document.body.append(el);
  const get = () => flows.find(f => f.id === cur);
  const draw = () => {
    const f = get();
    el.innerHTML = `<header>${backCrumb(t('Workflow Studio'))}<span class="hint" title="${esc(t('Chain tools once, run them on many files: PDFs, pictures, workbooks, Office and text files (each becomes a PDF first). Everything runs on this computer.'))}">${esc(t('Chain tools once, run them on many files: PDFs, pictures, workbooks, Office and text files (each becomes a PDF first). Everything runs on this computer.'))}</span><div class="spacer"></div><button class="secondary press" data-runlog>${esc(t('Run log'))}</button><button class="secondary press" data-close>${esc(t('Close'))}</button></header>
      <div class="sbody">
        <nav class="flows" aria-label="${esc(t('Workflows'))}">${flows.map(w => `<button data-flow="${w.id}" aria-current="${w.id === cur}">${esc(w.name)}<small>${esc(tn(w.steps.length, '{n} step', '{n} steps'))}</small></button>`).join('')}
          <button class="secondary press" data-new>${esc(t('New workflow'))}</button></nav>
        <main>${f ? `
          <div class="fhead"><input data-name value="${esc(f.name)}" aria-label="${esc(t('Workflow name'))}"><button class="secondary press" data-export title="${esc(t('Save it as a file with a PowerShell script, to run outside the app (pdfbrick flow)'))}">${esc(t('Export as script'))}</button><button class="iconbtn" data-del title="${esc(t('Delete workflow'))}" aria-label="${esc(t('Delete workflow'))}">✕</button></div>
          <ol class="steps">${f.steps.map((s, i) => { const d = STEPS.find(x => x.id === s.step)!; return `<li><span class="num">${i + 1}</span><div><b>${esc(t(d.label))}</b><small>${esc(d.summary(s.params))}</small></div>
            <button class="secondary press" data-edit="${i}">${esc(t('Settings'))}</button><button class="iconbtn" data-up="${i}" aria-label="${esc(t('Move up'))}">↑</button><button class="iconbtn" data-down="${i}" aria-label="${esc(t('Move down'))}">↓</button><button class="iconbtn" data-rm="${i}" aria-label="${esc(t('Remove step'))}">✕</button></li>`; }).join('') || `<li class="hint">${esc(t('No steps yet. Add the first one below.'))}</li>`}</ol>
          <div class="addstep"><select data-add aria-label="${esc(t('Add a step'))}"><option value="">${esc(t('Add a step…'))}</option>${STEPS.map(s => `<option value="${s.id}">${esc(t(s.label))}</option>`).join('')}</select></div>
          <div class="runbar"><span>${esc(t('Run on'))}</span>
            <button class="secondary press" data-run="open" ${controller.list().length ? '' : 'disabled'}>${esc(tn(controller.list().length, 'The {n} open file', 'The {n} open files'))}</button>
            <button class="primary press" data-run="pick">${esc(t('Choose files…'))}</button>
            <label class="chk"><input type="checkbox" data-openres> ${esc(t('Open results here instead of downloading'))}</label></div>
          ${watchRow(f)}
          <pre class="log" aria-live="polite"></pre>` : `<p class="hint">${esc(t('Make a workflow to start.'))}</p>`}</main></div>`;
  };
  draw();
  /* Escape closes the studio, as it does Story; a dialog opened from it (step settings, Run log) closes first */
  const onKey = (e: KeyboardEvent) => {
    if (!el.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.dialog-wrap')) return;
    e.stopPropagation(); e.preventDefault();
    /* a name being typed is kept (its change is saved as it loses focus) */
    (document.activeElement as HTMLElement | null)?.blur?.();
    el.remove(); document.removeEventListener('keydown', onKey, true);
  };
  document.addEventListener('keydown', onKey, true);
  const log = (s: string) => { const l = el.querySelector('.log'); if (l) { l.textContent += s + '\n'; l.scrollTop = l.scrollHeight; } };
  el.addEventListener('change', e => {
    const tg = e.target as HTMLInputElement | HTMLSelectElement, f = get();
    if (!f) return;
    if (tg.matches('[data-name]')) { f.name = tg.value.trim() || t('Workflow'); save(flows); draw(); }
    if (tg.matches('[data-add]') && tg.value) { const d = STEPS.find(s => s.id === tg.value)!; f.steps.push({ step: d.id, params: structuredClone(d.defaults) }); save(flows); draw(); }
  });
  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const ds = b.dataset, f = get();
    if (ds.close !== undefined) { el.remove(); return; }
    if (ds.flow) { cur = ds.flow; draw(); return; }
    if (ds.runlog !== undefined) { void showRunLog(); return; }
    if (ds.new !== undefined) { const w: Workflow = { id: crypto.randomUUID(), name: t('New workflow'), steps: [] }; flows.push(w); cur = w.id; save(flows); draw(); return; }
    if (!f) return;
    if (ds.watch !== undefined) { await setUpWatch(f); draw(); return; }
    if (ds.unwatch !== undefined) { const W = await import('./watch'); W.removeWatch(f.id); draw(); return; }
    // the flow as a file, and a script that runs it on every PDF in a folder (workflow/flowfile.ts);
    // an Add password step's password is never saved, so a script could never run it: said now, not at every file
    if (ds.export !== undefined && f.steps.some(s => s.step === 'protect')) { toast(t('This workflow has an Add password step, which cannot run as a script: its password is never saved. Remove the step to export it, or run the workflow here.'), 'bad'); return; }
    if (ds.export !== undefined && !f.steps.length) { toast(t('Add a step first.')); return; }
    if (ds.export !== undefined) { void import('./flowfile').then(m => { download(m.flowFileName(f.name), new TextEncoder().encode(m.flowToFile(f)), 'application/json'); download(m.flowFileName(f.name).replace(/\.flow\.json$/, '.ps1'), new TextEncoder().encode(m.flowScript(f)), 'text/plain'); toast(t('Saved {file} and its script. Keep them together; run the script in PowerShell.', { file: m.flowFileName(f.name) })); }); return; }
    if (ds.del !== undefined) {
      // a workflow that watches a folder stops watching it when deleted: its folder is not left with files no one runs
      const W = await import('./watch'), watching = W.watches().find(w => w.flowId === f.id);
      if (!await ask(watching ? t('Delete the workflow "{name}"? It stops watching {folder}.', { name: f.name, folder: watching.inDir }) : t('Delete the workflow "{name}"?', { name: f.name }))) return;
      if (watching) W.removeWatch(f.id);
      flows = flows.filter(w => w !== f); cur = flows[0]?.id ?? ''; save(flows); draw(); return;
    }
    const i = Number(ds.edit ?? ds.up ?? ds.down ?? ds.rm);
    if (ds.up !== undefined && i > 0) [f.steps[i - 1], f.steps[i]] = [f.steps[i], f.steps[i - 1]];
    if (ds.down !== undefined && i < f.steps.length - 1) [f.steps[i + 1], f.steps[i]] = [f.steps[i], f.steps[i + 1]];
    if (ds.rm !== undefined) f.steps.splice(i, 1);
    if (ds.edit !== undefined) {
      const s = f.steps[i], d = STEPS.find(x => x.id === s.step)!; const v = await askForm(t(d.label), d.fields(s.params), t('Save'));
      if (v) { const { pw, ...rest } = v as Record<string, unknown>; if (typeof pw === 'string' && pw) sessionPasswords.set(f.id, pw); s.params = { ...s.params, ...rest } as Params; }
    }
    if (ds.up !== undefined || ds.down !== undefined || ds.rm !== undefined || ds.edit !== undefined) { save(flows); draw(); return; }
    if (ds.run) {
      if (!f.steps.length) { toast(t('Add a step first.')); return; }
      const inputs = ds.run === 'open' ? controller.list().map(d => ({ name: d.name, bytes: controller.current(d.id).bytes })) : await pick();
      if (!inputs.length) return;
      const openRes = (el.querySelector('[data-openres]') as HTMLInputElement).checked;
      el.querySelectorAll<HTMLButtonElement>('[data-run]').forEach(x => (x.disabled = true));
      try { await runFlow(f, inputs, log, openRes); } finally { el.querySelectorAll<HTMLButtonElement>('[data-run]').forEach(x => (x.disabled = false)); }
    }
  });
}

/** The watched-folder line under a workflow: what it watches, or how to start (desktop app only). */
function watchRow(f: Workflow) {
  const desk = '__TAURI_INTERNALS__' in window;
  let ws: { flowId: string; inDir: string; outDir: string }[] = [];
  try { ws = JSON.parse(localStorage.getItem('pdfbrick.watches') || '[]'); } catch { ws = []; }
  const w = ws.find(x => x.flowId === f.id);
  if (w) return `<div class="watchrow on"><span>${t('Watching {folder}: results go to {results}. Each original moves to Processing while it runs, then to Done (or Problems) inside the watched folder.', { folder: `<b>${esc(w.inDir)}</b>`, results: `<b>${esc(w.outDir)}</b>` })}</span><button class="secondary press" data-unwatch>${esc(t('Stop watching'))}</button></div>`;
  return `<div class="watchrow"><span>${esc(desk ? t('Run it by itself on every file put in a folder, while PDFBrick is open.') : t('Watched folders work in the desktop app.'))}</span><button class="secondary press" data-watch ${desk ? '' : 'disabled'}>${esc(t('Watch a folder…'))}</button></div>`;
}

async function setUpWatch(f: Workflow) {
  if (!f.steps.length) { toast(t('Add a step first.')); return; }
  const W = await import('./watch');
  toast(t('First pick the folder to watch (files you put there are run).'));
  const inDir = await W.pickFolder().catch(e => { toast(String(e), 'bad'); return null; });
  if (!inDir) return;
  toast(t('Now pick the folder for the results.'));
  const outDir = await W.pickFolder().catch(e => { toast(String(e), 'bad'); return null; });
  if (!outDir) return;
  try { W.addWatch({ flowId: f.id, inDir, outDir }); }
  catch (e) { toast(t('Not watching: {why}', { why: (e as Error).message }), 'bad'); return; }
  toast(t('Watching {folder}. Files put there run through "{name}".', { folder: inDir, name: f.name }));
}

async function showRunLog() {
  const { runLog, runLogCsv, clearRunLog } = await import('./runlog');
  const list = runLog();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog runlog" role="dialog" aria-modal="true" aria-labelledby="rl-h"><h2 id="rl-h">${esc(t('Run log'))}</h2>
    <p class="hint">${esc(t('Every file a workflow handled on this computer, newest first (the last {n}).', { n: (1000).toLocaleString(currentLang()) }))}</p>
    ${list.length ? `<div class="rl-scroll"><table><thead><tr><th>${esc(t('When'))}</th><th>${esc(t('Workflow'))}</th><th>${esc(t('File'))}</th><th>${esc(t('Result'))}</th><th>${esc(t('Made'))}</th></tr></thead><tbody>${list.slice(0, 300).map(e => `<tr class="${e.ok ? '' : 'bad'}"><td>${new Date(e.at).toLocaleString(currentLang())}</td><td>${esc(e.flow)}</td><td>${esc(e.file)}${e.source === 'watch' ? ` <small>${esc(t('(watched)'))}</small>` : ''}</td><td>${e.ok ? esc(t('Done')) : esc(e.result)}</td><td>${esc(e.outputs.join(', '))}</td></tr>`).join('')}</tbody></table></div>` : `<p>${esc(t('Nothing has run yet.'))}</p>`}
    <div class="row rl-actions"><button class="secondary press" data-clear ${list.length ? '' : 'disabled'}>${esc(t('Clear'))}</button><div class="spacer"></div><button class="secondary press" data-csv ${list.length ? '' : 'disabled'}>${esc(t('Save as CSV'))}</button><button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', e => {
    const tg = e.target as HTMLElement;
    if (tg === wrap || tg.closest('[data-x]')) close();
    if (tg.closest('[data-csv]')) download(`PDFBrick run log ${new Date().toISOString().slice(0, 10)}.csv`, new TextEncoder().encode('\ufeff' + runLogCsv()), 'text/csv');
    if (tg.closest('[data-clear]')) void ask(t('Clear the run log?')).then(yes => { if (yes) { clearRunLog(); close(); void showRunLog(); } });
  });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}

function pick(): Promise<{ name: string; bytes: Uint8Array }[]> {
  return new Promise(res => {
    // any file: each becomes a PDF before the steps run (inputs.ts)
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
    i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
    i.click();
  });
}

/** A result of the steps. from: the inputs it came from (their places in the list given): one, or all of a merge. */
export interface Made { name: string; bytes: Uint8Array; from: number[] }

/** Runs the steps on the files and returns the results, without saving them anywhere (the caller decides). Each input
 *  that cannot go through is named in `failed` with why, by its place in the list (two files of one name from two
 *  folders are two entries; -1 is the merged file), never just left out: a merge with a file missing does not happen
 *  at all. */
export async function runSteps(f: Workflow, inputs: { name: string; bytes: Uint8Array }[], log: (s: string) => void, failed = new Map<number, string>()): Promise<Made[]> {
  const fail = (k: number, why: string) => { if (!failed.has(k)) failed.set(k, why); };
  // a workflow with every step removed would only copy the files: it is refused, each file told why
  if (!f.steps.length) { log(t('This workflow has no steps. Add one in Workflow Studio, then run it again.')); inputs.forEach((_, k) => fail(k, t('the workflow has no steps'))); return []; }
  // every file a PDF first: pictures, workbooks, Office files and plain text are turned into pages
  const { asPdf } = await import('./inputs');
  let files: { name: string; bytes: Uint8Array; from: number[] }[] = [];
  let todo = inputs.map((x, k) => ({ ...x, k }));
  // in the browser, Word and PowerPoint files cannot be turned into PDFs (that needs Office on a PC): said once, up front
  if (!('__TAURI_INTERNALS__' in window)) {
    const office = todo.filter(x => /\.(docx?|pptx?|ppsx?|odt|odp|ods|rtf|xls)$/i.test(x.name));
    if (office.length) { log(tn(office.length, '{n} Word or PowerPoint file is left out: turning them into PDFs needs the PDFBrick Windows app.', '{n} Word or PowerPoint files are left out: turning them into PDFs needs the PDFBrick Windows app.')); office.forEach(x => fail(x.k, t('needs the PDFBrick Windows app'))); todo = todo.filter(x => !office.includes(x)); }
  }
  for (const x of todo) {
    const r = await asPdf(x);
    if (typeof r === 'string') { log(r); fail(x.k, r); continue; }
    if (r.name !== x.name) log(t('{name}: made into {pdf}', { name: x.name, pdf: r.name }));
    files.push({ name: r.name, bytes: r.bytes, from: [x.k] });
  }
  if (!files.length) { log(t('Nothing to run the steps on.')); return []; }
  /** A step that failed on a file: said in the log, and kept against each input the file came from. */
  const stopped = (x: { name: string; from: number[] }, label: string, e: unknown) => {
    const why = stepWhy(e, label);
    log(said(x.name, why));
    if (x.from.length === 1) fail(x.from[0], why); else fail(-1, why);
  };
  for (const s of f.steps) {
    const d = STEPS.find(x => x.id === s.step)!;
    if (d.id === 'merge') {
      // a merge with a file missing would look complete: it is not made, and the files that stopped are named
      const notMerged = () => {
        const names = [...failed.keys()].map(k => inputs[k]?.name ?? t('the merged file')), list = names.slice(0, 5).join(', ');
        log(names.length > 5 ? t('Not merged: {names} and {more} more did not get this far. Fix them or leave them out, then run again.', { names: list, more: names.length - 5 })
          : tn(names.length, 'Not merged: {names} did not get this far. Fix it or leave it out, then run again.', 'Not merged: {names} did not get this far. Fix them or leave them out, then run again.', { names: list }));
      };
      if (failed.size) { notMerged(); return []; }
      const out = await PDFDocument.create();
      const marks: { title: string; page: number; level: number }[] = [];
      for (const x of files) {
        // a file that cannot be read (one that needs a password) stops the merge, named, like a file that failed a step
        let src: PDFDocument;
        try { src = await PDFDocument.load(x.bytes, { updateMetadata: false }); } catch (e) { stopped(x, t(d.label), e); continue; }
        marks.push({ title: x.name.replace(/\.[^.]+$/, ''), page: out.getPageCount(), level: 0 });
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      }
      if (failed.size) { notMerged(); return []; }
      let merged = await out.save();
      // a bookmark at the first page of each file, so the merged PDF can be found through
      if (s.params.marks && marks.length > 1) { const { writeMarks } = await import('../tools/_bookmarks'); merged = await writeMarks(renderer, merged, marks); }
      files = [{ name: `${mergeName(s.params)}.pdf`, bytes: merged, from: files.flatMap(x => x.from) }];
      log(t('Merged into {name}', { name: files[0].name }));
      continue;
    }
    const next = [];
    for (const x of files) {
      log(`${x.name}: ${t(d.label)}…`);
      try { next.push({ ...x, bytes: await d.run!(x.bytes, s.params, { renderer, name: x.name, log, flowId: f.id }) }); }
      catch (e) { stopped(x, t(d.label), e); }
    }
    files = next;
  }
  return files;
}

async function runFlow(f: Workflow, inputs: { name: string; bytes: Uint8Array }[], log: (s: string) => void, openRes: boolean) {
  // run by hand: an Add password step with no password yet this session asks for it now (kept in memory only)
  if (f.steps.some(s => s.step === 'protect') && !sessionPasswords.get(f.id)) {
    const v = await askForm(t('{name}: password', { name: f.name }), [{ k: 'text', id: 'pw', label: t('Password to open the results'), value: '', password: true }, { k: 'note', text: t('Kept only until PDFBrick closes; never saved with the workflow.') }], t('Run'));
    if (!v || !String(v.pw ?? '')) { log(t('Not run: the Add password step needs a password.')); return; }
    sessionPasswords.set(f.id, String(v.pw));
  }
  const started = Date.now();
  log(tn(inputs.length, '— {name}: {n} file —', '— {name}: {n} files —', { name: f.name }));
  const lines: string[] = [];
  const failed = new Map<number, string>();
  let files: Made[] = [];
  // anything the steps did not expect still ends in the log and the run log, never in a run that just stops
  try { files = await runSteps(f, inputs, s => { lines.push(s); log(s); }, failed); }
  catch (e) { const why = stepWhy(e, t('the workflow')); log(t('Stopped: {why}', { why })); inputs.forEach((_, k) => { if (!failed.has(k)) failed.set(k, why); }); files = []; }
  const { logRun } = await import('./runlog');
  // one line in the run log per input file, with only what came from it (a merge: the merged file, for each input)
  inputs.forEach((x, k) => {
    // a file is Done only when it went through every step (a step after a merge that stops is everyone's problem)
    const problem = failed.get(k) ?? failed.get(-1) ?? (files.length ? undefined : lines.at(-1));
    logRun({ at: Date.now(), flow: f.name, file: x.name, ok: !problem, result: problem ? said(x.name, problem) : t('Done'), outputs: problem ? [] : files.filter(o => o.from.includes(k)).map(o => o.name), ms: Date.now() - started, source: 'manual' });
  });
  if (!files.length) { log(t('Nothing left to save.')); return; }
  if (openRes) {
    const { openFiles } = await import('../app/actions');
    await openFiles(files);
    state.workspace = 'home'; refresh('chrome', 'workspace', 'status');
  } else if (files.length === 1) download(files[0].name.replace(/(\.pdf)?$/i, '-done.pdf'), files[0].bytes);
  else {
    const { zipSync } = await import('fflate');
    // two results with one name (a.docx and a.pdf both become a.pdf) are both kept: the second is a (2).pdf
    const named = new Map<string, Uint8Array>();
    const taken = new Set<string>();   /* Windows sees A.pdf and a.pdf as one name */
    for (const x of files) { const base = x.name.replace(/(\.pdf)?$/i, ''); let n = `${base}.pdf`; for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${base} (${k}).pdf`; taken.add(n.toLowerCase()); named.set(n, x.bytes); }
    download(`${f.name}.zip`, zipSync(Object.fromEntries(named), { level: 0 }), 'application/zip');
  }
  log(t('Done in {n} s.', { n: Math.round((Date.now() - started) / 100) / 10 }));
}
