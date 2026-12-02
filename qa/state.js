// Release-build state probe (no Vite modules there): what the window shows.
const ov = $$('.dialog-wrap, [role=dialog], dialog[open]').filter(visible);
return {
  title: document.title, url: location.href.slice(0, 60),
  tabs: $$('.filetab').map(e => e.textContent.trim().replace(/\s+/g, ' ')),
  ws: $$('.wstabs [data-ws]').map(e => e.dataset.ws + (e.getAttribute('aria-selected') === 'true' ? '*' : '')),
  banner: ($('.banner')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 240),
  bannerButtons: $$('.banner button').map(b => b.textContent.trim()),
  toasts: $$('.toast').map(x => x.textContent.trim().replace(/\s+/g, ' ').slice(0, 140)),
  dialogs: ov.map(d => ($('h1,h2,h3', d)?.textContent || d.textContent).trim().replace(/\s+/g, ' ').slice(0, 120)),
  pages: $$('.page').length, imgs: $$('.page img, .page canvas').filter(i => (i.tagName === 'IMG' ? i.naturalWidth : i.width) > 0).length,
  bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
  devModules: (() => { try { return performance.getEntriesByType('resource').some(e => /\/src\/app\//.test(e.name)); } catch { return null; } })(),
  native: window.__native,
};
