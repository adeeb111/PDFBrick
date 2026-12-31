// A viewer for files that are a picture to look at before anything is made of them: a 3D model (turn it, then take a
// picture) and a DICOM image (set brightness and contrast, read its fields). Both end the same way: the picture goes
// into a drawing, or is saved as a PNG.
import { esc, toast, download } from '../app/dom';
import { t, tn, currentLang } from '../i18n/i18n';
import type { Mesh, View } from './mesh';
import type { Dicom } from './dicom';

interface Shell { wrap: HTMLElement; stage: HTMLCanvasElement; side: HTMLElement; tools: HTMLElement; close: () => void; onClose: (f: () => void) => void }

function shell(title: string, note: string): Shell {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog viewer" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="vw-head"><h2>${esc(title)}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">×</button></header>
    <div class="vw-body"><div class="vw-stage"><canvas></canvas></div><aside class="vw-side"></aside></div>
    <div class="vw-tools"></div><p class="hint vw-note">${esc(note)}</p>
    <div class="row"><button class="secondary press" data-png>${esc(t('Save picture (PNG)'))}</button><button class="primary press" data-draw>${esc(t('Put in a drawing'))}</button></div></div>`;
  document.body.append(wrap);
  const ends: (() => void)[] = [];
  const close = () => { ends.splice(0).forEach(f => f()); wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close(); });
  return { wrap, stage: wrap.querySelector('canvas')!, side: wrap.querySelector('.vw-side')!, tools: wrap.querySelector('.vw-tools')!, close, onClose: f => { ends.push(f); } };
}

/** The canvas as a picture placed on a new drawing, sized to fit the page. */
async function toDrawing(cv: HTMLCanvasElement, name: string, said: string, photo = false) {
  const { uid, emptyPage } = await import('../draw/model');
  /* (as large as Draw keeps a photo put in: a whole camera picture as PNG would be tens of megabytes in the drawing) */
  const most = 2400, long = Math.max(cv.width, cv.height), { onWhite, seenThrough } = await import('../core/photo');
  if (long > most) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cv.width * most / long)); c.height = Math.max(1, Math.round(cv.height * most / long)); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, c.width, c.height); cv = c; }
  const src = photo && !seenThrough(cv) ? onWhite(cv).toDataURL('image/jpeg', 0.92) : cv.toDataURL('image/png'), k = Math.min(1, 680 / cv.width, 460 / cv.height);
  const p = emptyPage();
  p.pics.push({ id: uid('DP:'), x: 0, y: 0, w: cv.width * k, h: cv.height * k, src });
  p.texts.push({ id: uid('DT:'), text: name, x: 0, y: cv.height * k + 16, size: 10, color: '#5B6270' });
  const { placeClip } = await import('../workspaces/draw');
  await placeClip({ kind: 'pdfbrick-drawing', page: p }, said);
}
async function savePng(cv: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/png'));
  if (blob) download(`${name}.png`, new Uint8Array(await blob.arrayBuffer()), 'image/png');
}
const row = (k: string, v: string) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;

export async function view3d(m: Mesh, base: string) {
  const { render, bounds, DEFAULT_VIEW } = await import('./mesh');
  const tris = m.tri.length / 3, b = bounds(m), s = shell(base, t('Drag to turn the model, scroll or use the buttons to zoom. The picture is taken from this view.'));
  const v: View = { ...DEFAULT_VIEW }, cv = s.stage, g = cv.getContext('2d')!;
  const colours: [string, number[]][] = [[t('Blue'), [31, 95, 214]], [t('Grey'), [150, 156, 166]], [t('Orange'), [214, 120, 40]], [t('Green'), [46, 158, 68]]];
  let colour = colours[0][1];
  const fmt = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toPrecision(3));
  s.side.innerHTML = `<table class="vw-info">${row(t('Triangles'), tris.toLocaleString(currentLang()))}${row(t('Points'), (m.pos.length / 3).toLocaleString(currentLang()))}${row(t('Size'), b.size.map(fmt).join(' × '))}</table>
    <p class="hint">${esc(t("Sizes are in the file's own units (often millimetres)."))}</p>`;
  s.tools.innerHTML = `<div class="seg" role="radiogroup" aria-label="${esc(t('Colour'))}">${colours.map(([n], i) => `<button role="radio" data-col="${i}" aria-checked="${i === 0}">${esc(n)}</button>`).join('')}</div>
    <span class="vw-gap"></span><button class="secondary press" data-z="1.2" aria-label="${esc(t('Zoom in'))}">+</button><button class="secondary press" data-z="0.83" aria-label="${esc(t('Zoom out'))}">−</button>
    <button class="secondary press" data-reset>${esc(t('Front view'))}</button>`;
  const size = () => { const r = cv.parentElement!.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(200, Math.round(r.width * dpr)); cv.height = Math.max(160, Math.round(r.height * dpr)); };
  // a big model is drawn with fewer triangles while it is being turned, then in full
  const quick = Math.max(1, Math.ceil(tris / 150000));
  let raf = 0;
  const draw = (every = 1) => { const px = render(m, cv.width, cv.height, v, colour, every); g.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, cv.width, cv.height), 0, 0); };
  const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw(1)); };
  size(); draw();
  s.onClose(() => cancelAnimationFrame(raf));   /* a frame still waiting is not drawn into a closed viewer */
  let drag: { x: number; y: number } | null = null;
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    v.yaw += (e.clientX - drag.x) * 0.01; v.pitch = Math.max(-1.5, Math.min(1.5, v.pitch + (e.clientY - drag.y) * 0.01)); drag = { x: e.clientX, y: e.clientY };
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw(quick));
  });
  cv.addEventListener('pointerup', () => { drag = null; later(); });
  cv.addEventListener('wheel', e => { e.preventDefault(); v.zoom = Math.max(0.2, Math.min(8, v.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); later(); }, { passive: false });
  s.wrap.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!btn) return;
    if (btn.dataset.col) { colour = colours[+btn.dataset.col][1]; s.tools.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-checked', String(x === btn))); later(); }
    if (btn.dataset.z) { v.zoom = Math.max(0.2, Math.min(8, v.zoom * +btn.dataset.z)); later(); }
    if (btn.dataset.reset !== undefined) { Object.assign(v, DEFAULT_VIEW); later(); }
    if (btn.dataset.png !== undefined) void savePng(cv, base);
    if (btn.dataset.draw !== undefined) { s.close(); void toDrawing(cv, base, t('The model picture added to the drawing. Drag a corner to resize it.')); }
  });
  toast(tn(tris, '{name}: {count} triangle. Drag to turn it.', '{name}: {count} triangles. Drag to turn it.', { name: base, count: tris.toLocaleString(currentLang()) }));
}

export async function viewDicom(d: Dicom, base: string) {
  const { dicomPixels } = await import('./dicom');
  const im = d.image, s = shell(base, t('For looking at, not for diagnosis. Patient details stay hidden unless you show them, and never go into the picture.'));
  const cv = s.stage, g = cv.getContext('2d')!;
  let showPatient = false, showAll = false, frame = 0, center = im?.center ?? 0, width = im?.width ?? 1;
  const table = () => {
    s.side.innerHTML = `<label class="layer"><input type="checkbox" data-pt ${showPatient ? 'checked' : ''}> ${esc(t('Show patient details'))}</label>
      <label class="layer"><input type="checkbox" data-all ${showAll ? 'checked' : ''}> ${esc(t('All fields ({n})', { n: d.tags.length }))}</label>
      <table class="vw-info">${d.tags.filter(x => (x.name || showAll) && (showPatient || !x.patient || x.name)).map(x => row(x.name || x.tag, x.patient && !showPatient ? t('Hidden') : x.value)).join('')}</table>
      <button class="secondary press" data-sheet>${esc(t('Fields to Sheets'))}</button>`;
  };
  table();
  if (!im) { cv.parentElement!.innerHTML = `<p class="vw-empty">${esc(t(d.why))}</p>`; s.wrap.querySelector<HTMLButtonElement>('[data-draw]')!.disabled = true; s.wrap.querySelector<HTMLButtonElement>('[data-png]')!.disabled = true; }
  else {
    cv.width = im.w; cv.height = im.h; cv.classList.add('fit');
    const span = Math.max(1, im.width * 4);
    s.tools.innerHTML = `<label class="vw-range">${esc(t('Brightness'))} <input type="range" data-c min="${im.center - span}" max="${im.center + span}" step="${span / 400}" value="${im.center}"></label>
      <label class="vw-range">${esc(t('Contrast'))} <input type="range" data-w min="0" max="1" step="0.0025" value="0.5"></label>
      ${im.frames > 1 ? `<label class="vw-range">${esc(t('Frame'))} <input type="range" data-f min="1" max="${im.frames}" step="1" value="1"> <b data-fn>${esc(t('{n} of {total}', { n: 1, total: im.frames }))}</b></label>` : ''}
      <button class="secondary press" data-wreset>${esc(t('Reset'))}</button>`;
    const paint = () => g.putImageData(new ImageData(dicomPixels(im, frame, center, width) as Uint8ClampedArray<ArrayBuffer>, im.w, im.h), 0, 0);
    // a slider fires many times a frame: the image is worked out once per screen frame, from the latest values
    let raf = 0;
    const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
    s.onClose(() => cancelAnimationFrame(raf));
    paint();
    // contrast as a slider from wide (flat) to narrow (hard): the window width on a log scale around the file's own
    const widthAt = (k: number) => im.width * Math.pow(16, 1 - 2 * k);
    s.tools.addEventListener('input', e => {
      const inp = e.target as HTMLInputElement;
      if (inp.dataset.c !== undefined) center = +inp.value;
      if (inp.dataset.w !== undefined) width = widthAt(+inp.value);
      if (inp.dataset.f !== undefined) { frame = +inp.value - 1; s.tools.querySelector('[data-fn]')!.textContent = t('{n} of {total}', { n: frame + 1, total: im.frames }); }
      draw();
    });
    s.tools.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-wreset]')) { center = im.center; width = im.width; s.tools.querySelector<HTMLInputElement>('[data-c]')!.value = String(center); s.tools.querySelector<HTMLInputElement>('[data-w]')!.value = '0.5'; draw(); } });
  }
  s.wrap.addEventListener('change', e => {
    const inp = e.target as HTMLInputElement;
    if (inp.matches('[data-pt]')) { showPatient = inp.checked; table(); }
    if (inp.matches('[data-all]')) { showAll = inp.checked; table(); }
  });
  s.wrap.addEventListener('click', async e => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!btn) return;
    if (btn.dataset.png !== undefined) void savePng(cv, base);
    if (btn.dataset.draw !== undefined) { s.close(); void toDrawing(cv, base, t('The image added to the drawing. Drag a corner to resize it.')); }
    if (btn.dataset.sheet !== undefined) {
      const rows = [[t('Field'), t('Tag'), t('Type'), t('Value')], ...d.tags.filter(x => showPatient || !x.patient).map(x => [x.name, x.tag, x.vr, x.value])];
      const { openRows } = await import('./open');
      s.close();
      await openRows(t('{name} fields', { name: base }), rows);
      toast(showPatient ? tn(rows.length - 1, '{n} field opened in Sheets, patient details included.', '{n} fields opened in Sheets, patient details included.') : tn(rows.length - 1, '{n} field opened in Sheets; patient details left out.', '{n} fields opened in Sheets; patient details left out.'));
    }
  });
}

/** A picture read from a file (an iPhone photo, Photoshop's flattened picture, a camera's RAW preview) with facts about it beside. */
export async function viewPicture(base: string, pic: HTMLCanvasElement | null, facts: [string, string][], note: string, why = '') {
  const s = shell(base, note), cv = pic ?? s.stage;
  s.side.innerHTML = `<table class="vw-info">${facts.filter(f => f[1]).map(([k, v]) => row(k, v)).join('')}</table>`;
  const ok = !!pic; if (pic) s.stage.replaceWith(pic); /* (the picture itself, not a second one as large) */
  cv.classList.add('fit');
  if (!ok) { cv.parentElement!.innerHTML = `<p class="vw-empty">${esc(why || t('There is no picture to show.'))}</p>`; s.wrap.querySelector<HTMLButtonElement>('[data-draw]')!.disabled = true; s.wrap.querySelector<HTMLButtonElement>('[data-png]')!.disabled = true; }
  s.wrap.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!btn) return;
    if (btn.dataset.png !== undefined) void savePng(cv, base);
    if (btn.dataset.draw !== undefined) { s.close(); void toDrawing(cv, base, t('The picture added to the drawing. Drag a corner to resize it.'), true); }
  });
}
