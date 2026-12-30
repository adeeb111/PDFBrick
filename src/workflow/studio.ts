// Workflow Studio: build a stack of bricks once, run it on any number of files.
import { onLinux } from '../core/system';
import { backCrumb } from '../app/nav';
import { addSheetTab, showTabOf } from '../app/sheet-tabs';
import { controller } from '../app/state';
import { esc, toast, download } from '../app/dom';
import { askForm, ask } from '../app/form';
import { STEPS, plainWhy, pwFields, signFields, takePw, takeSigner, type Workflow, type WorkStep } from './steps';
import { loadFlows, save } from './store';
import type { Again, Checked, Input, Screen } from './studio-run';
import { t, tn, currentLang } from '../i18n/i18n';

const desk = () => '__TAURI_INTERNALS__' in window;
let openRes = false; /* Open results here: kept while PDFBrick is open */

/** A flow made in the chat (Ask PDFBrick), opened here with its files: shown with its dry run, and run at once when Run
 *  was pressed there. One way to run a flow, so results, the run log and what Ask learns are the same. */
export interface Handed { name: string; steps: WorkStep[]; asked: string; files: Input[]; run: boolean }
let handed: Handed | null = null, take: () => void = () => undefined;
export function openStudioWith(o: Handed) { handed = o; openStudio(); take(); }

export function openStudio() {
  // one Studio at a time: two would each save their own copy of the workflows
  const there = document.querySelector<HTMLElement>('.wfstudio');
  if (there) { showTabOf(there); there.focus(); return; }
  let flows = loadFlows(), cur = flows[0]?.id ?? '';
  const opener = document.activeElement as HTMLElement | null;
  const el = document.createElement('div');
  el.className = 'studio wfstudio'; el.tabIndex = -1;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('Workflow Studio'));
  document.body.append(el);
  /* a tab beside the open files (a workflow is kept as it is changed, so it is never unsaved); a run goes on behind another tab */
  addSheetTab(el, () => t('Workflow Studio'), () => false, '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="12" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8.5 6H12v12H8.5M12 12h3.5"/>', '');
  type Loaded = { U: typeof import('./bricks-ui'); B: typeof import('../bricks/studio-flow'); R: typeof import('./studio-run'); W: typeof import('./watch'); brick: typeof import('../bricks/registry')['brick'] };
  let L: Loaded | null = null, broken = '';
  /** The run or dry run going on now: until it ends only Stop, the Run log and Close work. */
  let job: { stop: { now: boolean }; done: Promise<void> } | null = null;
  let checked: Checked | null = null, again: Again | null = null, panelHtml = '', logText = '';
  /* the ask bar: one element kept across redraws, so what is being typed is never lost; the files given with a request, and the workflow made for them */
  let askEl: HTMLElement | null = null, given: { flow: string; files: Input[] } = { flow: '', files: [] };

  const get = () => flows.find(f => f.id === cur);
  const panel = (html: string) => { panelHtml = html; const h = el.querySelector('.bpanelhost'); if (h) h.innerHTML = html; };
  const log = (s: string) => { logText = `${logText}${s}\n`.slice(-200_000); const l = el.querySelector('.log'); if (l) fillLog(l, logText); };

  const head = () => `<header>${backCrumb(t('Workflow Studio'))}<span class="hint">${esc(t('Stack bricks once, run them on any files. Each brick does its part on the files it understands and passes the rest on. Everything runs on this computer.'))}</span><div class="spacer"></div><button class="secondary press" data-runlog>${esc(t('Run log'))}</button><button class="secondary press" data-close>${esc(t('Close'))}</button></header>`;
  /** Redraws, with the keyboard where it was (or on `focus`). */
  const draw = (focus?: string) => {
    const at = document.activeElement as HTMLElement | null, key = at && el.contains(at) ? [...at.attributes].find(a => a.name.startsWith('data-')) : undefined;
    const want = focus ?? (key ? `[${key.name}="${CSS.escape(key.value)}"]` : '');
    const was = el.querySelector('.log'), follow = !was || was.scrollHeight - was.scrollTop - was.clientHeight < 24, top = was?.scrollTop ?? 0;
    el.innerHTML = head() + (L ? body(L) : `<p class="hint wfwait" role="status">${esc(broken || t('Loading…'))}</p>`);
    if (askEl) { el.querySelector('main')?.prepend(askEl); if (!job) askEl.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach(x => { x.disabled = false; }); }
    const l = el.querySelector('.log'); if (l) fillLog(l, logText, follow, top);
    if (job) lock();
    if (want) (el.querySelector<HTMLElement>(want) ?? el.querySelector<HTMLElement>('[data-add]') ?? el).focus();
  };
  const body = ({ U, B }: Loaded) => {
    const f = get(), latest = B.latestModules(), open = controller.list().length, mine = f && given.flow === f.id ? given.files.length : 0;
    const step = (s: WorkStep, i: number) => {
      const upd = s.module ? latest.find(m => m.name === s.module) : undefined, missing = !!s.module && !B.keptModules().some(m => m.name === s.module && m.version === s.version), name = U.stepLabel(s);
      const icon = (what: string, label: string, sign: string, off = false) => `<button class="iconbtn" data-${what}="${i}" aria-label="${esc(`${label}: ${name}`)}" title="${esc(label)}" ${off ? 'disabled' : ''}>${sign}</button>`;
      return `<li draggable="true" data-i="${i}"><span class="num" aria-hidden="true">${i + 1}</span><div><b>${esc(name)}</b><small>${esc(U.stepSummary(s))}</small>${U.stepChips(s, missing)}</div><span class="sbtns">
        ${upd && upd.version !== s.version ? `<button class="secondary press" data-upd="${i}" title="${esc(t('A newer version of this brick is saved; this workflow keeps the one it was built with until you take the new one'))}">${esc(t('Update available'))}</button>` : ''}
        <button class="secondary press" data-edit="${i}" aria-label="${esc(`${t('Settings')}: ${name}`)}">${esc(t('Settings'))}</button>${icon('up', t('Move up'), '↑', !i)}${icon('down', t('Move down'), '↓', i === f!.steps.length - 1)}${icon('rm', t('Remove brick'), '✕')}</span></li>`;
    };
    return `<div class="sbody">
        <nav class="flows" aria-label="${esc(t('Workflows'))}">${flows.map(w => `<button data-flow="${esc(w.id)}" aria-current="${w.id === cur}"><span dir="auto">${esc(w.name)}</span><small>${esc(tn(w.steps.length, '{n} step', '{n} steps'))}</small></button>`).join('')}
          <button class="secondary press" data-new>${esc(t('New workflow'))}</button><button class="secondary press" data-import>${esc(t('Open a workflow or brick file…'))}</button></nav>
        <main>${f ? `
          <div class="fhead"><input data-name value="${esc(f.name)}" maxlength="120" dir="auto" aria-label="${esc(t('Workflow name'))}"><button class="secondary press" data-fold title="${esc(t('Save this stack as one brick you can add to any workflow'))}">${esc(t('Fold into a brick'))}</button><button class="secondary press" data-export title="${esc(t('Save it as a .brickflow file, to run with pdfbrick run or share'))}">${esc(t('Save as .brickflow'))}</button>${desk() && !onLinux() ? `<button class="secondary press" data-schedule title="${esc(t('Run it on a folder every few minutes with Windows Task Scheduler'))}">${esc(t('Schedule…'))}</button>` : ''}<button class="iconbtn" data-del title="${esc(t('Delete workflow'))}" aria-label="${esc(t('Delete workflow'))}">✕</button></div>
          <ol class="steps">${f.steps.map(step).join('') || `<li class="hint">${esc(t('No bricks yet. Add the first one below.'))}</li>`}</ol>
          <div class="addstep"><select data-add aria-label="${esc(t('Add a brick'))}">${U.addOptions(latest)}</select></div>
          <div class="runbar"><span>${esc(t('Run on'))}</span>
            <button class="secondary press" data-run="open" ${open ? '' : 'disabled'}>${esc(tn(open, 'The {n} open file', 'The {n} open files'))}</button>
            ${mine ? `<button class="primary press" data-run="asked">${esc(tn(mine, 'The file you gave', 'The {n} files you gave'))}</button>` : ''}
            <button class="${mine ? 'secondary' : 'primary'} press" data-run="pick">${esc(t('Choose files…'))}</button>
            ${desk() ? `<button class="secondary press" data-run="folder" title="${esc(t('Take every file in a folder; originals move to Done or Review'))}">${esc(t('A folder…'))}</button>` : ''}
            <button class="secondary press" data-dry="files" title="${esc(t('See what each brick would do, without moving or writing anything'))}">${esc(t('Dry run…'))}</button>
            ${desk() ? `<button class="secondary press" data-dry="folder" title="${esc(t('See what each brick would do, without moving or writing anything'))}">${esc(t('Dry run on a folder…'))}</button>` : ''}
            <button class="secondary press" data-stop hidden>${esc(t('Stop'))}</button>
            <label class="chk"><input type="checkbox" data-openres ${openRes ? 'checked' : ''}> ${esc(t('Open results here instead of downloading'))}</label>
            <label class="chk"><input type="checkbox" data-aon ${f.allOrNothing ? 'checked' : ''}> ${esc(t('All or nothing: if any file fails, write nothing'))}</label></div>
          <div class="bpanelhost">${panelHtml}</div>
          <div class="watchhost">${watchRow(f)}</div>
          <pre class="log" aria-live="polite" tabindex="0" aria-label="${esc(t('What the run said'))}"></pre>` : `<p class="hint">${esc(t('Make a workflow to start.'))}</p>`}</main></div>`;
  };

  /** The watched-folder line under a workflow: what it watches and how it goes, or how to start (desktop app only). */
  const watchRow = (f: Workflow) => {
    const W = L!.W, w = W.watches().find(x => x.flowId === f.id);
    if (!w) return `<div class="watchrow"><span>${esc(desk() ? t('Run it by itself on every file put in a folder, while PDFBrick is open.') : t('Watched folders work in the desktop app.'))}</span><button class="secondary press" data-watch ${desk() ? '' : 'disabled'}>${esc(t('Watch a folder…'))}</button></div>`;
    const s = W.watchState(f.id);
    const now = W.isPaused() ? t('Paused: resume from the PDFBrick icon in the tray.') : s?.problem ? t('Not running now: {why}', { why: s.problem }) : s?.working ? t('Running…')
      : [s?.last ? t('Last run {when}: {done} done, {bad} in Review.', { when: new Date(s.last.at).toLocaleTimeString(currentLang()), done: s.last.done, bad: s.last.bad }) : '', s?.note ? t('Waiting: {why}', { why: s.note }) : ''].filter(Boolean).join(' ');
    return `<div class="watchrow on"><span>${t('Watching {folder}: results go to {results}. Each original moves to Processing while it runs, then to Done (or Review, with the reason) inside the watched folder.', { folder: `<b dir="auto">${esc(W.shown(w.inDir))}</b>`, results: `<b dir="auto">${esc(W.shown(w.outDir))}</b>` })}${now ? `<em class="${s?.problem && !W.isPaused() ? 'bad' : ''}" role="status">${esc(now)}</em>` : ''}</span><button class="secondary press" data-tray title="${esc(t('A PDFBrick icon in the tray keeps the folders running while the window is closed'))}">${esc(W.trayOn() ? t('Tray: on') : t('Tray: off'))}</button><button class="secondary press" data-retrywatch title="${esc(t('Put the files in Review back into the folder, to run them again'))}">${esc(t('Retry Review'))}</button><button class="secondary press" data-unwatch>${esc(t('Stop watching'))}</button></div>`;
  };
  const onWatch = () => {
    const f = get(), h = el.querySelector('.watchhost');
    if (!L || !f || !h) return;
    const html = watchRow(f), at = document.activeElement, key = h.contains(at) ? [...at!.attributes].find(a => a.name.startsWith('data-'))?.name : '';
    if (h.innerHTML !== html) { h.innerHTML = html; if (job) lock(); if (key) h.querySelector<HTMLElement>(`[${key}]`)?.focus(); }
  };

  /** While a run goes on, nothing it uses can be changed. */
  const lock = () => {
    el.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('.sbody button, .sbody input, .sbody select').forEach(x => { x.disabled = !x.matches('[data-stop]'); });
    el.querySelectorAll<HTMLElement>('.steps li').forEach(x => { x.draggable = false; });
    const b = el.querySelector<HTMLButtonElement>('[data-stop]'); if (b) { b.hidden = false; b.disabled = job!.stop.now; }
  };
  /** One thing at a time: a run, a dry run, or anything that picks files or folders for one. */
  const work = (what: (s: Screen) => Promise<unknown>) => {
    if (job) return;
    const stop = { now: false }, start = document.activeElement as HTMLElement | null, key = start?.dataset.run ? `[data-run="${start.dataset.run}"]` : start?.dataset.dry ? `[data-dry="${start.dataset.dry}"]` : undefined;
    const done = Promise.resolve().then(() => what({ log, panel, stop })).then(() => undefined, e => { const why = plainWhy(e); log(t('Stopped: {why}', { why })); toast(why, 'bad'); })
      .finally(() => { job = null; if (el.isConnected) draw(key); });
    job = { stop, done };
    lock();
  };
  /** The workflow changed: saved, and what was said about the one before goes. */
  const changed = (focus?: string) => { checked = null; panelHtml = ''; save(flows); draw(focus); };
  const choose = (id: string) => { cur = id; checked = again = null; panelHtml = logText = ''; };

  let closing = false;
  const close = async () => {
    if (closing) return;
    if (job) {
      closing = true;
      const yes = await ask(t('The workflow is still running. Stop it and close? What is not done stays as it was.'), t('Stop and close'));
      closing = false;
      if (!yes) return;
      if (job) { job.stop.now = true; lock(); await job.done; }
    }
    /* a name being typed is kept (its change is saved as it loses focus) */
    if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    el.remove();
    document.removeEventListener('keydown', onKey, true); document.removeEventListener('pdfbrick-watch', onWatch); document.removeEventListener('pdfbrick-studio-done', finished);
    if (desk()) void L?.W.studioClosed();
    if (opener?.isConnected) opener.focus();
  };
  /* (asked for by the run itself, which is then still the job: it closes once the run has ended; in a tab it only stays behind the results) */
  const finished = () => { if (el.classList.contains('tabbed')) return; void (job?.done ?? Promise.resolve()).then(close); };
  /* Escape closes the studio, as it does Story (not in a tab: its × does); a dialog opened from it (step settings, Run log) closes first */
  const onKey = (e: KeyboardEvent) => {
    /* (behind another tab, or with the keyboard in the title bar above it, the key is not for it) */
    if (el.hidden || (el.classList.contains('tabbed') && e.target !== document.body && !el.contains(e.target as Node))) return;
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.dialog-wrap') || escapeClears(e, askEl) || el.classList.contains('tabbed')) return;
    e.stopPropagation(); e.preventDefault();
    void close();
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pdfbrick-watch', onWatch);
  document.addEventListener('pdfbrick-studio-done', finished);

  /* drag a brick to a new place (the arrows do the same from the keyboard) */
  let dragFrom = -1;
  el.addEventListener('dragstart', e => { const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-i]'); if (li && !job) { dragFrom = Number(li.dataset.i); e.dataTransfer?.setData('text/plain', String(dragFrom)); li.classList.add('dragging'); } });
  el.addEventListener('dragover', e => { if (dragFrom >= 0 && (e.target as HTMLElement).closest('li[data-i]')) e.preventDefault(); });
  el.addEventListener('drop', e => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-i]'), f = get();
    if (!li || !f || dragFrom < 0 || job) return;
    e.preventDefault();
    f.steps.splice(Number(li.dataset.i), 0, ...f.steps.splice(dragFrom, 1)); dragFrom = -1; changed();
  });
  el.addEventListener('dragend', () => { dragFrom = -1; el.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });

  /* (a name is kept as it is typed: reloading does not wait for the field to be left) */
  el.addEventListener('input', e => { const tg = e.target as HTMLInputElement, f = get(); if (f && L && !job && tg.matches('[data-name]') && tg.value.trim()) { f.name = tg.value.trim(); save(flows); } });
  el.addEventListener('change', e => {
    const tg = e.target as HTMLInputElement | HTMLSelectElement, f = get();
    if (!f || !L || job) return;
    if (tg.matches('[data-name]')) {
      f.name = tg.value.trim() || t('Workflow'); tg.value = f.name; save(flows);
      /* only the name in the list changes: the keyboard stays where it went */
      const n = el.querySelector(`[data-flow="${CSS.escape(f.id)}"] span`); if (n) n.textContent = f.name;
    }
    if (tg.matches('[data-aon]')) { f.allOrNothing = (tg as HTMLInputElement).checked || undefined; save(flows); }
    if (tg.matches('[data-openres]')) openRes = (tg as HTMLInputElement).checked;
    if (!tg.matches('[data-add]') || !tg.value) return;
    const name = tg.value.startsWith('module:') ? tg.value.slice(7) : '', m = name ? L.B.latestModules().find(x => x.name === name) : undefined, d = name ? undefined : L.brick(tg.value);
    if (m) f.steps.push({ step: 'module', params: {}, module: name, version: m.version });
    else if (d) f.steps.push({ step: d.id, params: structuredClone(d.defaults) });
    else { toast(t('That brick is no longer here.'), 'bad'); tg.value = ''; return; }
    changed('[data-add]');
  });

  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (b) void act(b.dataset).catch(err => toast(plainWhy(err), 'bad'));
  });
  async function act(ds: DOMStringMap) {
    if (ds.close !== undefined) return close();
    if (!L) return;
    const { U, B, R, W } = L, f = get();
    if (ds.runlog !== undefined) return (await import('./runlog-ui')).showRunLog();
    if (ds.stop !== undefined) { if (job) { job.stop.now = true; lock(); log(t('Stopping after the file it is on…')); } return; }
    if (job) return;
    if (ds.flow) { choose(ds.flow); return draw(); }
    if (ds.new !== undefined) { const w: Workflow = { id: crypto.randomUUID(), name: t('New workflow'), steps: [] }; flows.push(w); choose(w.id); return changed('[data-name]'); }
    if (ds.import !== undefined) return importFiles(L);
    if (!f) return;
    if (ds.retry !== undefined && again) { const last = again; return work(async s => { again = ('files' in last ? await R.runOnFiles(f, last.files, s, openRes, checked) : await R.runOnFolder(f, s, checked, last)) ?? again; }); }
    if (ds.retrywatch !== undefined) {
      const w = W.watches().find(x => x.flowId === f.id);
      if (!w) return;
      const [{ retryReview }, { appDisk }] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk')]);
      const back = await retryReview(appDisk(), w.inDir, W.heldHere);
      if (back.length) W.lookSoon(f.id);
      toast(!back.length ? t('Review is empty.') : W.isPaused() ? tn(back.length, '{n} file is back in the watched folder. Watching is paused: it runs once you resume it from the tray.', '{n} files are back in the watched folder. Watching is paused: they run once you resume it from the tray.')
        : tn(back.length, '{n} file is back in the watched folder and runs again in a few seconds.', '{n} files are back in the watched folder and run again in a few seconds.'));
      return;
    }
    if (ds.watch !== undefined) { await setUpWatch(f, W); return draw(); }
    if (ds.fold !== undefined) { await fold(f, L); return draw(); }
    if (ds.upd !== undefined) { const s = f.steps[Number(ds.upd)], m = B.latestModules().find(x => x.name === s.module); if (m) { s.version = m.version; changed(`[data-edit="${ds.upd}"]`); toast(t('{name} now uses the newest version. Its Settings can go back to an older one.', { name: s.module! })); } return; }
    if (ds.fix !== undefined) { const ok = checked && U.applyFix(f, checked.dry.fixes[Number(ds.fix)]); changed('[data-dry]'); toast(ok ? t('Done. Run the dry run again to check.') : t('The workflow changed since: run the dry run again.')); return; }
    if (ds.schedule !== undefined) return schedule(f, L);
    if (ds.tray !== undefined) { await W.setTray(!W.trayOn()); toast(W.trayOn() ? t('Watched folders keep running when the window is closed (PDFBrick icon in the tray).') : t('Watching stops when the window closes.')); return onWatch(); }
    if (ds.unwatch !== undefined) { const w = W.watches().find(x => x.flowId === f.id); if (w && await ask(t('Stop watching {folder}? Its files stay where they are. To watch it again, pick both folders again.', { folder: W.shown(w.inDir) }), t('Stop watching'))) W.removeWatch(f.id); return draw('[data-watch]'); }
    if (ds.export !== undefined) return exportFlow(f, L);
    if (ds.del !== undefined) {
      // a workflow that watches a folder stops watching it when deleted: its folder is not left with files no one runs
      const w = W.watches().find(x => x.flowId === f.id);
      if (!await ask(w ? t('Delete the workflow "{name}"? It stops watching {folder}.', { name: f.name, folder: W.shown(w.inDir) }) : t('Delete the workflow "{name}"?', { name: f.name }))) return;
      if (w) W.removeWatch(f.id);
      flows = flows.filter(x => x !== f); choose(flows[0]?.id ?? ''); return changed('[data-new]');
    }
    const i = Number(ds.edit ?? ds.up ?? ds.down ?? ds.rm), s = f.steps[i];
    if (ds.up !== undefined && i > 0) { f.steps.splice(i - 1, 0, ...f.steps.splice(i, 1)); return changed(i > 1 ? `[data-up="${i - 1}"]` : '[data-down="0"]'); }
    if (ds.down !== undefined && i < f.steps.length - 1) { f.steps.splice(i + 1, 0, ...f.steps.splice(i, 1)); return changed(i + 2 < f.steps.length ? `[data-down="${i + 1}"]` : `[data-up="${i + 1}"]`); }
    if (ds.rm !== undefined) { f.steps.splice(i, 1); return changed(f.steps.length ? `[data-rm="${Math.min(i, f.steps.length - 1)}"]` : '[data-add]'); }
    if (ds.edit !== undefined && s) { if (await settings(f, s, L)) changed(`[data-edit="${i}"]`); return; }
    if (!ds.run && !ds.dry) return;
    if (!f.steps.length) { toast(t('Add a brick first.')); return; }
    if (ds.dry) return work(async () => { const c = await R.dryOn(f, ds.dry as 'files' | 'folder'); if (!c) return; checked = c; panel(U.dryPanel(c.dry)); log(U.dryLine(c.dry)); });
    runIt(f, L, ds.run!);
  }
  function runIt(f: Workflow, { R }: Loaded, on: string) {
    work(async scr => {
      const inputs = on === 'folder' ? [] : on === 'open' ? R.openInputs() : on === 'asked' ? given.files : await R.pick();
      const ran = on === 'folder' ? await R.runOnFolder(f, scr, checked) : inputs.length ? await R.runOnFiles(f, inputs, scr, openRes, checked) : null;
      again = ran ?? again;
      // what was changed in the flow Ask made, before it was run, teaches Ask (kept on this computer)
      if (ran && f.asked && f.proposed) { const a = await import('../agent/agent'); a.learn(f.asked.split('; ').at(-1)!, f.proposed, f.steps); }
    });
  }

  /** Opens .brickflow files as workflows, and .brickmodule files as folded bricks. Checked first: anything PDFBrick does
   *  not know is refused, and a flow file never brings folders with it (they are picked when it runs). */
  async function importFiles({ B, R }: Loaded) {
    const picked = (await R.pick('.brickflow,.brickmodule')).map(x => ({ name: x.name, text: new TextDecoder().decode(x.bytes) }));
    const bad = (name: string, e: unknown) => toast(t('{name} was not opened: {why}', { name, why: plainWhy(e) }), 'bad');
    // the folded bricks first, and those inside others before them: the workflows need them
    let left = picked.filter(x => /"pdfbrick"\s*:\s*"brickmodule"/.test(x.text));
    const flowFiles = picked.filter(x => !left.includes(x));
    for (let n = -1, why: unknown[] = []; left.length; ) {
      if (n === left.length) { left.forEach((x, i) => bad(x.name, why[i])); break; }
      n = left.length; why = [];
      const not: typeof left = [];
      for (const x of left) try { toast(t('▸ {name} is in the Add list, under My bricks.', { name: (await B.addModule(x.text)).name })); } catch (e) { not.push(x); why.push(e); }
      left = not;
    }
    for (const x of flowFiles) try { const w = B.workflowFrom(x.text, crypto.randomUUID()); flows.push(w); choose(w.id); toast(t('Opened {name}.', { name: w.name })); } catch (e) { bad(x.name, e); }
    if (picked.length) changed('[data-name]');
  }

  /** A flow Ask made: a new workflow, or the selected one changed by a follow-up. A run that is going on ends first. */
  const adopt = async (o: Omit<Handed, 'run'> & { followUp?: boolean; run?: boolean }) => {
    while (job) await job.done;
    if (!L || !el.isConnected) return;
    const now = get(), files = o.files.length ? o.files : o.followUp && given.flow === cur ? given.files : [];
    if (o.followUp && now?.asked) { now.steps = o.steps; now.asked = `${now.asked}; ${o.asked}`; now.proposed = structuredClone(o.steps); }
    else { const w: Workflow = { id: crypto.randomUUID(), name: o.name, steps: o.steps, asked: o.asked, proposed: structuredClone(o.steps) }; flows.push(w); choose(w.id); }
    given = { flow: cur, files };
    changed();
    const f = get()!, { U, R } = L;
    if (!files.length) return;
    if (o.run) runIt(f, L, 'asked');
    else work(async () => { const c = await R.dryOn(f, 'files', files); if (!c) return; checked = c; panel(U.dryPanel(c.dry)); log(U.dryLine(c.dry)); });
  };
  take = () => { if (!L || !handed || !el.isConnected) return; const h = handed; handed = null; void adopt(h); };

  void Promise.all([import('./bricks-ui'), import('../bricks/studio-flow'), import('./studio-run'), import('./watch'), import('../bricks/registry'), import('../agent/ask-ui')])
    .then(([U, B, R, W, { brick }, { askBar }]) => {
      L = { U, B, R, W, brick };
      askEl = askBar({ pick: () => R.pick(), last: () => { const f = get(); return f?.asked ? f.steps : undefined; }, adopt: o => void adopt(o) });
      draw(); take();
    }).catch(e => { L = null; broken = t('Workflow Studio could not start: {why}', { why: plainWhy(e) }); draw(); });
  draw();
  el.focus();
}

type Parts = { U: typeof import('./bricks-ui'); B: typeof import('../bricks/studio-flow'); brick: typeof import('../bricks/registry')['brick'] };

/** A brick's settings. True when they changed. */
/** The run log follows new lines only while it is scrolled to its end: someone reading higher up keeps their place. */
export function fillLog(l: Element, text: string, follow = l.scrollHeight - l.scrollTop - l.clientHeight < 24, top = l.scrollTop) {
  l.textContent = text;
  l.scrollTop = follow ? l.scrollHeight : top;
}

/** Escape in the Ask bar's box with text in it empties the box; only Escape in an empty one closes the studio. */
export function escapeClears(e: KeyboardEvent, bar: Element | null): boolean {
  const a = e.target;
  if (e.key !== 'Escape' || !bar || !(a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) || !bar.contains(a) || a.type === 'checkbox' || !a.value) return false;
  a.value = ''; a.dispatchEvent(new Event('input', { bubbles: true }));
  e.preventDefault(); e.stopPropagation();
  return true;
}

async function settings(f: Workflow, s: WorkStep, { U, B, brick }: Parts): Promise<boolean> {
  if (s.module) {
    const all = B.keptModules().filter(m => m.name === s.module).sort((a, b) => b.at - a.at), here = all.find(m => m.version === s.version);
    if (!all.length) { toast(t('This folded brick is not on this computer: open its .brickmodule file, or remove it.'), 'bad'); return false; }
    const v = await askForm(U.stepLabel(s), [
      { k: 'select', id: 'version', label: t('Version'), value: s.version ?? '', raw: true, options: [...(here ? [] : [[s.version ?? '', t('not on this computer')] as [string, string]]), ...all.map(m => [m.version, new Date(m.at).toLocaleString(currentLang())] as [string, string])] },
      { k: 'note', text: here?.from ? t('A folded brick keeps its own settings. To change them, change the workflow “{name}” it was folded from and fold it again.', { name: here.from }) : t('A folded brick keeps its own settings. To change them, change the workflow it was folded from and fold it again.') },
    ], t('Save'));
    if (!v || v.version === s.version) return false;
    s.version = String(v.version);
    return true;
  }
  const own = s.step === 'merge' ? STEPS.find(x => x.id === 'merge')!.fields(s.params) : brick(s.step)?.fields(s.params);
  if (!own) { toast(t('This PDFBrick does not have that brick: the workflow cannot run until it is removed'), 'bad'); return false; }
  const v = await askForm(U.stepLabel(s), [...own, ...(s.step === 'protect' ? pwFields(f.id) : s.step === 'sign-cert' ? signFields(f.id) : []), ...(s.step === 'merge' ? [] : U.extraFields(s))], t('Save')) as Record<string, unknown> | null;
  if (!v) return false;
  takePw(f.id, v);
  if (s.step === 'sign-cert') try { await takeSigner(f.id, v); } catch (e) { toast(t('The certificate was not kept: {why}.', { why: (e as Error).message }), 'bad'); }
  U.applyFields(s, v);
  return true;
}

async function fold(f: Workflow, { B }: Parts) {
  if (!f.steps.length) { toast(t('Add a brick first.')); return; }
  if (f.steps.some(s => s.step === 'sign-cert')) { toast(t('A brick that signs cannot be folded or saved as a file: your certificate is never saved. Run the workflow here.'), 'bad'); return; }
  if (f.steps.some(s => s.step === 'protect')) { toast(t('A brick with a password cannot be folded: its password is never saved.'), 'bad'); return; }
  const v = await askForm(t('Fold into a brick'), [{ k: 'text', id: 'name', label: t('Name of the brick'), value: f.name }, { k: 'note', text: t('Workflows that use it keep this version until you take a newer one.') }], t('Fold'));
  const name = String(v?.name ?? '').trim();
  if (!name) return;
  const had = B.latestModules().find(m => m.name === name);
  if (had && had.from !== f.name && !await ask(t('There is already a folded brick called “{name}”. Save this as its newer version? Workflows that use it keep the one they have until you take the new one.', { name }), t('Save as newer version'))) return;
  const k = await B.foldModule(f, name);
  toast(t('Folded into ▸ {name}. Add it to any workflow from the Add list.', { name: k.name }));
}

/** The flow as a file; with the folded bricks it uses, all in one .zip (pdfbrick run … --with NAME.brickmodule). */
async function exportFlow(f: Workflow, { U, B }: Parts) {
  if (!f.steps.length) { toast(t('Add a brick first.')); return; }
  // an Add password step's password is never saved, so a script could never run it: said now, not at every file
  if (f.steps.some(s => s.step === 'sign-cert')) { toast(t('A brick that signs cannot be folded or saved as a file: your certificate is never saved. Run the workflow here.'), 'bad'); return; }
  if (f.steps.some(s => s.step === 'protect')) { toast(t('This workflow has an Add password step, which cannot run from a file: its password is never saved. Remove the step to save it, or run the workflow here.'), 'bad'); return; }
  const [{ flowToText, expand }, { zipSync }] = await Promise.all([import('../bricks/flowfile'), import('fflate')]);
  const flow = B.studioFlow(f), enc = (s: string) => new TextEncoder().encode(s), name = `${U.fileOf(f.name)}.brickflow`;
  expand(flow, B.moduleSource); /* a folded brick that is missing is said here, not by whoever gets the file */
  const mods = B.modulesOf(f);
  if (!mods.length) { if (await download(name, enc(flowToText(flow)), 'application/json')) toast(t('Saved {file}. Run it with: pdfbrick run "{file}" FOLDER', { file: name })); return; }
  const files: Record<string, Uint8Array> = { [name]: enc(flowToText(flow)) }, withs: string[] = [];
  for (const m of mods) { let n = `${U.fileOf(m.name)}.brickmodule`; for (let k = 2; n in files; k++) n = `${U.fileOf(m.name)} (${k}).brickmodule`; files[n] = enc(m.text); withs.push(n); }
  files['Run.txt'] = enc(`pdfbrick run "${name}" FOLDER ${withs.map(w => `--with "${w}"`).join(' ')}\r\n`);
  if (await download(`${U.fileOf(f.name)}.zip`, zipSync(files), 'application/zip')) toast(t('Saved {file}: the workflow, the folded bricks it uses, and the line that runs it.', { file: `${U.fileOf(f.name)}.zip` }));
}

async function schedule(f: Workflow, { U, B }: Parts) {
  const mods = B.modulesOf(f).map(m => `${U.fileOf(m.name)}.brickmodule`);
  const v = await askForm(t('Run it on a schedule'), [
    { k: 'note', text: t('First save the workflow (Save as .brickflow) and put the file where it can stay. Then say where it is, and which folder to run it on.') },
    { k: 'text', id: 'flow', label: t('The .brickflow file, with its folder'), placeholder: `C:\\…\\${U.fileOf(f.name)}.brickflow`, required: true },
    { k: 'text', id: 'folder', label: t('The folder whose files to run'), placeholder: 'D:\\…', required: true },
  ], t('Make the command'));
  if (!v) return;
  const file = String(v.flow).trim().replace(/"/g, ''), folder = String(v.folder).trim().replace(/"/g, ''), full = /^([A-Za-z]:\\|\\\\[^\\]+\\[^\\]+)/;
  if (!full.test(file) || !/\.brickflow$/i.test(file) || !full.test(folder)) { toast(t('Give both in full, from the drive on, and the file’s name with .brickflow at its end.'), 'bad'); return; }
  const line = U.scheduleLine(f.name, file, folder, mods.map(m => file.replace(/[^\\]+$/, () => m)));
  if (U.tooLong(line)) { toast(t('Windows takes at most 261 characters for a scheduled command, and this is longer: use a folder with a shorter name.'), 'bad'); return; }
  const copy = await askForm(t('Run it on a schedule'), [
    { k: 'area', id: 'line', label: t('Command'), value: line, rows: 4, mono: true },
    { k: 'note', text: t('Copy it and paste it into a Command Prompt. It runs every 5 minutes while you are signed in, also when PDFBrick is closed; no administrator rights needed.') },
    { k: 'note', text: t('Results go to the folder’s Results folder; originals to Done, or Review with the reason. Delete the task with schtasks /Delete /TN "{name}".', { name: U.taskName(f.name) }) },
  ], t('Copy'));
  if (copy) await navigator.clipboard.writeText(line).then(() => toast(t('Copied.')), () => toast(t('The clipboard is not available here.'), 'bad'));
}

async function setUpWatch(f: Workflow, W: typeof import('./watch')) {
  if (!f.steps.length) { toast(t('Add a brick first.')); return; }
  const pick = (say: string) => { toast(say); return W.pickFolder(); };
  const inDir = await pick(t('First pick the folder to watch (files you put there are run).'));
  if (!inDir) return;
  const taken = W.watchedBy(inDir, f.id);
  const outDir = taken ? null : await pick(t('Now pick the folder for the results.'));
  if (taken) toast(t('Not watching: {why}', { why: t('Another workflow already watches this folder.') }), 'bad');
  if (!outDir) { await W.release(inDir); return; }
  try { W.addWatch({ flowId: f.id, inDir, outDir }); }
  catch (e) { toast(t('Not watching: {why}', { why: (e as Error).message }), 'bad'); await W.release(inDir, outDir); return; }
  toast(t('Watching {folder}. Files put there run through "{name}".', { folder: W.shown(inDir), name: f.name }));
  // asked until answered: keep watching while the window is closed (a PDFBrick icon in the tray), and start with Windows
  if (W.trayAsked()) return;
  const v = await askForm(t('Keep watching when PDFBrick is closed?'), [
    { k: 'note', text: t('Closing the window then hides it: a PDFBrick icon stays in the tray, the folders keep running, and the icon’s menu pauses or quits. Off: watching stops when the window closes.') },
    { k: 'check', id: 'tray', label: t('Keep watching when the window is closed'), value: false },
    { k: 'check', id: 'auto', label: (onLinux() ? t('Also start when you sign in (in the tray)') : t('Also start with Windows (in the tray)')), value: false },
  ], t('Save'));
  if (v) await W.setTray(!!v.tray || !!v.auto, !!v.auto);
}
