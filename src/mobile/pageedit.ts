// Mark and Sign on a phone: one page fills the screen and the finger draws, highlights, writes or places a signature
// on it. Done writes the marks into the PDF itself (they print and show in every reader); Undo in the viewer takes
// them back out. Pages can be changed while marking, and the marks on each are kept until Done or Cancel.
import { visibleBox } from '../core/page-size';
import { PDFDocument, rgb, degrees, LineCapStyle, BlendMode } from 'pdf-lib';
import { state, controller, renderer } from '../app/state';
import { esc, toast } from '../app/dom';
import { sheet } from './shell';
import { t } from '../i18n/i18n';

type Pt = [number, number];
export type Mark =
  | { kind: 'ink'; pts: Pt[]; color: string; width: number; hl: boolean }
  | { kind: 'text'; u: number; v: number; text: string; color: string; size: number }
  | { kind: 'sig'; u: number; v: number; w: number; h: number; src: string };

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  prev: svg('<path d="m15 18-6-6 6-6"/>'), next: svg('<path d="m9 18 6-6-6-6"/>'),
  pen: svg('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>'),
  hl: svg('<path d="m9 11-5 5v4h4l5-5M9 11l6-6 4 4-6 6z"/><path d="M14 20h6"/>'),
  text: svg('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  undo: '<svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
};
const COLOR = (): Record<string, string> => ({ '#1B1D21': t('Black'), '#1F4FD8': t('Blue'), '#C9302C': t('Red'), '#FFD84D': t('Yellow'), '#7CE38B': t('Green'), '#FF8FC7': t('Pink') });
const PEN = ['#1B1D21', '#1F4FD8', '#C9302C'], HL = ['#FFD84D', '#7CE38B', '#FF8FC7'];

/** Display point (u right, v down, in the page's points as it is shown) to the page's own coordinates. */
export function toUser(rot: number, box: { x: number; y: number; width: number; height: number }, u: number, v: number) {
  const W = box.width, H = box.height;
  const [x, y] = rot === 90 ? [v, u] : rot === 180 ? [W - u, v] : rot === 270 ? [W - v, H - u] : [u, H - v];
  return { x: box.x + x, y: box.y + y };
}

const hex = (c: string) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);

/** Writes the marks into the PDF: ink as vector lines, text in the fonts the stamping tools use (any language: a
 *  phone's own keyboard types Bengali, Arabic or Chinese, which Helvetica cannot write), signatures as pictures. */
export async function writeMarks(bytes: Uint8Array, marks: Map<number, Mark[]>): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const { Stamper } = await import('../tools/_text'), stamper = new Stamper(pdf);
  for (const [i, list] of marks) {
    if (!list.length) continue;
    const page = pdf.getPage(i), rot = ((page.getRotation().angle % 360) + 360) % 360, box = visibleBox(page);
    for (const m of list) {
      if (m.kind === 'ink') {
        const d = m.pts.map(([u, v], k) => { const p = toUser(rot, box, u, v); return `${k ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`; }).join(' ');
        page.drawSvgPath(m.pts.length === 1 ? `${d} l0.01 0` : d, { x: 0, y: 0, borderColor: hex(m.color), borderWidth: m.width, borderOpacity: m.hl ? 0.4 : 1, borderLineCap: LineCapStyle.Round, blendMode: m.hl ? BlendMode.Multiply : undefined });
      } else if (m.kind === 'text') {
        /* the stamper places text in the page as shown (y down) with its line's middle at y: each baseline where the
           screen showed it, 0.8 of the size below the tap, then 1.25 sizes a line */
        await stamper.draw(page, m.text.split('\n').map((line, k) => ({ s: line, x: m.u, y: m.v + m.size * 0.8 + k * m.size * 1.25 - m.size * 0.35, size: m.size, color: m.color })));
      } else {
        const png = await pdf.embedPng(Uint8Array.from(atob(m.src.split(',')[1]), c => c.charCodeAt(0)));
        const p = toUser(rot, box, m.u, m.v + m.h);
        page.drawImage(png, { x: p.x, y: p.y, width: m.w, height: m.h, rotate: degrees(rot) });
      }
    }
  }
  await stamper.finish();
  return pdf.save();
}

/** The signature's resize grip answers a finger 22 px around it on screen (a 44 px target), in the page's own units. */
export const gripReach = (pageW: number, shownW: number) => 22 * pageW / (shownW > 0 ? shownW : pageW);

/** Escape cancels the page editor, as its Cancel button does, when no sheet or dialog over it took the key. */
export const edEscape = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.mb-sheetwrap, .dialog-wrap');

/** Opens a page of the PDF in view for marking, or for placing the given signature. */
export function openPageEdit(mode: 'mark' | 'sign', sig?: { src: string; w: number; h: number }) {
  const id = state.activeDoc; if (!id) return;
  const rev = controller.current(id), n = rev.pageCount;
  const marks = new Map<number, Mark[]>();
  let page = Math.min(state.currentPage, n - 1), tool: 'pen' | 'hl' | 'text' = 'pen', color = PEN[0];
  const wrap = document.createElement('div');
  wrap.className = 'mb-ed';
  wrap.innerHTML = `<header class="mb-edtop"><button class="mb-icon press" data-e="cancel" aria-label="${esc(t('Cancel'))}">${I.close}</button>
      <span class="mb-edpg"><button class="mb-icon press" data-e="prev" aria-label="${esc(t('Previous page'))}">${I.prev}</button><b dir="ltr"></b><button class="mb-icon press" data-e="next" aria-label="${esc(t('Next page'))}">${I.next}</button></span>
      <button class="mb-done press" data-e="done">${esc(t('Done'))}</button></header>
    <div class="mb-edstage"><div class="mb-edpage"><img alt=""><svg class="mb-edsvg"></svg></div></div>
    ${mode === 'mark'
      ? `<nav class="mb-edtools"><div class="mb-seg">${(['pen', 'hl', 'text'] as const).map(k => `<button class="press" data-t="${k}" aria-pressed="${k === tool}">${I[k]}<span>${esc({ pen: t('Pen'), hl: t('Highlight'), text: t('Text') }[k])}</span></button>`).join('')}</div>
        <div class="mb-swatches"></div><button class="mb-icon press" data-e="undo" aria-label="${esc(t('Undo the last mark'))}">${I.undo}</button></nav>`
      : `<nav class="mb-edtools mb-signhint"><span>${esc(t('Drag it into place. Pull the corner to size it.'))}</span></nav>`}`;
  document.body.append(wrap);
  const box = wrap.querySelector<HTMLElement>('.mb-edpage')!, img = box.querySelector('img')!, art = box.querySelector<SVGSVGElement>('svg')!;
  let dispW = 600, dispH = 800;
  const list = () => { if (!marks.has(page)) marks.set(page, []); return marks.get(page)!; };

  const swatches = () => {
    const s = wrap.querySelector('.mb-swatches'); if (!s) return;
    const set = tool === 'hl' ? HL : PEN;
    if (!set.includes(color)) color = set[0];
    s.innerHTML = set.map(c => `<button class="mb-sw press" data-c="${c}" style="--sw:${c}" aria-label="${esc(COLOR()[c])}" aria-pressed="${c === color}"></button>`).join('');
  };

  const paint = () => {
    art.innerHTML = list().map((m, k) => m.kind === 'ink'
      ? `<polyline points="${m.pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${m.color}" stroke-width="${m.width}" stroke-linecap="round" stroke-linejoin="round" ${m.hl ? 'opacity=".4" style="mix-blend-mode:multiply"' : ''}/>`
      : m.kind === 'text'
        ? `<text x="${m.u}" y="${m.v + m.size * 0.8}" font-family="Helvetica, Arial, sans-serif" font-size="${m.size}" fill="${m.color}">${m.text.split('\n').map((l, j) => `<tspan x="${m.u}" dy="${j ? m.size * 1.25 : 0}">${esc(l)}</tspan>`).join('')}</text>`
        : `<g data-sig="${k}"><image href="${m.src}" x="${m.u}" y="${m.v}" width="${m.w}" height="${m.h}"/><rect x="${m.u}" y="${m.v}" width="${m.w}" height="${m.h}" fill="transparent" stroke="var(--accent)" stroke-dasharray="4 3" stroke-width="1"/><circle data-grip cx="${m.u + m.w}" cy="${m.v + m.h}" r="${Math.max(9, dispW / 40)}" fill="var(--accent)"/><circle data-grip cx="${m.u + m.w}" cy="${m.v + m.h}" r="${gripReach(dispW, box.getBoundingClientRect().width)}" fill="transparent"/></g>`).join('');
  };

  /* each call counts: a page asked for later (quick taps on next, a turn of the phone) wins over one still drawing */
  let shown = 0, placed = false;
  const show = async () => {
    const mine = ++shown;
    wrap.querySelector('.mb-edpg b')!.textContent = `${page + 1} / ${n}`;
    const l = await renderer.sync(id, rev.id, rev.bytes), sz = l.doc.pages[page].size;
    if (mine !== shown) return;
    dispW = sz.width; dispH = sz.height;
    art.setAttribute('viewBox', `0 0 ${dispW} ${dispH}`);
    const stage = wrap.querySelector<HTMLElement>('.mb-edstage')!, k = Math.min((stage.clientWidth - 16) / dispW, (stage.clientHeight - 16) / dispH);
    Object.assign(box.style, { width: `${dispW * k}px`, height: `${dispH * k}px` });
    const src = await renderer.page(id, page, k * Math.min(2, devicePixelRatio || 1));
    if (mine !== shown) return;
    img.src = src;
    /* a signature arrives on the page in view: lower middle, about a quarter of the page wide. Until it is moved or
       sized it follows the page in view (one signature, not one on every page looked at); once placed it stays there */
    if (sig && mode === 'sign' && !placed) {
      for (const [i, l] of marks) if (i !== page) marks.set(i, l.filter(m => m.kind !== 'sig'));
      if (!list().some(m => m.kind === 'sig')) {
        const w = Math.min(160, dispW * 0.35), h = w * sig.h / sig.w;
        list().push({ kind: 'sig', u: (dispW - w) / 2, v: Math.min(dispH - h - 20, dispH * 0.72), w, h, src: sig.src });
      }
    }
    paint();
  };

  const at = (e: PointerEvent): Pt => { const r = art.getBoundingClientRect(); return [(e.clientX - r.left) * dispW / r.width, (e.clientY - r.top) * dispH / r.height]; };
  let drag: { k: number; grip: boolean; from: Pt; start: Mark } | null = null, ink: Mark | null = null;
  art.addEventListener('pointerdown', async e => {
    const p = at(e), g = (e.target as Element).closest<SVGGElement>('[data-sig]');
    if (g) { const k = +g.dataset.sig!; art.setPointerCapture(e.pointerId); drag = { k, grip: !!(e.target as Element).closest('[data-grip]'), from: p, start: { ...list()[k] } }; return; }
    if (mode !== 'mark') return;
    if (tool === 'text') {
      const { askText } = await import('../app/form');
      const typed = (await askText(t('Text')))?.trim(); if (!typed) return;
      list().push({ kind: 'text', u: p[0], v: p[1], text: typed, color, size: Math.max(10, Math.round(dispW / 40)) }); paint(); return;
    }
    art.setPointerCapture(e.pointerId);
    ink = { kind: 'ink', pts: [p], color, width: tool === 'hl' ? Math.max(8, dispW / 40) : Math.max(1.5, dispW / 300), hl: tool === 'hl' };
    list().push(ink); paint();
  });
  art.addEventListener('pointermove', e => {
    const p = at(e);
    if (drag) {
      const s = drag.start as Extract<Mark, { kind: 'sig' }>, m = list()[drag.k] as typeof s, dx = p[0] - drag.from[0], dy = p[1] - drag.from[1];
      /* placed once it is really moved or sized: a plain tap leaves it following the page in view */
      if (Math.hypot(dx, dy) > 2) placed = true;
      if (drag.grip) { m.w = Math.max(30, s.w + dx); m.h = m.w * s.h / s.w; } else { m.u = Math.max(0, Math.min(dispW - m.w, s.u + dx)); m.v = Math.max(0, Math.min(dispH - m.h, s.v + dy)); }
      paint(); return;
    }
    if (ink && ink.kind === 'ink') {
      ink.pts.push(p);
      /* (only the line being drawn grows: the rest of the page is not drawn again for each point) */
      const line = art.lastElementChild;
      if (line?.tagName.toLowerCase() === 'polyline') line.setAttribute('points', `${line.getAttribute('points')} ${p.join(',')}`); else paint();
    }
  });
  const up = () => { drag = null; ink = null; };
  art.addEventListener('pointerup', up); art.addEventListener('pointercancel', up);

  wrap.addEventListener('click', async e => {
    const el = e.target as Element;
    const pick = el.closest<HTMLElement>('[data-t]')?.dataset.t as typeof tool | undefined;
    if (pick) { tool = pick; wrap.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === tool))); swatches(); return; }
    const c = el.closest<HTMLElement>('[data-c]')?.dataset.c;
    if (c) { color = c; swatches(); return; }
    const a = el.closest<HTMLElement>('[data-e]')?.dataset.e;
    if (a === 'undo') { list().pop(); paint(); }
    if (a === 'prev' && page > 0) { page--; void show(); }
    if (a === 'next' && page < n - 1) { page++; void show(); }
    if (a === 'cancel') {
      /* marks are work: they go only when the person says so */
      if (![...marks.values()].some(l => l.length)) { end(); return; }
      sheet(t('Discard your marks?'), `<div class="mb-btns"><button class="secondary press" data-k="keep">${esc(t('Keep working on it'))}</button><button class="primary press" data-k="drop">${esc(t('Discard'))}</button></div>`, (s, close) => s.addEventListener('click', e => {
        const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
        if (k) close();
        if (k === 'drop') end();
      }));
    }
    if (a === 'done') {
      const any = [...marks.values()].some(l => l.length);
      if (!any) { end(); return; }
      const b = el.closest<HTMLButtonElement>('button')!; b.disabled = true;
      try {
        await controller.apply(id, { kind: mode, label: mode === 'sign' ? t('Signed') : t('Marked pages'), run: bytes => writeMarks(bytes, marks) });
        state.currentPage = page; end();
        toast(mode === 'sign' ? t('Signed. Save to keep it.') : t('Marks added. Save to keep them.'));
      } catch (err) { b.disabled = false; toast(t('Not done: {reason}', { reason: String((err as Error).message ?? err) }), 'bad'); }
    }
  });
  /* the page is fitted to the screen again when the phone is turned; the listener goes with the editor */
  let fit = 0;
  const onResize = () => { clearTimeout(fit); fit = window.setTimeout(() => { if (!drag && !ink) void show(); }, 150); };
  addEventListener('resize', onResize);
  const onKey = (e: KeyboardEvent) => { if (edEscape(e)) { e.preventDefault(); wrap.querySelector<HTMLElement>('[data-e="cancel"]')?.click(); } };
  addEventListener('keydown', onKey);
  const end = () => { clearTimeout(fit); removeEventListener('resize', onResize); removeEventListener('keydown', onKey); wrap.remove(); };
  swatches();
  void show();
}
