// Long document: 208 pages (bill x 8). Scroll end to end in 20 steps (cost, pages drawn in view after a short wait),
// zoom in and out, idle redraw, memory before and after.
const A = await mod('app/actions.ts'), S = await mod('app/state.ts');
const dep = n => { const u = performance.getEntriesByType('resource').map(e => e.name).find(x => new RegExp('/deps/' + n + '\\.js').test(x)); return import(u); };
const PL = await dep('pdf-lib');
if (!S.controller.list().some(d => d.name === 'bill.pdf')) await openPaths([T + 'bill.pdf']);
const bill = await PL.PDFDocument.load(S.controller.current(S.controller.list().find(d => d.name === 'bill.pdf').id).bytes);
const long = await PL.PDFDocument.create();
for (let k = 0; k < 8; k++) (await long.copyPages(bill, bill.getPageIndices())).forEach(p => long.addPage(p));
const bytes = await long.save();
const mem = () => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
const r = { pages: long.getPageCount(), mb: +(bytes.length / 1048576).toFixed(1), memBefore: mem() };
const o = await cost(async () => { await A.openFiles([{ name: 'long.pdf', bytes }]); await sleep(1500); }, 0);
r.open = { ms: o.ms, long: o.long };
const id = S.controller.list().find(d => d.name === 'long.pdf').id;
A.switchDoc(id); S.state.workspace = 'home'; S.refresh('chrome', 'workspace', 'doc'); await sleep(800);
const sc = $('main.viewer') || $$('*').filter(e => e.scrollHeight > e.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
const drawnInView = () => { const vr = sc.getBoundingClientRect(); const pages = $$('.page', sc).filter(p => { const b = p.getBoundingClientRect(); return b.bottom > vr.top + 20 && b.top < vr.bottom - 20; }); return { inView: pages.length, blank: pages.filter(p => !$$('img, canvas', p).some(i => (i.tagName === 'IMG' ? i.complete && i.naturalWidth : i.width) > 0)).length }; };
const steps = []; let worstMs = 0, totalMuts = 0, blankAfterWait = 0, longTasks = 0;
for (let k = 1; k <= 20; k++) {
  const c = await cost(async () => { sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * k / 20; await frames(2); }, 0);
  await sleep(600);
  const d = drawnInView();
  worstMs = Math.max(worstMs, c.ms); totalMuts += c.muts; longTasks += c.long; blankAfterWait += d.blank;
  if (k % 5 === 0) steps.push({ at: k * 5 + '%', page: S.state.currentPage + 1, ms: c.ms, muts: c.muts, ...d });
}
r.scroll = { steps, worstMs, totalMuts, longTasks, blankAfterWait, domPages: $$('.page', sc).length, imgs: $$('.page img, .page canvas', sc).length };
// zoom in twice and out twice
const zoom = async act => { const b = $(`[data-act="${act}"]`) || $$('button').find(x => (x.getAttribute('aria-label') || '').toLowerCase().includes(act === 'zoom-in' ? 'zoom in' : 'zoom out')); if (!b) return 'no button'; const c = await cost(() => click(b), 600); return { ms: c.ms, muts: c.muts, long: c.long, zoom: Math.round(S.state.zoom * 100), page: S.state.currentPage + 1 }; };
r.zoom = [await zoom('zoom-in'), await zoom('zoom-in'), await zoom('zoom-out'), await zoom('zoom-out')];
r.afterZoom = drawnInView();
const idle = await cost(() => sleep(2000), 0); r.idle = { muts: idle.muts, long: idle.long };
r.memAfter = mem();
await A.closeDoc(id); await sleep(500);
r.memAfterClose = mem();
r.errors = errs();
return r;
