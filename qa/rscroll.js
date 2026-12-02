// Release-build scroll check on book.pdf (300 pages): 20 steps end to end; pages in view still blank after 600 ms.
const tab = $$('.filetab').find(e => /book\.pdf/.test(e.textContent)); if (!tab) return { noTab: $$('.filetab').map(e => e.textContent.trim()) };
await click(tab); await sleep(400); const h = $('.wstabs [data-ws="home"]'); if (h) { await click(h); await sleep(800); }
const sc = $('main.viewer') || $$('*').filter(e => e.scrollHeight > e.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
if (!sc) return { noScroller: true };
const mem = () => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
const drawn = () => { const vr = sc.getBoundingClientRect(); const ps = $$('.page', sc).filter(p => { const b = p.getBoundingClientRect(); return b.bottom > vr.top + 20 && b.top < vr.bottom - 20; }); return { inView: ps.length, blank: ps.filter(p => !$$('img, canvas', p).some(i => (i.tagName === 'IMG' ? i.complete && i.naturalWidth : i.width) > 0)).length }; };
const r = { memBefore: mem(), steps: [] }; let worst = 0, blank = 0, long = 0;
for (let k = 1; k <= 20; k++) { const c = await cost(async () => { sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * k / 20; await frames(2); }, 0); await sleep(600); const d = drawn(); worst = Math.max(worst, c.ms); blank += d.blank; long += c.long; if (k % 5 === 0) r.steps.push({ k, ms: c.ms, ...d, status: ($('footer.status')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60) }); }
await sleep(1500); r.endDrawn = drawn();
Object.assign(r, { worstMs: worst, blankAfterWait: blank, longTasks: long, domPages: $$('.page', sc).length, memAfter: mem() });
return r;
