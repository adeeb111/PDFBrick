// arg = CSS selector or "text:Label": clicks it, waits, returns state-ish info.
let el;
if (arg.startsWith('text:')) { const re = new RegExp('^\\s*' + arg.slice(5), 'i'); el = $$('button, [role=tab], [role=menuitem], a, .filetab, [data-tile]').filter(visible).find(b => re.test((b.getAttribute('aria-label') || b.textContent || '').trim())); }
else el = $$(arg).filter(visible)[0] || $(arg);
if (!el) return { clicked: false, arg };
await click(el); await sleep(1200);
return { clicked: name(el), title: document.title, ws: $$('.wstabs [data-ws]').filter(e => e.getAttribute('aria-selected') === 'true').map(e => e.dataset.ws), dialogs: $$('.dialog-wrap, [role=dialog]').filter(visible).map(d => ($('h1,h2,h3', d)?.textContent || '').trim().slice(0, 80)), toasts: $$('.toast').map(x => x.textContent.trim().slice(0, 120)) };
