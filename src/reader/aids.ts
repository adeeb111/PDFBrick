// Reading aids for the reading view, each off until chosen (View ▸ Reading aids):
//  - Ruler: a clear band that follows the pointer, the rest of the page dimmed, to keep the place in long lines.
//  - Spotlight: click a paragraph and everything else dims; click another to move it, or Esc.
//  - Magnifier: a lens over the page under the pointer, drawn sharp (the page is drawn again at the lens's size).
//  - Auto-scroll: the pages move up at a chosen speed; a small control pauses, speeds up or stops it.
import { state, renderer } from '../app/state';

export type Aid = 'ruler' | 'spotlight' | 'lens' | 'scroll';
const on = new Set<Aid>();
let viewer: HTMLElement | null = null;
export const isOn = (a: Aid) => on.has(a);

export function attach(v: HTMLElement) {
  if (viewer === v) return;
  for (const a of [...on]) off(a);
  viewer = v;
}

export function toggle(a: Aid) { if (on.has(a)) off(a); else start(a); }

export function stopAll() { for (const a of [...on]) off(a); }

function start(a: Aid) {
  if (!viewer) return;
  on.add(a);
  if (a === 'ruler') ruler(true);
  if (a === 'spotlight') spotlight(true);
  if (a === 'lens') lens(true);
  if (a === 'scroll') scroller(true);
}
function off(a: Aid) {
  on.delete(a);
  if (a === 'ruler') ruler(false);
  if (a === 'spotlight') spotlight(false);
  if (a === 'lens') lens(false);
  if (a === 'scroll') scroller(false);
}

// ---------------------------------------------------------------- ruler
let rulerEl: HTMLElement | null = null, rulerMove: ((e: PointerEvent) => void) | null = null;
function ruler(show: boolean) {
  rulerEl?.remove(); rulerEl = null;
  if (rulerMove) viewer?.removeEventListener('pointermove', rulerMove);
  rulerMove = null;
  if (!show || !viewer) return;
  rulerEl = document.createElement('div');
  rulerEl.className = 'aid-ruler'; rulerEl.setAttribute('aria-hidden', 'true');
  rulerEl.innerHTML = '<i class="top"></i><i class="band"></i><i class="bottom"></i>';
  document.body.append(rulerEl);
  // about two lines of body text at the current zoom, over the pages' window (fixed, so scrolling does not move it)
  const band = Math.round(30 * state.zoom * 1.3333);
  const place = (y: number) => {
    const b = viewer!.getBoundingClientRect(), top = Math.max(0, Math.min(b.height - band, y - b.top - band / 2));
    Object.assign(rulerEl!.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width - 12}px`, height: `${b.height}px` });
    rulerEl!.style.setProperty('--y', `${top}px`); rulerEl!.style.setProperty('--h', `${band}px`);
  };
  rulerMove = e => place(e.clientY);
  viewer.addEventListener('pointermove', rulerMove);
  const b = viewer.getBoundingClientRect(); place(b.top + b.height / 3);
}

// ---------------------------------------------------------------- spotlight
let spotClick: ((e: MouseEvent) => void) | null = null, spotKey: ((e: KeyboardEvent) => void) | null = null;
function spotlight(show: boolean) {
  document.querySelectorAll('.aid-spot').forEach(x => x.remove());
  if (spotClick) viewer?.removeEventListener('click', spotClick);
  if (spotKey) removeEventListener('keydown', spotKey);
  spotClick = null; spotKey = null;
  if (!show || !viewer) return;
  spotClick = e => {
    if (getSelection()?.toString()) return; /* selecting text, not choosing a paragraph */
    const span = (e.target as HTMLElement).closest<HTMLElement>('.tlayer span'), page = span?.closest<HTMLElement>('.page');
    if (!span || !page) return;
    const box = paragraph(span, page);
    document.querySelectorAll('.aid-spot').forEach(x => x.remove());
    const s = document.createElement('div');
    s.className = 'aid-spot'; s.setAttribute('aria-hidden', 'true');
    Object.assign(s.style, { left: `${box.x - 6}px`, top: `${box.y - 4}px`, width: `${box.w + 12}px`, height: `${box.h + 8}px` });
    page.append(s);
  };
  spotKey = e => { if (e.key === 'Escape') document.querySelectorAll('.aid-spot').forEach(x => x.remove()); };
  viewer.addEventListener('click', spotClick);
  addEventListener('keydown', spotKey);
}

/** The paragraph a word belongs to: the lines above and below it that are close together and overlap it across. */
export function paragraph(span: HTMLElement, page: HTMLElement) {
  const pb = page.getBoundingClientRect();
  const rects = [...page.querySelectorAll<HTMLElement>('.tlayer span')].map(el => { const r = el.getBoundingClientRect(); return { x: r.left - pb.left, y: r.top - pb.top, w: r.width, h: r.height }; }).filter(r => r.w > 0 && r.h > 0);
  const me = span.getBoundingClientRect(), seed = { x: me.left - pb.left, y: me.top - pb.top, w: me.width, h: me.height };
  // the lines on the page, each with its horizontal extent
  const lines: { y: number; h: number; x0: number; x1: number }[] = [];
  for (const r of rects.sort((a, b) => a.y - b.y)) {
    const l = lines.find(q => Math.abs(q.y - r.y) < r.h * 0.5 && r.x < q.x1 + r.h * 4 && r.x + r.w > q.x0 - r.h * 4);
    if (l) { l.x0 = Math.min(l.x0, r.x); l.x1 = Math.max(l.x1, r.x + r.w); l.h = Math.max(l.h, r.h); }
    else lines.push({ y: r.y, h: r.h, x0: r.x, x1: r.x + r.w });
  }
  lines.sort((a, b) => a.y - b.y);
  let k = lines.findIndex(l => seed.y >= l.y - l.h * 0.5 && seed.y <= l.y + l.h * 0.5 && seed.x + seed.w > l.x0 && seed.x < l.x1);
  if (k < 0) return seed;
  const overlap = (a: typeof lines[0], b: typeof lines[0]) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.3;
  let a = k, b = k;
  // a paragraph's lines are about one line apart; a gap of more than 1.7 lines starts another
  while (a > 0 && lines[a].y - lines[a - 1].y < lines[a].h * 1.7 && overlap(lines[a], lines[a - 1])) a--;
  while (b < lines.length - 1 && lines[b + 1].y - lines[b].y < lines[b].h * 1.7 && overlap(lines[b], lines[b + 1])) b++;
  const part = lines.slice(a, b + 1);
  const x0 = Math.min(...part.map(l => l.x0)), x1 = Math.max(...part.map(l => l.x1));
  return { x: x0, y: part[0].y, w: x1 - x0, h: part[part.length - 1].y + part[part.length - 1].h - part[0].y };
}

// ---------------------------------------------------------------- magnifier
let lensEl: HTMLElement | null = null, lensMove: ((e: PointerEvent) => void) | null = null, lensLeave: (() => void) | null = null;
const sharp = new Map<string, string>();
function lens(show: boolean) {
  lensEl?.remove(); lensEl = null;
  if (lensMove) viewer?.removeEventListener('pointermove', lensMove);
  if (lensLeave) viewer?.removeEventListener('pointerleave', lensLeave);
  lensMove = lensLeave = null;
  if (!show || !viewer) { sharp.forEach(u => URL.revokeObjectURL(u)); sharp.clear(); return; }
  lensEl = document.createElement('div');
  lensEl.className = 'aid-lens'; lensEl.setAttribute('aria-hidden', 'true'); lensEl.hidden = true;
  document.body.append(lensEl);
  const ZOOM = 2.5, R = 110;
  lensMove = e => {
    const page = (e.target as HTMLElement).closest<HTMLElement>('.page');
    if (!page || !state.activeDoc) { lensEl!.hidden = true; return; }
    const img = page.querySelector<HTMLImageElement>('img'), b = page.getBoundingClientRect();
    const i = Number(page.dataset.i), key = `${state.activeDoc}#${i}#${state.zoom.toFixed(3)}`;
    // the page drawn at the lens's zoom once, then reused; until it arrives the screen picture is enlarged
    const src = sharp.get(key) ?? img?.src ?? '';
    if (!sharp.has(key)) { sharp.set(key, ''); const dims = renderer.get(state.activeDoc)?.doc.pages[i]?.size; if (dims) void renderer.page(state.activeDoc, i, Math.min(6, (b.width * ZOOM * devicePixelRatio) / dims.width)).then(u => sharp.set(key, u)).catch(() => sharp.delete(key)); }
    lensEl!.hidden = false;
    Object.assign(lensEl!.style, { left: `${e.clientX - R}px`, top: `${e.clientY - R}px`, backgroundImage: src ? `url("${src}")` : '', backgroundSize: `${b.width * ZOOM}px ${b.height * ZOOM}px`, backgroundPosition: `${-(e.clientX - b.left) * ZOOM + R}px ${-(e.clientY - b.top) * ZOOM + R}px` });
  };
  lensLeave = () => { if (lensEl) lensEl.hidden = true; };
  viewer.addEventListener('pointermove', lensMove);
  viewer.addEventListener('pointerleave', lensLeave);
}

// ---------------------------------------------------------------- auto-scroll
let scrollEl: HTMLElement | null = null, raf = 0, speed = Number(localStorage.getItem('pdfbrick.autoscroll') ?? 40) || 40, paused = false;
function scroller(show: boolean) {
  cancelAnimationFrame(raf); scrollEl?.remove(); scrollEl = null;
  if (!show || !viewer) return;
  paused = false;
  scrollEl = document.createElement('div');
  scrollEl.className = 'aid-scroll'; scrollEl.setAttribute('role', 'group'); scrollEl.setAttribute('aria-label', 'Auto-scroll');
  const paint = () => {
    scrollEl!.innerHTML = `<button class="rbtn press" data-s="pause" aria-label="${paused ? 'Go on' : 'Pause'}">${paused ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l12-7z"/></svg>' : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'}</button>
      <button class="rbtn press" data-s="slower" aria-label="Slower"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg></button>
      <span class="aspeed" title="Pixels a second">${speed}</span>
      <button class="rbtn press" data-s="faster" aria-label="Faster"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>
      <button class="rbtn press" data-s="stop" aria-label="Stop auto-scroll"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  };
  paint();
  document.body.append(scrollEl);
  const b = viewer.getBoundingClientRect();
  Object.assign(scrollEl.style, { left: `${b.left + b.width / 2}px`, top: `${b.bottom - 64}px` });
  scrollEl.addEventListener('click', e => {
    const s = (e.target as HTMLElement).closest<HTMLElement>('[data-s]')?.dataset.s;
    if (s === 'pause') paused = !paused;
    if (s === 'slower') speed = Math.max(5, Math.round(speed / 1.25));
    if (s === 'faster') speed = Math.min(600, Math.round(speed * 1.25));
    if (s === 'stop') { off('scroll'); return; }
    try { localStorage.setItem('pdfbrick.autoscroll', String(speed)); } catch { /* not kept */ }
    paint();
  });
  let last = performance.now(), carry = 0;
  const step = (t: number) => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (!paused && viewer) {
      carry += speed * dt;
      const whole = Math.floor(carry); carry -= whole;
      if (whole) viewer.scrollTop += whole;
      if (viewer.scrollTop + viewer.clientHeight >= viewer.scrollHeight - 1) { paused = true; paint(); }
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
