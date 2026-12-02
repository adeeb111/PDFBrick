// Release-build crawler (crawl.js needs Vite's /src modules, which a release build has not got).
// arg = "prepSelector|scopeSelector|max" ; prepSelector is clicked first (and again when a click leaves that screen).
if (!window.__crawlStub) {
  window.__crawlStub = true; window.__native = window.__native || [];
  window.open = () => { __native.push('window.open'); return null; };
  const ac = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download || /^https?:/.test(this.href)) { __native.push('link ' + (this.download || this.href).slice(0, 40)); return; } return ac.call(this); };
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { __native.push('file input'); return; } return HTMLElement.prototype.click.call(this); };
  try { navigator.mediaDevices.getDisplayMedia = async () => { __native.push('getDisplayMedia'); throw new DOMException('test', 'NotAllowedError'); }; } catch { }
  try { speechSynthesis.speak = () => { __native.push('speak'); }; } catch { }
  window.confirm = () => true; window.alert = () => {};
}
const savedLS = Object.entries(localStorage);
const [prep, scopeSel, maxS] = arg.split('|'); const MAX = +(maxS || 80);
const t0 = performance.now();
const overlays = () => $$('.dialog-wrap, [role=dialog], dialog[open], .modal, .overlay').filter(e => visible(e) && !e.parentElement.closest('.dialog-wrap, [role=dialog], dialog[open], .modal, .overlay'));
const doPrep = async () => { if (prep) { const el = $$(prep).filter(visible)[0]; if (el) { await click(el); await sleep(500); return true; } return false; } return true; };
const closeUp = async () => {
  for (let i = 0; i < 5 && overlays().length; i++) {
    const d = overlays().at(-1);
    const b = $$('[data-x], button', d).find(b => b.matches('[data-x]') || /^(cancel|close|done|not now|back|×|✕)$/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
    if (b) await click(b); else { await key('Escape', {}, d); if (overlays().at(-1) === d) d.remove(); }
    await sleep(150);
  }
  for (const m of $$('.menu, [role=menu], .tabmenu, .finishmenu').filter(visible)) { await key('Escape', {}, m); if (visible(m)) m.hidden = true; }
};
const sel = () => $$('.wstabs [data-ws]').filter(e => e.getAttribute('aria-selected') === 'true').map(e => e.dataset.ws).join() + '|' + ($('.filetab[aria-selected=true]')?.textContent || '').trim();
const SKIP = /quit|exit|uninstall|delete all|reset everything|close |discard|sign out|install update/i;
const controls = () => $$(scopeSel || '.ws').flatMap(r => $$('button, [role=tab], [role=menuitem], a[href], select, input[type=checkbox], input[type=radio], summary', r)).filter(e => visible(e) && !e.disabled && !e.closest('.toast') && !e.matches('[data-close-doc]'));
const prepOk = await doPrep(); await closeUp();
const base = sel(); const names = controls().map(name);
const out = { arg, prepOk, controls: names.length, clicked: 0, problems: [], slow: [], opened: 0, native: new Set(), skipped: [], stoppedAt: null };
for (let i = 0; i < Math.min(MAX, names.length); i++) {
  if (performance.now() - t0 > 95000) { out.stoppedAt = i; break; }
  if (sel() !== base) { await doPrep(); await sleep(300); }
  const el = controls()[i];
  if (!el) { out.skipped.push(names[i] + ' (gone)'); continue; }
  if (SKIP.test(name(el))) { out.skipped.push(name(el)); continue; }
  errs(); if (window.__native) __native.length = 0;
  const before = overlays().length;
  const c = await cost(async () => { if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await frames(3); } else await click(el); await sleep(350); }, 150);
  out.clicked++;
  const label = names[i];
  const e = errs(); if (e) out.problems.push({ control: label, errors: e.map(x => x.slice(0, 220)) });
  if (c.ms > 600 || c.long > 0) out.slow.push(`${label} ${c.ms}ms long=${c.long}`);
  const ov = overlays(); if (ov.length > before) { out.opened++; const a = audit(ov.at(-1)); if (a.length) out.problems.push({ control: label, layout: a.slice(0, 3) }); }
  for (const n of (window.__native || [])) out.native.add(n);
  await closeUp();
}
out.native = [...out.native];
await closeUp(); localStorage.clear(); for (const [k, v] of savedLS) localStorage.setItem(k, v);
out.surfaceAudit = audit($(scopeSel || '.ws') || document.body).slice(0, 8);
out.slow = out.slow.slice(0, 10); out.problems = out.problems.slice(0, 15);
return out;
