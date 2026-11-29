// Workflow Studio: build a chain of steps once, run it on any number of files.
import { PDFDocument } from 'pdf-lib';
import { controller, renderer, state, refresh } from '../app/state';
import { esc, toast, download, readFiles } from '../app/dom';
import { askForm } from '../app/form';
import { STEPS, EXAMPLES, type Workflow, type Params } from './steps';

const KEY = 'pdfbrick.workflows';
// ready-made workflows added in a later version are offered once (appended); one the person deleted stays deleted
const OFFERED = 'pdfbrick.workflows.offered';
const load = (): Workflow[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!Array.isArray(v)) { localStorage.setItem(OFFERED, JSON.stringify(EXAMPLES.map(e => e.id))); return structuredClone(EXAMPLES); }
    const offered: string[] = JSON.parse(localStorage.getItem(OFFERED) || '["ex-share","ex-archive","ex-confidential"]');
    const fresh = EXAMPLES.filter(e => !offered.includes(e.id) && !v.some((w: Workflow) => w.id === e.id));
    if (fresh.length) localStorage.setItem(OFFERED, JSON.stringify([...offered, ...fresh.map(e => e.id)]));
    return [...v, ...structuredClone(fresh)];
  } catch { return structuredClone(EXAMPLES); }
};
const save = (w: Workflow[]) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { toast('Workflows could not be saved on this computer.', 'bad'); } };

export function openStudio() {
  let flows = load(), cur = flows[0]?.id ?? '';
  const el = document.createElement('div');
  el.className = 'studio';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Workflow Studio');
  document.body.append(el);
  const get = () => flows.find(f => f.id === cur);
  const draw = () => {
    const f = get();
    el.innerHTML = `<header><b>Workflow Studio</b><span class="hint">Chain tools once, run them on many files: PDFs, pictures, workbooks, Office and text files (each becomes a PDF first). Everything runs on this computer.</span><div class="spacer"></div><button class="secondary press" data-close>Close</button></header>
      <div class="sbody">
        <nav class="flows" aria-label="Workflows">${flows.map(w => `<button data-flow="${w.id}" aria-current="${w.id === cur}">${esc(w.name)}<small>${w.steps.length} step${w.steps.length === 1 ? '' : 's'}</small></button>`).join('')}
          <button class="secondary press" data-new>New workflow</button></nav>
        <main>${f ? `
          <div class="fhead"><input data-name value="${esc(f.name)}" aria-label="Workflow name"><button class="iconbtn" data-del title="Delete workflow" aria-label="Delete workflow">✕</button></div>
          <ol class="steps">${f.steps.map((s, i) => { const d = STEPS.find(x => x.id === s.step)!; return `<li><span class="num">${i + 1}</span><div><b>${esc(d.label)}</b><small>${esc(d.summary(s.params))}</small></div>
            <button class="secondary press" data-edit="${i}">Settings</button><button class="iconbtn" data-up="${i}" aria-label="Move up">↑</button><button class="iconbtn" data-down="${i}" aria-label="Move down">↓</button><button class="iconbtn" data-rm="${i}" aria-label="Remove step">✕</button></li>`; }).join('') || '<li class="hint">No steps yet. Add the first one below.</li>'}</ol>
          <div class="addstep"><select data-add aria-label="Add a step"><option value="">Add a step…</option>${STEPS.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select></div>
          <div class="runbar"><span>Run on</span>
            <button class="secondary press" data-run="open" ${controller.list().length ? '' : 'disabled'}>The ${controller.list().length} open file${controller.list().length === 1 ? '' : 's'}</button>
            <button class="primary press" data-run="pick">Choose files…</button>
            <label class="chk"><input type="checkbox" data-openres> Open results here instead of downloading</label></div>
          <pre class="log" aria-live="polite"></pre>` : '<p class="hint">Make a workflow to start.</p>'}</main></div>`;
  };
  draw();
  const log = (s: string) => { const l = el.querySelector('.log'); if (l) { l.textContent += s + '\n'; l.scrollTop = l.scrollHeight; } };
  el.addEventListener('change', e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement, f = get();
    if (!f) return;
    if (t.matches('[data-name]')) { f.name = t.value.trim() || 'Workflow'; save(flows); draw(); }
    if (t.matches('[data-add]') && t.value) { const d = STEPS.find(s => s.id === t.value)!; f.steps.push({ step: d.id, params: structuredClone(d.defaults) }); save(flows); draw(); }
  });
  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const ds = b.dataset, f = get();
    if (ds.close !== undefined) { el.remove(); return; }
    if (ds.flow) { cur = ds.flow; draw(); return; }
    if (ds.new !== undefined) { const w: Workflow = { id: crypto.randomUUID(), name: 'New workflow', steps: [] }; flows.push(w); cur = w.id; save(flows); draw(); return; }
    if (!f) return;
    if (ds.del !== undefined && confirm(`Delete the workflow "${f.name}"?`)) { flows = flows.filter(w => w !== f); cur = flows[0]?.id ?? ''; save(flows); draw(); return; }
    const i = Number(ds.edit ?? ds.up ?? ds.down ?? ds.rm);
    if (ds.up !== undefined && i > 0) [f.steps[i - 1], f.steps[i]] = [f.steps[i], f.steps[i - 1]];
    if (ds.down !== undefined && i < f.steps.length - 1) [f.steps[i + 1], f.steps[i]] = [f.steps[i], f.steps[i + 1]];
    if (ds.rm !== undefined) f.steps.splice(i, 1);
    if (ds.edit !== undefined) { const s = f.steps[i], d = STEPS.find(x => x.id === s.step)!; const v = await askForm(d.label, d.fields(s.params), 'Save'); if (v) s.params = { ...s.params, ...v } as Params; }
    if (ds.up !== undefined || ds.down !== undefined || ds.rm !== undefined || ds.edit !== undefined) { save(flows); draw(); return; }
    if (ds.run) {
      if (!f.steps.length) { toast('Add a step first.'); return; }
      const inputs = ds.run === 'open' ? controller.list().map(d => ({ name: d.name, bytes: controller.current(d.id).bytes })) : await pick();
      if (!inputs.length) return;
      const openRes = (el.querySelector('[data-openres]') as HTMLInputElement).checked;
      el.querySelectorAll<HTMLButtonElement>('[data-run]').forEach(x => (x.disabled = true));
      try { await runFlow(f, inputs, log, openRes); } finally { el.querySelectorAll<HTMLButtonElement>('[data-run]').forEach(x => (x.disabled = false)); }
    }
  });
}

function pick(): Promise<{ name: string; bytes: Uint8Array }[]> {
  return new Promise(res => {
    // any file: each becomes a PDF before the steps run (inputs.ts)
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
    i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
    i.click();
  });
}

async function runFlow(f: Workflow, inputs: { name: string; bytes: Uint8Array }[], log: (s: string) => void, openRes: boolean) {
  const started = Date.now();
  log(`— ${f.name}: ${inputs.length} file${inputs.length === 1 ? '' : 's'} —`);
  // every file a PDF first: pictures, workbooks, Office files and plain text are turned into pages
  const { asPdf } = await import('./inputs');
  let files: { name: string; bytes: Uint8Array }[] = [];
  for (const x of inputs) {
    const r = await asPdf(x);
    if (typeof r === 'string') { log(r); continue; }
    if (r.name !== x.name) log(`${x.name}: made into ${r.name}`);
    files.push({ ...r });
  }
  if (!files.length) { log('Nothing to run the steps on.'); return; }
  for (const s of f.steps) {
    const d = STEPS.find(x => x.id === s.step)!;
    if (d.id === 'merge') {
      const out = await PDFDocument.create();
      const marks: { title: string; page: number; level: number }[] = [];
      for (const x of files) {
        const src = await PDFDocument.load(x.bytes, { updateMetadata: false });
        marks.push({ title: x.name.replace(/\.[^.]+$/, ''), page: out.getPageCount(), level: 0 });
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      }
      let merged = await out.save();
      // a bookmark at the first page of each file, so the merged PDF can be found through
      if (s.params.marks && marks.length > 1) { const { writeMarks } = await import('../tools/_bookmarks'); merged = await writeMarks(renderer, merged, marks); }
      files = [{ name: `${String(s.params.name || 'Combined')}.pdf`, bytes: merged }];
      log(`Merged into ${files[0].name}`);
      continue;
    }
    const next = [];
    for (const x of files) {
      log(`${x.name}: ${d.label}…`);
      try { next.push({ name: x.name, bytes: await d.run!(x.bytes, s.params, { renderer, name: x.name, log }) }); }
      catch (e) { log(`${x.name}: stopped at "${d.label}": ${(e as Error).message}`); }
    }
    files = next;
  }
  if (!files.length) { log('Nothing left to save.'); return; }
  if (openRes) {
    const { openFiles } = await import('../app/actions');
    await openFiles(files);
    state.workspace = 'home'; refresh('chrome', 'workspace', 'status');
  } else if (files.length === 1) download(files[0].name.replace(/(\.pdf)?$/i, '-done.pdf'), files[0].bytes);
  else {
    const { zipSync } = await import('fflate');
    download(`${f.name}.zip`, zipSync(Object.fromEntries(files.map(x => [x.name.replace(/(\.pdf)?$/i, '.pdf'), x.bytes])), { level: 0 }), 'application/zip');
  }
  log(`Done in ${Math.round((Date.now() - started) / 100) / 10} s.`);
}
