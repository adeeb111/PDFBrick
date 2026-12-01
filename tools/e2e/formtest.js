// Form end to end: Form Studio's save (applyEdits) adds fields a, b, total with total = a + b and the reader-totals
// option; Fill a form fills a=2, b=3 through its dialog; the saved file must hold total 5, and the other-readers
// calculation must be there.
const A = await mod('app/actions.ts'), S = await mod('app/state.ts'), M = await mod('forms/model.ts');
if (!S.controller.list().some(d => d.name === 'book.pdf')) await openPaths([T + 'book.pdf']);
const book = S.controller.list().find(d => d.name === 'book.pdf').id;
const made = await M.applyEdits(S.controller.current(book).bytes, {
  add: [{ name: 'a', kind: 'number', page: 0, x: 60, y: 80, w: 120, h: 22 }, { name: 'b', kind: 'number', page: 0, x: 60, y: 110, w: 120, h: 22 }, { name: 'total', kind: 'number', page: 0, x: 60, y: 140, w: 120, h: 22 }],
  remove: [], change: [], rules: { total: { calc: 'a + b' } }, readerTotals: true,
});
const r = {};
{
  const d = await M.load(made); r.fieldsMade = d.getForm().getFields().map(f => f.getName()); r.rulesKept = M.readRules(d);
  // the other-readers total: the field's /AA (or its widget's) holds a calculate action naming AFSimple_Calculate
  const t = d.getForm().getField('total'), dicts = [t.acroField.dict, ...t.acroField.getWidgets().map(w => w.dict)];
  const show = o => { const v = d.context.lookup(o); return v ? v.toString() : ''; };
  r.readerCalc = dicts.some(x => [...x.entries()].some(([k, v]) => k.toString() === '/AA' && /AFSimple_Calculate/.test(show(v) + [...(d.context.lookup(v)?.entries?.() || [])].map(([, w]) => show(w)).join(' '))));
}
await A.openFiles([{ name: 'formtest.pdf', bytes: made }]); await sleep(800);
const id = S.controller.list().find(d => d.name === 'formtest.pdf').id;
A.switchDoc(id); S.state.workspace = 'tools'; S.refresh('chrome', 'workspace'); await frames(3);
const p = A.runTool('fill-form');
let dlg; for (let i = 0; i < 40 && !(dlg = $$('.dialog-wrap .dialog').filter(visible).at(-1)); i++) await sleep(100);
if (!dlg) return { ...r, fill: 'NO DIALOG', errors: errs() };
r.dialogFields = $$('input, select, textarea', dlg).map(e => e.name).filter(Boolean);
const set = (n, v) => { const e = dlg.querySelector(`[name="${n}"]`); if (!e) return false; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; };
/* the dialog names its inputs f0, f1… in field order; total is calculated, so only a and b are offered */
r.labels = $$('label', dlg).map(l => l.textContent.trim()).slice(0, 4);
r.setA = set('f0', '2'); r.setB = set('f1', '3');
await click($$('button.primary, button[type=submit]', dlg).at(-1));
await Promise.race([p, sleep(8000)]);
r.leftOpen = $$('.dialog-wrap .dialog').some(visible);
const out = await M.load(S.controller.current(id).bytes), f = out.getForm();
r.values = Object.fromEntries(['a', 'b', 'total'].map(n => { try { return [n, f.getTextField(n).getText() ?? '']; } catch (e) { return [n, 'ERR ' + e.message]; } }));
r.msgs = $$('.toast').map(x => x.textContent.trim().slice(0, 100)).slice(-2);
r.errors = errs();
// answers out
const D = await mod('forms/data.ts');
r.json = D.toJson(r.values).replace(/\s+/g, '');
r.xfdf = /<field name="total"><value>5<\/value>/.test(D.toXfdf(r.values)) ? 'has total 5' : D.toXfdf(r.values).slice(0, 200);
const pc = A.closeDoc(id); await sleep(400);
{ const q = $$('.dialog-wrap .dialog').filter(visible).at(-1); if (q && /unsaved/.test(q.textContent)) await click($$('button.primary', q).at(-1)); }
await pc;
for (const d of $$('.dialog-wrap .dialog').filter(visible)) { const x = $('[data-x]', d); if (x) await click(x); }
return r;
