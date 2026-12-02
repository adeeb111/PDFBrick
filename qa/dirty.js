// Make the open bill.pdf unsaved through the UI: Tools tab, a Rotate tool (dialog: main button).
const tab = $$('.filetab').find(e => /bill\.pdf/.test(e.textContent)); if (tab) { await click(tab); await sleep(500); }
const tw = $('.wstabs [data-ws="tools"]'); if (tw) { await click(tw); await sleep(700); }
const re = /^rotate/i;
const b = $$('button, [role=menuitem], [data-tool]').filter(visible).find(x => re.test((x.getAttribute('aria-label') || x.textContent || '').trim()));
if (!b) return { found: false, buttons: $$('.ws button').filter(visible).map(x => x.textContent.trim()).filter(Boolean).slice(0, 40) };
await click(b); await sleep(1000);
const d = $$('.dialog-wrap, [role=dialog]').filter(visible).at(-1);
let pressed = null; if (d) { const p = $$('button.primary, button[type=submit]', d).filter(visible).at(-1); if (p) { pressed = p.textContent.trim(); await click(p); await sleep(2500); } }
return { found: name(b), pressed, title: document.title, dirtyDot: $$('.filetab .dot').length, toasts: $$('.toast').map(x => x.textContent.trim().slice(0, 120)) };
