// Print Studio end to end on bill.pdf: every mode (sheet count, preview drawn, Print Doctor), then Grayscale and a
// watermark chip must show in the preview's pixels.
const A = await mod('app/actions.ts'), S = await mod('app/state.ts');
if (!S.controller.list().some(d => d.name === 'bill.pdf')) await openPaths([T + 'bill.pdf']);
const id = S.controller.list().find(d => d.name === 'bill.pdf').id;
A.switchDoc(id); S.state.workspace = 'tools'; S.refresh('chrome', 'workspace'); await frames(3);
void (await mod('app/print.ts')).printActive();
let dlg; for (let i = 0; i < 60 && !(dlg = $$('.printdlg').find(visible)); i++) await sleep(100);
if (!dlg) return 'Print Studio did not open';
const count = () => ($('.pcount', dlg)?.textContent || '').trim();
const settle = async () => { let last = '', same = 0; for (let i = 0; i < 40 && same < 4; i++) { await sleep(250); const c = count() + '|' + ($('.pdoctor h3', dlg)?.textContent || ''); same = c === last && c ? same + 1 : 0; last = c; } };
// the preview's pixels: colour spread and red pixels, from whatever draws it (img or canvas)
async function pixels() {
  // decoded from the image's own file: drawing the on-screen <img> can catch it before it has loaded
  for (let i = 0; i < 50 && !$('.pwait', dlg)?.hidden; i++) await sleep(100);
  const el = $('.psheet img', dlg); if (!el || !el.src) return { drawn: false };
  const bm = await createImageBitmap(await (await fetch(el.src)).blob()); const w = bm.width, h = bm.height;
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, w, h).data; let spread = 0, red = 0, ink = 0;
  for (let k = 0; k < d.length; k += 4) { const s = Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]); if (s > spread) spread = s; if (d[k] - (d[k + 1] + d[k + 2]) / 2 > 10 && Math.abs(d[k + 1] - d[k + 2]) < 25) red++; /* a red tint, faint watermarks included; yellow (blue low) does not count */ if (d[k] + d[k + 1] + d[k + 2] < 600) ink++; }
  return { drawn: ink > 50, spread, red, size: [w, h] };
}
const out = { modes: [] };
for (const r of $$('input[name="handling"]', dlg)) {
  errs();
  const c = await cost(async () => { await click(r.closest('label')); await settle(); }, 0);
  out.modes.push({ mode: r.value, count: count(), doctor: ($('.pdoctor h3', dlg)?.textContent || '').trim(), findings: $$('.pfind li', dlg).map(l => l.textContent.trim().slice(0, 60)).slice(0, 4), preview: await pixels(), ms: c.ms, long: c.long, errors: errs(), layout: audit(dlg).slice(0, 3) });
}
// back to Standard; Grayscale must take the colour out of the preview
await click($('input[name="handling"][value="scale"]', dlg).closest('label')); await settle();
const colour = await pixels();
const gray = $('input[name="gray"]', dlg); if (gray) { await click(gray); await settle(); }
out.grayscale = { before: colour.spread, after: (await pixels()).spread };
if (gray) { await click(gray); await settle(); }
// a watermark chip: Confidential prints red
const chip = $$('button, label', dlg).find(b => /^confidential$/i.test(b.textContent.trim()));
if (chip) { const before = (await pixels()).red; await click(chip); await settle(); out.watermark = { redBefore: before, redAfter: (await pixels()).red }; await click(chip); await settle(); } else out.watermark = 'no Confidential chip';
out.errors = errs();
const x = $('[data-x]', dlg) || $$('button', dlg).find(b => /^(close|cancel)$/i.test(b.textContent.trim())); if (x) await click(x);
return out;
