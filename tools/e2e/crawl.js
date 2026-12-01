// Clicks every control in one part of the app. arg = "surface" or "surface:from-to".
// Reports per control: errors, slow (>600 ms or long tasks), heavy redraw (>400 DOM changes), layout faults in what opened.
const A = await mod('app/actions.ts'), S = await mod('app/state.ts');
if (!window.__crawlStub) {
  window.__crawlStub = true; window.__native = [];
  const I = window.__TAURI_INTERNALS__;
  if (I && I.invoke) { const inv = I.invoke.bind(I); I.invoke = (cmd, args, o) => { if (/dialog\||print|scan|capture|open_path|open_link|shell\||opener\|/.test(cmd)) { __native.push(cmd); return Promise.resolve(null); } return inv(cmd, args, o); }; }
  window.open = () => { __native.push('window.open'); return null; };
  const ac = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download || /^https?:/.test(this.href)) { __native.push('link ' + (this.download || this.href).slice(0, 40)); return; } return ac.call(this); };
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { __native.push('file input'); return; } return HTMLElement.prototype.click.call(this); };
  try { navigator.mediaDevices.getDisplayMedia = async () => { __native.push('getDisplayMedia'); throw new DOMException('test', 'NotAllowedError'); }; } catch { }
  try { speechSynthesis.speak = () => { __native.push('speak'); }; } catch { }
}
const savedLS = Object.entries(localStorage); /* put back at the end: clicking Settings must not change the person's settings */
const [surface, range] = arg.split(':');
const [from, to] = (range || '0-9999').split('-').map(Number);
async function ensureBill() { if (!S.controller.list().some(d => d.name === 'bill.pdf')) await openPaths([T + 'bill.pdf']); return S.controller.list().find(d => d.name === 'bill.pdf').id; }
const reader = await mod('app/reader.ts');
const SETUP = {
  chrome: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.workspace = 'tools'; S.state.atStart = false; S.refresh('chrome', 'workspace', 'status'); return 'header.titlebar, .ribbon, footer.status'; },
  start: async () => { await ensureBill(); S.state.atStart = true; S.state.workspace = 'home'; S.refresh('chrome', 'workspace', 'status'); return '.ws'; },
  reader: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'home'; reader.startReading?.(id); S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  home: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; reader.stopReading?.(id); S.state.workspace = 'home'; S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  edit: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'edit'; S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  draw: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'draw'; S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  tools: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'tools'; S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  inspect: async () => { const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'inspect'; S.refresh('chrome', 'workspace', 'doc', 'status'); return '.ws'; },
  settings: async () => { await ensureBill(); S.state.atStart = false; S.state.workspace = 'settings'; S.refresh('chrome', 'workspace', 'status'); return '.ws'; },
  // studios: a window of their own, kept open between clicks (only what opens on top of it is closed)
  print: async () => studio(async () => { void (await mod('app/print.ts')).printActive(); }, '.printdlg'),
  form: async () => studio(async () => { void A.runTool('form-studio'); }, '.formdlg'),
  capture: async () => studio(async () => { void A.runTool('screenshots'); }, '.capdlg'),
  workflow: async () => studio(async () => { void A.runTool('workflow'); }, '.dialog-wrap, [role=dialog]'),
  redact: async () => studio(async () => { void A.runTool('redact'); }, '.dialog-wrap, [role=dialog]'),
  sheet: async () => studio(async () => { void (await mod('app/start.ts')).runTile('sheets'); }, '.dialog-wrap, [role=dialog], .sheetapp, .sheet-dlg'),
  story: async () => studio(async () => { void (await mod('app/start.ts')).runTile('story'); }, '.dialog-wrap, [role=dialog]'),
  scan: async () => studio(async () => { void (await mod('app/start.ts')).runTile('scan'); }, '.dialog-wrap, [role=dialog]'),
  flow: async () => studio(async () => { void (await mod('app/start.ts')).runTile('flow'); }, '.dialog-wrap, [role=dialog]'),
  templates: async () => { await ensureBill(); S.state.atStart = true; S.state.workspace = 'home'; S.refresh('chrome', 'workspace'); await sleep(300); await click('[data-tile="templates"]'); await sleep(500); return '.ws'; },
  write: async () => { if (!window.__wdoc || !S.controller.list().some(d => d.id === window.__wdoc)) { await (await mod('app/start.ts')).runTile('write'); await sleep(800); window.__wdoc = S.state.activeDoc; } else { A.switchDoc(window.__wdoc); S.state.workspace = 'edit'; S.refresh('chrome', 'workspace', 'doc'); } return '.ws'; },
  slides: async () => { if (!window.__sdoc || !S.controller.list().some(d => d.id === window.__sdoc)) { await (await mod('app/start.ts')).runTile('slides'); await sleep(800); window.__sdoc = S.state.activeDoc; } else { A.switchDoc(window.__sdoc); S.state.workspace = 'edit'; S.refresh('chrome', 'workspace', 'doc'); } return '.ws'; },
};
async function studio(open, sel) {
  const id = await ensureBill(); A.switchDoc(id); S.state.atStart = false; S.state.workspace = 'tools'; S.refresh('chrome', 'workspace');
  for (const o of overlays()) { const x = $('[data-x]', o); if (x) await click(x); }
  await open();
  for (let i = 0; i < 40 && !$$(sel).some(visible); i++) await sleep(100);
  await sleep(800);
  keep = overlays().length;
  return sel;
}
const overlays = () => $$('.dialog-wrap, [role=dialog], dialog[open], .modal, .overlay').filter(e => visible(e) && !e.parentElement.closest('.dialog-wrap, [role=dialog], dialog[open], .modal, .overlay'));
let keep = 0;
const closeUp = async () => {
  for (let i = 0; i < 5 && overlays().length > keep; i++) {
    const d = overlays().at(-1);
    const b = $$('[data-x], button', d).find(b => b.matches('[data-x]') || /^(cancel|close|done|not now|back|×|✕)$/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
    if (b) await click(b); else { await key('Escape', {}, d); if (overlays().at(-1) === d) d.remove(); }
    await sleep(120);
  }
  for (const m of $$('.menu, [role=menu], .tabmenu, .finishmenu').filter(visible)) { await key('Escape', {}, m); if (visible(m)) m.hidden = true; }
};
const sig = () => `${S.state.workspace}|${S.state.activeDoc}|${S.state.atStart}|${document.documentElement.hasAttribute('data-reading')}|${overlays().length >= keep}`;
const controls = scope => $$(scope).flatMap(r => $$('button, [role=tab], [role=menuitem], a[href], select, input[type=checkbox], input[type=radio], summary', r)).filter(e => visible(e) && !e.disabled && !e.closest('.toast'));
let scope = await SETUP[surface](); await sleep(500); await closeUp();
const base = sig(), list = controls(scope), names = list.map(name);
const out = { surface, controls: list.length, clicked: 0, problems: [], slow: [], heavy: [], opened: 0, native: new Set(), skipped: [] };
const SKIP = /quit|exit app|uninstall|delete all|reset everything/i;
for (let i = from; i <= Math.min(to, names.length - 1); i++) {
  if (sig() !== base) { scope = await SETUP[surface](); await sleep(300); }
  const el = controls(scope)[i];
  if (!el) { out.skipped.push(names[i] + ' (gone)'); continue; }
  if (SKIP.test(name(el))) { out.skipped.push(name(el)); continue; }
  errs(); __native.length = 0;
  const before = overlays().length;
  const c = await cost(async () => { if (el.tagName === 'SELECT') { const s = el; s.selectedIndex = (s.selectedIndex + 1) % Math.max(1, s.options.length); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); await frames(3); } else await click(el); await sleep(350); }, 150);
  out.clicked++;
  const label = names[i];
  const e = errs(); if (e) out.problems.push({ control: label, errors: e.map(x => x.slice(0, 220)) });
  if (c.ms > 600 || c.long > 0) out.slow.push(`${label} ${c.ms}ms long=${c.long}`);
  if (c.muts > 400) out.heavy.push(`${label} muts=${c.muts} added=${c.added}`);
  const ov = overlays(); if (ov.length > before) { out.opened++; const a = audit(ov.at(-1)); if (a.length) out.problems.push({ control: label, layout: a.slice(0, 4) }); }
  const menus = $$('.menu, [role=menu]').filter(visible); for (const m of menus) { const a = audit(m); if (a.length) out.problems.push({ control: label, menuLayout: a.slice(0, 4) }); }
  for (const n of __native) out.native.add(n);
  await closeUp();
}
out.native = [...out.native];
await closeUp(); localStorage.clear(); for (const [k, v] of savedLS) localStorage.setItem(k, v);
const P = await mod('ui/settings.ts'); S.state.prefs = P.loadPrefs(); P.applyPrefs(S.state.prefs);
out.surfaceAudit = audit($(scope) || document.body).slice(0, 10);
return out;
