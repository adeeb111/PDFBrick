// Workflow Studio: build a chain of steps once, run it on any number of files.
import { backCrumb } from '../app/nav';
import { PDFDocument } from 'pdf-lib';
import { controller, renderer, state, refresh } from '../app/state';
import { esc, toast, download, readFiles } from '../app/dom';
import { askForm, ask } from '../app/form';
import { STEPS, sessionPasswords, stepWhy, said, mergeName, type Workflow, type WorkStep } from './steps';
import { t, tn, currentLang } from '../i18n/i18n';

import { load, save } from './store';
import type { DryRun } from '../bricks/dryrun';
export { loadFlows } from './store';

/** A flow made in the chat (Ask PDFBrick), opened here with its files: shown with its dry run, and run at once when
 *  Run was pressed there. One way to run a flow, so results, the run log and what the agent learns are the same. */
let handed: { name: string; steps: WorkStep[]; asked: string; files: { name: string; bytes: Uint8Array }[]; run: boolean } | null = null;
export function openStudioWith(o: NonNullable<typeof handed>) {
  handed = o;
  document.querySelector('.studio')?.remove();
  openStudio();
}

export function openStudio() {
  let flows = load(), cur = flows[0]?.id ?? '';
  const el = document.createElement('div');
  el.className = 'studio';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Workflow Studio'));
  document.body.append(el);
  const get = () => flows.find(f => f.id === cur);
  const draw = () => {
    const f = get();
    if (!U) { el.innerHTML = `<header>${backCrumb(t('Workflow Studio'))}</header>`; return; }
    queueMicrotask(() => { if (askEl) el.querySelector('main')?.prepend(askEl); });
    el.innerHTML = `<header>${backCrumb(t('Workflow Studio'))}<span class="hint" title="${esc(t('Stack bricks once, run them on any files. Each brick does its part on the files it understands and passes the rest on. Everything runs on this computer.'))}">${esc(t('Stack bricks once, run them on any files. Each brick does its part on the files it understands and passes the rest on. Everything runs on this computer.'))}</span><div class="spacer"></div><button class="secondary press" data-runlog>${esc(t('Run log'))}</button><button class="secondary press" data-close>${esc(t('Close'))}</button></header>
      <div class="sbody">
        <nav class="flows" aria-label="${esc(t('Workflows'))}">${flows.map(w => `<button data-flow="${w.id}" aria-current="${w.id === cur}">${esc(w.name)}<small>${esc(tn(w.steps.length, '{n} step', '{n} steps'))}</small></button>`).join('')}
          <button class="secondary press" data-new>${esc(t('New workflow'))}</button><button class="secondary press" data-import>${esc(t('Open a .brickflow…'))}</button></nav>
        <main>${f ? `
          <div class="fhead"><input data-name value="${esc(f.name)}" aria-label="${esc(t('Workflow name'))}"><button class="secondary press" data-fold title="${esc(t('Save this stack as one brick you can add to any workflow'))}">${esc(t('Fold into a brick'))}</button><button class="secondary press" data-export title="${esc(t('Save it as a .brickflow file, to run with pdfbrick run or share'))}">${esc(t('Save as .brickflow'))}</button><button class="secondary press" data-schedule title="${esc(t('Run it on a folder every few minutes with Windows Task Scheduler'))}">${esc(t('Schedule…'))}</button><button class="iconbtn" data-del title="${esc(t('Delete workflow'))}" aria-label="${esc(t('Delete workflow'))}">✕</button></div>
          <ol class="steps">${f.steps.map((s, i) => { const upd = s.module ? B.latestFor(s.module) : undefined; return `<li draggable="true" data-i="${i}"><span class="num" aria-hidden="true">${i + 1}</span><div><b>${esc(U.stepLabel(s))}</b><small>${esc(U.stepSummary(s))}</small>${U.stepChips(s)}</div>
            ${upd && upd.version !== s.version ? `<button class="secondary press" data-upd="${i}" title="${esc(t('A newer version of this brick is saved; this workflow keeps the one it was built with until you take the new one'))}">${esc(t('Update available'))}</button>` : ''}
            <button class="secondary press" data-edit="${i}">${esc(t('Settings'))}</button><button class="iconbtn" data-up="${i}" aria-label="${esc(t('Move up'))}">↑</button><button class="iconbtn" data-down="${i}" aria-label="${esc(t('Move down'))}">↓</button><button class="iconbtn" data-rm="${i}" aria-label="${esc(t('Remove brick'))}">✕</button></li>`; }).join('') || `<li class="hint">${esc(t('No bricks yet. Add the first one below.'))}</li>`}</ol>
          <div class="addstep"><select data-add aria-label="${esc(t('Add a brick'))}">${U.addOptions(B.latestModules())}</select></div>
          <div class="runbar"><span>${esc(t('Run on'))}</span>
            <button class="secondary press" data-run="open" ${controller.list().length ? '' : 'disabled'}>${esc(tn(controller.list().length, 'The {n} open file', 'The {n} open files'))}</button>
            ${askFiles.length && f.asked ? `<button class="primary press" data-run="asked">${esc(tn(askFiles.length, 'The file you gave', 'The {n} files you gave'))}</button>` : ''}
            <button class="${askFiles.length && f.asked ? 'secondary' : 'primary'} press" data-run="pick">${esc(t('Choose files…'))}</button>
            <button class="secondary press" data-run="folder" ${'__TAURI_INTERNALS__' in window ? '' : 'disabled'} title="${esc(t('Take every file in a folder; originals move to Done or Review'))}">${esc(t('A folder…'))}</button>
            <button class="secondary press" data-dry title="${esc(t('See what each brick would do, without moving or writing anything'))}">${esc(t('Dry run…'))}</button>
            <button class="secondary press" data-stop hidden>${esc(t('Stop'))}</button>
            <label class="chk"><input type="checkbox" data-openres> ${esc(t('Open results here instead of downloading'))}</label>
            <label class="chk"><input type="checkbox" data-aon ${f.allOrNothing ? 'checked' : ''}> ${esc(t('All or nothing: if any file fails, write nothing'))}</label></div>
          <div class="bpanelhost"></div>
          ${watchRow(f)}
          <pre class="log" aria-live="polite"></pre>` : `<p class="hint">${esc(t('Make a workflow to start.'))}</p>`}</main></div>`;
  };
  let U: typeof import('./bricks-ui'), B: typeof import('../bricks/studio-flow') & { latestFor(n: string): { version: string } | undefined };
  let lastDry: DryRun | null = null;
  let lastRun: { files: { name: string; bytes: Uint8Array }[] } | { inDir: string; outDir: string } | null = null;
  const stop = { now: false };
  const panel = (html: string) => { const h = el.querySelector('.bpanelhost'); if (h) h.innerHTML = html; };
  // the ask bar: kept as one element across redraws, so what is being typed is never lost
  let askEl: HTMLElement | null = null, askFiles: { name: string; bytes: Uint8Array }[] = [];
  const dryOn = async (f: Workflow, inputs: { name: string; bytes: Uint8Array }[]) => {
    const [{ dryRun }, { appProbe }, { itemFromFile }] = await Promise.all([import('../bricks/dryrun'), import('../bricks/probe'), import('../bricks/builders')]);
    try { lastDry = await dryRun(B.studioFlow(f), inputs.map((x, i) => itemFromFile(x.name, x.bytes.length, async () => x.bytes, `d${i}`, x.bytes.subarray(0, 8))), appProbe, B.moduleSource); panel(U.dryPanel(lastDry)); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  void Promise.all([import('./bricks-ui'), import('../bricks/studio-flow'), import('../agent/ask-ui')]).then(([u, b, a]) => {
    U = u; B = { ...b, latestFor: (n: string) => b.latestModules().find(m => m.name === n) };
    askEl = a.askBar({
      pick,
      last: () => { const f = get(); return f?.asked ? f.steps : undefined; },
      adopt: o => {
        const f = get();
        if (o.followUp && f?.asked) { f.steps = o.steps; f.asked = `${f.asked}; ${o.asked}`; f.proposed = structuredClone(o.steps); }
        else { const w: Workflow = { id: crypto.randomUUID(), name: o.name, steps: o.steps, asked: o.asked, proposed: structuredClone(o.steps) }; flows.push(w); cur = w.id; }
        if (o.files.length) askFiles = o.files;
        save(flows); lastDry = null; draw();
        const now = get();
        if (now && askFiles.length) void dryOn(now, askFiles);
      },
    });
    draw();
    if (handed) {
      const h = handed; handed = null;
      const w: Workflow = { id: crypto.randomUUID(), name: h.name, steps: h.steps, asked: h.asked, proposed: structuredClone(h.steps) };
      flows.push(w); cur = w.id; askFiles = h.files; save(flows); lastDry = null; draw();
      if (h.run) queueMicrotask(() => el.querySelector<HTMLButtonElement>('[data-run="asked"]')?.click());
      else if (askFiles.length) void dryOn(w, askFiles);
    }
  });
  /* drag a brick to a new place (the arrows do the same from the keyboard) */
  let dragFrom = -1;
  el.addEventListener('dragstart', e => { const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-i]'); if (li) { dragFrom = Number(li.dataset.i); e.dataTransfer?.setData('text/plain', String(dragFrom)); li.classList.add('dragging'); } });
  el.addEventListener('dragover', e => { if (dragFrom >= 0 && (e.target as HTMLElement).closest('li[data-i]')) e.preventDefault(); });
  el.addEventListener('drop', e => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-i]'), f = get();
    if (!li || !f || dragFrom < 0) return;
    e.preventDefault();
    const to = Number(li.dataset.i), [x] = f.steps.splice(dragFrom, 1);
    f.steps.splice(to, 0, x); dragFrom = -1; save(flows); draw();
  });
  el.addEventListener('dragend', () => { dragFrom = -1; el.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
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
  el.addEventListener('change', async e => {
    const tg = e.target as HTMLInputElement | HTMLSelectElement, f = get();
    if (!f) return;
    if (tg.matches('[data-name]')) { f.name = tg.value.trim() || t('Workflow'); save(flows); draw(); }
    if (tg.matches('[data-aon]')) { f.allOrNothing = (tg as HTMLInputElement).checked || undefined; save(flows); return; }
    if (tg.matches('[data-add]') && tg.value.startsWith('module:')) { const m = B.latestFor(tg.value.slice(7)); if (m) { f.steps.push({ step: 'module', params: {}, module: tg.value.slice(7), version: m.version }); save(flows); draw(); } return; }
    if (tg.matches('[data-add]') && tg.value) { const { brick } = await import('../bricks/registry'); const d = brick(tg.value); if (d) { f.steps.push({ step: d.id, params: structuredClone(d.defaults) }); save(flows); draw(); } }
  });
  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const ds = b.dataset, f = get();
    if (ds.close !== undefined) { el.remove(); return; }
    if (ds.flow) { cur = ds.flow; draw(); return; }
    if (ds.runlog !== undefined) { void showRunLog(); return; }
    if (ds.new !== undefined) { const w: Workflow = { id: crypto.randomUUID(), name: t('New workflow'), steps: [] }; flows.push(w); cur = w.id; save(flows); draw(); return; }
    if (!f) return;
    if (ds.import !== undefined) { await importFlow(); return; }
    if (ds.retry !== undefined && lastRun && f) {
      stop.now = false;
      if ('files' in lastRun) lastRun = { files: await runFlow(f, lastRun.files, log, (el.querySelector('[data-openres]') as HTMLInputElement).checked, panel, stop) };
      else {
        const [{ retryReview }, { appDisk }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk')]);
        const back = await retryReview(appDisk(), lastRun.inDir);
        log(t('Back from Review: {files}', { files: back.join(', ') }));
        lastRun = await runOnFolder(f, log, panel, stop, undefined, lastRun);
      }
      return;
    }
    if (ds.retrywatch !== undefined && f) {
      const W = await import('./watch'), w = W.watches().find(x => x.flowId === f.id);
      if (!w) return;
      const [{ retryReview }, { appDisk }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk')]);
      const back = await retryReview(appDisk(), w.inDir);
      toast(back.length ? tn(back.length, '{n} file is back in the watched folder and runs again.', '{n} files are back in the watched folder and run again.') : t('Review is empty.'));
      return;
    }
    if (ds.stop !== undefined) { stop.now = true; (b as HTMLButtonElement).disabled = true; return; }
    if (ds.watch !== undefined) { await setUpWatch(f); draw(); return; }
    if (ds.fold !== undefined) {
      if (!f.steps.length) { toast(t('Add a brick first.')); return; }
      if (f.steps.some(s => s.step === 'protect')) { toast(t('A brick with a password cannot be folded: its password is never saved.'), 'bad'); return; }
      const v = await askForm(t('Fold into a brick'), [{ k: 'text', id: 'name', label: t('Name of the brick'), value: f.name }, { k: 'note', text: t('Workflows that use it keep this version until you take a newer one.') }], t('Fold'));
      const name = String(v?.name ?? '').trim();
      if (!name) return;
      await B.foldModule(f, name.slice(0, 80));
      toast(t('Folded into ▸ {name}. Add it to any workflow from the Add list.', { name })); draw(); return;
    }
    if (ds.upd !== undefined) { const s = f.steps[Number(ds.upd)], m = s.module ? B.latestFor(s.module) : undefined; if (m) { s.version = m.version; save(flows); draw(); toast(t('{name} now uses the newest version.', { name: s.module! })); } return; }
    if (ds.fix !== undefined && lastDry) { U.applyFix(f, lastDry.fixes[Number(ds.fix)]); lastDry = null; save(flows); draw(); toast(t('Done. Run the dry run again to check.')); return; }
    if (ds.schedule !== undefined) {
      await askForm(t('Run it on a schedule'), [
        { k: 'note', text: t('1. Save the workflow as a .brickflow file (Save as .brickflow). 2. Copy this line, change the two paths to your flow file and your folder, and paste it into a Command Prompt. It runs every 5 minutes, also while PDFBrick is closed; no administrator rights needed.') },
        { k: 'text', id: 'line', label: t('Command'), value: U.scheduleLine(f.name) },
        { k: 'note', text: t('Results go to the folder’s Results folder; originals to Done, or Review with the reason. Delete the task with schtasks /Delete /TN "PDFBrick - {name}".', { name: f.name }) },
      ], t('Close'));
      return;
    }
    if (ds.dry !== undefined) {
      if (!f.steps.length) { toast(t('Add a brick first.')); return; }
      const inputs = await pick();
      if (!inputs.length) return;
      await dryOn(f, inputs);
      return;
    }
    if (ds.tray !== undefined) { const W = await import('./watch'); await W.setTray(!W.trayOn()); toast(W.trayOn() ? t('Watched folders keep running when the window is closed (PDFBrick icon in the tray).') : t('Watching stops when the window closes.')); draw(); return; }
    if (ds.unwatch !== undefined) { const W = await import('./watch'); W.removeWatch(f.id); draw(); return; }
    // the flow as a file, and a script that runs it on every PDF in a folder (workflow/flowfile.ts);
    // an Add password step's password is never saved, so a script could never run it: said now, not at every file
    if (ds.export !== undefined && f.steps.some(s => s.step === 'protect')) { toast(t('This workflow has an Add password step, which cannot run from a file: its password is never saved. Remove the step to save it, or run the workflow here.'), 'bad'); return; }
    if (ds.export !== undefined && !f.steps.length) { toast(t('Add a brick first.')); return; }
    if (ds.export !== undefined) {
      const { flowToText } = await import('../bricks/flowfile');
      const base = f.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'workflow';
      download(`${base}.brickflow`, new TextEncoder().encode(flowToText(B.studioFlow(f))), 'application/json');
      // the folded bricks it uses go with it (pdfbrick run … --with NAME.brickmodule)
      for (const s of f.steps) { const m = s.module ? B.keptModules().find(x => x.name === s.module && x.version === s.version) : undefined; if (m) download(`${m.name.replace(/[\\/:*?"<>|]+/g, ' ')}.brickmodule`, new TextEncoder().encode(m.text), 'application/json'); }
      toast(t('Saved {file}. Run it with: pdfbrick run "{file}" FOLDER', { file: `${base}.brickflow` }));
      return;
    }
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
      const s = f.steps[i];
      if (s.module) { toast(t('A folded brick keeps its own settings. To change them, change the workflow it was folded from and fold it again.')); return; }
      const { brick } = await import('../bricks/registry'), d = brick(s.step === 'merge' ? 'combine' : s.step);
      const own = s.step === 'merge' ? STEPS.find(x => x.id === 'merge')!.fields(s.params) : d?.fields(s.params) ?? [];
      const v = await askForm(U.stepLabel(s), [...own, ...(s.step === 'merge' ? [] : U.extraFields(s))], t('Save'));
      if (v) { const { pw } = v as Record<string, unknown>; if (typeof pw === 'string' && pw) sessionPasswords.set(f.id, pw); U.applyFields(s, v as Record<string, unknown>); }
    }
    if (ds.up !== undefined || ds.down !== undefined || ds.rm !== undefined || ds.edit !== undefined) { save(flows); draw(); return; }
    if (ds.run) {
      if (!f.steps.length) { toast(t('Add a brick first.')); return; }
      const busy = (on: boolean) => { el.querySelectorAll<HTMLButtonElement>('[data-run],[data-dry]').forEach(x => (x.disabled = on || (x.dataset.run === 'open' && !controller.list().length) || (x.dataset.run === 'folder' && !('__TAURI_INTERNALS__' in window)))); const sb = el.querySelector<HTMLButtonElement>('[data-stop]'); if (sb) { sb.hidden = !on; sb.disabled = false; } };
      stop.now = false;
      if (ds.run === 'folder') { busy(true); try { lastRun = await runOnFolder(f, log, panel, stop, lastDry?.hashes); } finally { busy(false); } return; }
      const inputs = ds.run === 'open' ? controller.list().map(d => ({ name: d.name, bytes: controller.current(d.id).bytes })) : ds.run === 'asked' ? askFiles : await pick();
      if (!inputs.length) return;
      const openRes = (el.querySelector('[data-openres]') as HTMLInputElement).checked;
      busy(true);
      try { lastRun = { files: await runFlow(f, inputs, log, openRes, panel, stop, lastDry?.hashes) }; } finally { busy(false); }
      // what the person changed in the agent's flow before running it teaches the agent (kept on this computer)
      if (f.asked && f.proposed) void import('../agent/agent').then(a => a.learn(f.asked!.split('; ').at(-1)!, f.proposed!, f.steps));
    }
  });
}

/** The watched-folder line under a workflow: what it watches, or how to start (desktop app only). */
function watchRow(f: Workflow) {
  const desk = '__TAURI_INTERNALS__' in window;
  let ws: { flowId: string; inDir: string; outDir: string }[] = [];
  try { ws = JSON.parse(localStorage.getItem('pdfbrick.watches') || '[]'); } catch { ws = []; }
  const w = ws.find(x => x.flowId === f.id);
  const tray = localStorage.getItem('pdfbrick.tray') === '1';
  if (w) return `<div class="watchrow on"><span>${t('Watching {folder}: results go to {results}. Each original moves to Processing while it runs, then to Done (or Review, with the reason) inside the watched folder.', { folder: `<b>${esc(w.inDir)}</b>`, results: `<b>${esc(w.outDir)}</b>` })}</span><button class="secondary press" data-tray title="${esc(t('A PDFBrick icon in the tray keeps the folders running while the window is closed'))}">${esc(tray ? t('Tray: on') : t('Tray: off'))}</button><button class="secondary press" data-retrywatch title="${esc(t('Put the files in Review back into the folder, to run them again'))}">${esc(t('Retry Review'))}</button><button class="secondary press" data-unwatch>${esc(t('Stop watching'))}</button></div>`;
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
  // asked once: keep watching while the window is closed (a PDFBrick icon in the tray), and start with Windows
  if (!W.trayAsked()) {
    const v = await askForm(t('Keep watching when PDFBrick is closed?'), [
      { k: 'note', text: t('Closing the window then hides it: a PDFBrick icon stays in the tray, the folders keep running, and the icon’s menu pauses or quits. Off: watching stops when the window closes.') },
      { k: 'check', id: 'tray', label: t('Keep watching when the window is closed'), value: false },
      { k: 'check', id: 'auto', label: t('Also start with Windows (in the tray)'), value: false },
    ], t('Save'));
    await W.setTray(!!v?.tray, !!v?.tray && !!v?.auto);
  }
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

/** Runs the workflow on the files; returns the ones that failed (for Run them again). */
async function runFlow(f: Workflow, inputs: { name: string; bytes: Uint8Array }[], log: (s: string) => void, openRes: boolean, panel: (html: string) => void, stop: { now: boolean }, hashes?: Record<string, string>): Promise<{ name: string; bytes: Uint8Array }[]> {
  // run by hand: an Add password step with no password yet this session asks for it now (kept in memory only)
  if (f.steps.some(s => s.step === 'protect') && !sessionPasswords.get(f.id)) {
    const v = await askForm(t('{name}: password', { name: f.name }), [{ k: 'text', id: 'pw', label: t('Password to open the results'), value: '', password: true }, { k: 'note', text: t('Kept only until PDFBrick closes; never saved with the workflow.') }], t('Run'));
    if (!v || !String(v.pw ?? '')) { log(t('Not run: the Add password step needs a password.')); return []; }
    sessionPasswords.set(f.id, String(v.pw));
  }
  const started = Date.now();
  log(tn(inputs.length, '— {name}: {n} file —', '— {name}: {n} files —', { name: f.name }));
  // a file changed since the dry run is checked again, and said
  if (hashes) {
    const [{ hash }, { checkFile }, { appProbe }, { itemFromFile: mk }] = await Promise.all([import('../bricks/safe'), import('../bricks/dryrun'), import('../bricks/probe'), import('../bricks/builders')]);
    for (const x of inputs) if (hashes[x.name] && hashes[x.name] !== await hash(x.bytes)) {
      const c = await checkFile(mk(x.name, x.bytes.length, async () => x.bytes, 'h', x.bytes.subarray(0, 8)), appProbe);
      log(t('{name}: changed since the dry run; checked again: {result}', { name: x.name, result: c.mark === 'full' ? t('reads fully') : c.why.join('; ') }));
    }
  }
  const [{ runFlow: run }, { itemFromFile }, { studioFlow, moduleSource }, U, { logRun }] = await Promise.all([import('../bricks/run'), import('../bricks/builders'), import('../bricks/studio-flow'), import('./bricks-ui'), import('./runlog')]);
  let seq = 0;
  const items = inputs.map((x, i) => itemFromFile(x.name, x.bytes.length, async () => x.bytes, `i${i}`, x.bytes.subarray(0, 8)));
  let r: Awaited<ReturnType<typeof run>>;
  try { r = await run(studioFlow(f), items, { log, renderer, flowId: f.id, stop, id: () => `s${seq++}` }, moduleSource); }
  catch (e) { const why = stepWhy(e, t('the workflow')); log(t('Stopped: {why}', { why })); inputs.forEach(x => logRun({ at: Date.now(), flow: f.name, file: x.name, ok: false, result: said(x.name, why), outputs: [], ms: Date.now() - started, source: 'manual' })); return inputs; }
  r.notes.forEach(log);
  r.review.forEach(v => log(t('Not done: {files}: {why}', { files: v.files.join(', '), why: v.why })));
  let files = await Promise.all(r.outputs.map(async o => ({ name: o.name, bytes: await o.read() })));
  const fatal = !!r.stopped && r.stopped !== 'stopped by you';
  if (fatal || (f.allOrNothing && r.review.length)) { files = []; log(fatal ? t('Stopped: {why}', { why: r.stopped! }) : t('Nothing written: a file failed, and this workflow is all or nothing.')); }
  // one line in the run log per input file, with only what came from it
  inputs.forEach(x => {
    const rv = r.review.find(v => v.files.includes(x.name));
    logRun({ at: Date.now(), flow: f.name, file: x.name, ok: !rv && !fatal, result: rv ? said(x.name, rv.why) : fatal ? r.stopped! : t('Done'), outputs: files.length ? r.outputs.filter(o => o.sources.some(s => s.file === x.name)).map(o => o.name) : [], ms: Date.now() - started, source: 'manual' });
  });
  const failed = inputs.filter(x => r.review.some(v => v.files.includes(x.name)));
  panel(U.runPanel(r, files.map(x => x.name), failed.length ? tn(failed.length, 'Fix the file, then run it again.', 'Fix the files, then run only these {n} again.') : ''));
  if (!files.length) { log(t('Nothing left to save.')); return failed; }
  const pdfs = files.filter(x => /\.pdf$/i.test(x.name)), other = files.filter(x => !/\.pdf$/i.test(x.name));
  if (openRes && pdfs.length) {
    const { openFiles } = await import('../app/actions');
    await openFiles(pdfs);
    state.workspace = 'home'; refresh('chrome', 'workspace', 'status');
  }
  const save = openRes ? other : files;
  if (save.length === 1) download(save[0].name, save[0].bytes);
  else if (save.length) {
    const { zipSync } = await import('fflate');
    // two results with one name are both kept: the second is "name (2).ext"
    const named = new Map<string, Uint8Array>(), taken = new Set<string>(); /* Windows sees A.pdf and a.pdf as one name */
    for (const x of save) { const m = /^(.*?)(\.[^.]*)?$/.exec(x.name)!; let n = x.name; for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${m[1]} (${k})${m[2] ?? ''}`; taken.add(n.toLowerCase()); named.set(n, x.bytes); }
    download(`${f.name}.zip`, zipSync(Object.fromEntries(named), { level: 0 }), 'application/zip');
  }
  log(t('Done in {n} s.', { n: Math.round((Date.now() - started) / 100) / 10 }));
  return failed;
}

/** Runs the workflow on every file in a folder (desktop app): results to a folder you pick, originals into Done, or
 *  Review with the reason, inside the folder. The same runner as watched folders and the command line. */
async function runOnFolder(f: Workflow, log: (s: string) => void, panel: (html: string) => void, stop: { now: boolean }, hashes?: Record<string, string>, dirs?: { inDir: string; outDir: string }): Promise<{ inDir: string; outDir: string } | null> {
  const W = await import('./watch');
  let inDir = dirs?.inDir ?? null, outDir = dirs?.outDir ?? null;
  if (!inDir) { toast(t('Pick the folder whose files to run.')); inDir = await W.pickFolder().catch(e => { toast(String(e), 'bad'); return null; }); }
  if (!inDir) return null;
  if (!outDir) { toast(t('Now pick the folder for the results.')); outDir = await W.pickFolder().catch(e => { toast(String(e), 'bad'); return null; }); }
  if (!outDir) return null;
  const why = W.loopProblem({ flowId: f.id, inDir, outDir }, []);
  if (why) { toast(why, 'bad'); return null; }
  const [{ runFolder }, { appDisk }, { studioFlow, moduleSource }, { appProbe }, U, { logRun }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk'), import('../bricks/studio-flow'), import('../bricks/probe'), import('./bricks-ui'), import('./runlog'), import('../bricks/builders')]);
  const t0 = Date.now();
  let seq = 0;
  log(t('— {name}: {folder} —', { name: f.name, folder: inDir }));
  try {
    const r = await runFolder(appDisk(), { inDir, outDir, flow: studioFlow(f), modules: moduleSource, hashes, allOrNothing: f.allOrNothing, probe: appProbe, ctx: { log, renderer, flowId: f.id, stop, id: () => `f${seq++}` } });
    r.notes.forEach(log);
    r.wrote.forEach(w => log(t('Wrote {file}', { file: w })));
    for (const n of r.taken) { const rv = r.review.find(x => x.files.includes(n)); logRun({ at: Date.now(), flow: f.name, file: n, ok: !rv, result: rv ? rv.why : t('Done'), outputs: rv ? [] : r.wrote, ms: Date.now() - t0, source: 'manual' }); }
    panel(U.runPanel(r, r.wrote, r.review.length ? t('They are in Review, each with its reason. Fix them, then:') : ''));
  } catch (e) { log(t('Stopped: {why}', { why: (e as Error).message })); }
  return { inDir, outDir };
}

/** Opens a .brickflow file as a new workflow. Checked first: anything PDFBrick does not know is refused, and a flow
 *  file never brings folders with it (they are picked when it runs). */
async function importFlow() {
  const [file] = await new Promise<{ name: string; bytes: Uint8Array }[]>(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.brickflow,.brickmodule,application/json';
    i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
    i.click();
  });
  if (!file) return;
  const { workflowFrom } = await import('../bricks/studio-flow');
  try {
    const w = workflowFrom(new TextDecoder().decode(file.bytes), crypto.randomUUID());
    const flows = load(); flows.push(w); save(flows);
    toast(t('Opened {name}. Pick it on the left.', { name: w.name }));
    document.querySelector('.studio')?.remove(); openStudio();
  } catch (e) { toast(t('Not opened: {why}', { why: (e as Error).message }), 'bad'); }
}
