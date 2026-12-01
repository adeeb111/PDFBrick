// Every template: opens, what it opens (document pages or a spreadsheet), page 1 has something drawn, no errors.
const A = await mod('app/actions.ts'), S = await mod('app/state.ts'), TP = await mod('office/templates.ts');
const answerOk = async () => { const q = $$('.dialog-wrap .dialog').filter(visible).at(-1); if (q && /unsaved|without saving/i.test(q.textContent)) { await click($$('button.primary', q).at(-1)); await sleep(200); return true; } return false; };
const ink = bytes => S.renderer.withDoc(bytes, async (e, doc) => { const px = await S.renderer.pixels(e, doc, 0, 0.3), d = px.data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] < 690) n++; return { pages: doc.pages.length, inkPx: n }; });
const out = [];
for (const t of TP.TEMPLATES) {
  errs();
  const before = new Set(S.controller.list().map(d => d.id)), t0 = performance.now();
  await Promise.race([TP.useTemplate(t.id), sleep(8000)]); await sleep(700);
  const row = { id: t.id, where: t.where, s: +((performance.now() - t0) / 1000).toFixed(1) };
  const nd = S.controller.list().filter(d => !before.has(d.id));
  if (nd.length) { row.doc = nd[0].name; Object.assign(row, await ink(S.controller.current(nd[0].id).bytes)); }
  const sheet = $$('.sheetapp').filter(visible).at(-1);
  if (sheet) row.sheetCells = $$('.cell, [data-r]', sheet).filter(c => c.textContent.trim()).length;
  if (!nd.length && !sheet) row.OPENED = 'NOTHING';
  const e = errs(); if (e) row.errors = e.map(x => x.slice(0, 160));
  out.push(row);
  // tidy: close what it opened
  for (const d of nd) { const p = A.closeDoc(d.id); await sleep(250); await answerOk(); await p; }
  for (let i = 0; i < 5; i++) { const s = $$('.sheetapp').filter(visible).at(-1); if (!s) break; const c = $$('button', s).find(b => b.textContent.trim() === 'Close'); if (!c) break; await click(c); await sleep(250); await answerOk(); }
}
return out;
