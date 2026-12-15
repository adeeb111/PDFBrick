// Runs tools for real with their default options and checks what comes out.
// arg = "file:tool,tool;file:tool" e.g. "bill:rotate,compress;scan:ocr"
const A = await mod('app/actions.ts'), S = await mod('app/state.ts');
if (!window.__outStub) {
  window.__outStub = true; window.__outs = [];
  const ac = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { __outs.push({ name: this.download, url: this.href }); return; } return ac.call(this); };
  const I = window.__TAURI_INTERNALS__;
  if (I && I.invoke && !window.__stubbed) { window.__stubbed = true; window.__native = []; const inv = I.invoke.bind(I); I.invoke = (cmd, args, o) => { if (/dialog\||print|scan|capture|open_path|shell\|/.test(cmd)) { __native.push(cmd); return Promise.resolve(null); } return inv(cmd, args, o); }; }
  window.confirm = m => { (window.__native ||= []).push('confirm: ' + String(m).slice(0, 80)); return true; };
  window.alert = () => {};
}
const R = S.renderer;
async function info(bytes) {
  try { return await R.withDoc(bytes, async (e, doc) => ({ pages: doc.pages.length, text1: (await e.getPageTextRuns(doc, doc.pages[0]).toPromise()).runs.map(r => r.text).join(' ') })); }
  catch (e) { return { bad: String(e).slice(0, 120) }; }
}
const newWords = (a, b) => { const s = new Set((a || '').split(/\s+/)); return [...new Set((b || '').split(/\s+/).filter(w => w && !s.has(w)))].slice(0, 12).join(' '); };
const overlays = () => $$('[role=dialog], dialog[open], .modal, .overlay, .dlg').filter(visible);
const out = [];
for (const part of arg.split(';')) {
  const [file, tools] = part.split(':');
  if (!S.controller.list().some(d => d.name === file + '.pdf')) await openPaths([T + file + '.pdf']);
  const id = S.controller.list().find(d => d.name === file + '.pdf').id;
  for (const tool of tools.split(',')) {
    for (const d of S.controller.list()) if (d.id !== id && !/^(bill|book|scan|form|locked)\.pdf$/.test(d.name)) await closeQuiet(A, d.id);
    A.switchDoc(id); S.state.workspace = 'tools'; S.state.currentPage = 0; S.state.selection = []; S.refresh('chrome', 'workspace'); await frames(3);
    errs(); __outs.length = 0; if (window.__native) __native.length = 0;
    const rev0 = S.controller.current(id), before = await info(rev0.bytes), docs0 = new Set(S.controller.list().map(d => d.id)), tb = $$('.toast').length;
    const cards0 = new Set($$('.resultcard, .result-card, .rcard, .result, .toast'));
    const t0 = performance.now(); let done = false; const p = A.runTool(tool).then(() => { done = true; });
    // press the dialog's main button (default options), up to two dialogs deep
    for (let step = 0; step < 2 && !done; step++) {
      let d; for (let i = 0; i < 30 && !done && !(d = overlays().at(-1)); i++) await sleep(100);
      if (!d || done) break;
      const b = $$('button.primary, button[type=submit]', d).filter(visible).at(-1);
      if (!b) break;
      await click(b); await sleep(300);
    }
    await Promise.race([p, sleep(90000)]);
    await sleep(500);
    const rev1 = S.controller.current(id), row = { tool: file + ':' + tool, s: +((performance.now() - t0) / 1000).toFixed(1) };
    if (!done) row.STILL_RUNNING = true;
    if (rev1.id !== rev0.id) { const a = await info(rev1.bytes); row.changed = { pages: before.pages + '→' + a.pages, kb: Math.round(rev0.bytes.length / 1024) + '→' + Math.round(rev1.bytes.length / 1024), added: newWords(before.text1, a.text1), endBefore: (before.text1 || '').replace(/\s+/g, '').slice(-30), endAfter: (a.text1 || '').replace(/\s+/g, '').slice(-30) }; }
    const nd = S.controller.list().filter(d => !docs0.has(d.id));
    if (nd.length) row.opened = await Promise.all(nd.map(async d => { const b = S.controller.current(d.id).bytes, a = await info(b); return { name: d.name, pages: a.pages, kb: Math.round(b.length / 1024), added: newWords(before.text1, a.text1), bad: a.bad }; }));
    if (__outs.length) row.saved = await Promise.all(__outs.map(async o => { const b = new Uint8Array(await (await fetch(o.url)).arrayBuffer()); const pdf = /\.pdf$/i.test(o.name); const a = pdf ? await info(b) : {}; return { name: o.name, kb: Math.round(b.length / 1024), pages: a.pages, bad: a.bad, head: pdf ? undefined : new TextDecoder().decode(b.slice(0, 60)).replace(/\s+/g, ' ') }; }));
    const left = overlays().at(-1); if (left) row.dialogLeftOpen = ($('h1,h2,h3', left)?.textContent || '').trim().slice(0, 40);
    const msgs = $$('.toast').filter(x => !cards0.has(x)).map(x => (x.classList.contains('bad') ? 'BAD: ' : '') + x.textContent.trim().slice(0, 110)); if (msgs.length) row.msgs = msgs;
    const card = $$('.resultcard, .result-card, .rcard, .result').filter(visible).filter(c => !cards0.has(c)).at(-1); if (card) row.card = card.textContent.trim().replace(/\s+/g, ' ').slice(0, 140);
    if (window.__native?.length) row.native = [...__native];
    const e = errs(); if (e) row.errors = e.map(x => x.slice(0, 200));
    out.push(row);
    // put things back: close dialogs, undo changes to the test file
    for (let i = 0; i < 3 && overlays().length; i++) { await key('Escape', {}, overlays().at(-1)); await sleep(100); }
    for (let i = 0; i < 10 && S.controller.current(id).id !== rev0.id && S.controller.isDirty(id); i++) S.controller.undo(id);
  }
}
return out;
