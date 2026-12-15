// Opens every tool on bill.pdf: what it shows, layout audit, errors, native windows it asked for. arg = "from-to" (indexes).
const A = await mod('app/actions.ts'), S = await mod('app/state.ts'), R = await mod('tools/registry.ts');
// no native windows or blocking pop-ups during the sweep: recorded instead
if (!window.__stubbed) {
  window.__stubbed = true; window.__native = [];
  const I = window.__TAURI_INTERNALS__;
  if (I && I.invoke) { const inv = I.invoke.bind(I); I.invoke = (cmd, args, o) => { if (/dialog\||print|scan|capture|open_path|shell\|/.test(cmd)) { __native.push(cmd); return Promise.resolve(null); } return inv(cmd, args, o); }; }
  window.confirm = m => { __native.push('confirm: ' + String(m).slice(0, 80)); return false; };
  window.alert = m => { __native.push('alert: ' + String(m).slice(0, 80)); };
  window.prompt = m => { __native.push('prompt: ' + String(m).slice(0, 80)); return null; };
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { __native.push('file input'); return; } return HTMLElement.prototype.click.call(this); };
}
if (!S.controller.list().some(d => d.name === 'bill.pdf')) await openPaths([T + 'bill.pdf']);
const bill = S.controller.list().find(d => d.name === 'bill.pdf').id;
const overlays = () => $$('[role=dialog], dialog[open], .modal, .sheet-dlg, .overlay, .dlg, .backdrop > *').filter(visible);
const closeAll = async () => {
  for (let i = 0; i < 4 && overlays().length; i++) {
    const d = overlays().at(-1);
    const btn = $$('button', d).find(b => /^(cancel|close|done|not now|×|✕)$/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
    if (btn) await click(btn); else await key('Escape', {}, d);
    await sleep(150);
  }
  for (const m of $$('.menu, [role=menu]').filter(visible)) m.remove();
};
const byIds = /[a-z]/.test(arg || ''), WAIT = byIds ? 5000 : 1200;
const [from, to] = byIds ? [0, 999] : (arg || '0-999').split('-').map(Number);
const list = byIds ? R.TOOLS.filter(t => arg.split(',').includes(t.id)) : R.TOOLS.slice(from, to + 1), out = [];
for (const t of list) {
  await closeAll(); errs(); __native.length = 0;
  // back to the bill, in the Tools workspace, nothing selected
  for (const d of S.controller.list()) if (d.id !== bill && !S.controller.isDirty(d.id)) await closeQuiet(A, d.id);
  A.switchDoc(bill); S.state.workspace = 'tools'; S.state.atStart = false; S.refresh('chrome', 'workspace'); await frames(3);
  const toastsBefore = $$('.toast').length;
  const c = await cost(async () => { A.runTool(t.id); await sleep(WAIT); }, 100);
  const d = overlays().at(-1);
  const newToasts = $$('.toast').slice(toastsBefore).map(x => (x.classList.contains('bad') ? 'BAD: ' : '') + x.textContent.trim().slice(0, 90));
  const row = { id: t.id, shows: d ? (($('h1,h2,h3,.title,header', d)?.textContent || name(d)).trim().slice(0, 50)) : (newToasts[0] ? 'toast' : 'NOTHING'), ms: c.ms, muts: c.muts, long: c.long };
  if (d) { const a = audit(d); if (a.length) row.audit = a.slice(0, 6); const r = d.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1) row.offscreen = [r.width, r.height].map(Math.round); }
  if (newToasts.length) row.toasts = newToasts;
  if (__native.length) row.native = [...__native];
  const e = errs(); if (e) row.errors = e.map(x => x.slice(0, 200));
  out.push(row);
}
await closeAll();
return out;
