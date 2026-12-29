// Sign: draw a signature with a finger, pen or mouse (or reuse the saved one) and place it on the
// page in view. It lands as a picture in Draw, where it can be moved and resized.
import { keepTyping } from './typing';
import { toast, esc } from './dom';
import { t } from '../i18n/i18n';
import { may, refused, rightsOf } from '../core/rights';
import { state, controller, refresh, renderer } from './state';
import { drawings } from '../draw/store';
import type { Brick } from '../draw/bricks';

export const KEY = 'pdfbrick.signature';

/** Crops a drawn signature to its ink and returns it as a PNG with a see-through background. */
export function trimmed(c: HTMLCanvasElement): { src: string; w: number; h: number } | null {
  const g = c.getContext('2d')!, d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = 6, w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, out = document.createElement('canvas');
  out.width = w; out.height = h; out.getContext('2d')!.drawImage(c, x0 - pad, y0 - pad, w, h, 0, 0, w, h);
  return { src: out.toDataURL('image/png'), w, h };
}

/** How far down the page the signature goes, by its middle (0 the top, 1 the foot): the lower part of the page, unless
 *  that is not in view. Then the middle of what the person is looking at, so it is not put somewhere they must drag it
 *  back from (`shown`: where the page and the window it is seen through are on the screen). */
export function signAt(shown: { top: number; height: number; from: number; to: number } | null, usual = 0.78): number {
  if (!shown || shown.height <= 0) return usual;
  const a = Math.max(0, (shown.from - shown.top) / shown.height), b = Math.min(1, (shown.to - shown.top) / shown.height);
  if (b <= a || (usual > a + 0.02 && usual < b - 0.02)) return usual;
  return (a + b) / 2;
}
/* the page in view and its window, in Read, Edit or Draw */
function inView(page: number) {
  const el = document.querySelector<HTMLElement>(`.viewer .page[data-i="${page}"], .viewer .page:not([data-i])`), v = el?.closest('.viewer');
  if (!el || !v) return null;
  const r = el.getBoundingClientRect(), o = v.getBoundingClientRect();
  return { top: r.top, height: r.height, from: o.top, to: o.bottom };
}

export function openSign() {
  const id = state.activeDoc;
  if (!id) { toast(t('Open the PDF to sign first.')); return; }
  /* (a drawn signature is a picture put on the page; signing with a certificate is filling in) */
  if (!may(id, 'edit')) { toast(refused('edit', rightsOf(id)), 'bad'); return; }
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') as { src: string; w: number; h: number } | null; } catch { return null; } })();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide signpad" role="dialog" aria-modal="true" aria-label="${esc(t('Sign'))}"><h2>${esc(t('Sign'))}</h2>
    <p class="hint">${esc(t('Sign in the box with your finger, a pen or the mouse, or type your name.'))}</p>
    <input class="sig-type" data-type placeholder="${esc(t('Or type your name'))}" aria-label="${esc(t('Type your name to sign'))}" maxlength="60" autocomplete="name">
    <canvas width="1000" height="360" aria-label="${esc(t('Signature area'))}"></canvas>
    <label class="chk"><input type="checkbox" data-keep checked> ${esc(t('Keep this signature on this device for next time'))}</label>
    <div class="sigsaved" role="group" aria-label="${esc(t('Use saved signature'))}" hidden></div>
    <div class="row"><button class="secondary press" data-clear>${esc(t('Clear'))}</button><div class="spacer"></div><button class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press" data-place>${esc(t('Place on page'))}</button></div></div>`;
  document.body.append(wrap);
  const c = wrap.querySelector('canvas')!, g = c.getContext('2d')!;
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1B2A6B';
  let last: { x: number; y: number } | null = null;
  const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) }; };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); last = at(e); });
  c.addEventListener('pointermove', e => {
    if (!last) return;
    const p = at(e);
    g.lineWidth = e.pointerType === 'pen' && e.pressure ? 2 + e.pressure * 5 : 4;
    g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p;
  });
  c.addEventListener('pointerup', () => { last = null; });
  // a typed name is written into the box in a handwriting face (Windows' own script fonts, else the system's cursive)
  wrap.querySelector<HTMLInputElement>('[data-type]')!.addEventListener('input', e => {
    const name = (e.target as HTMLInputElement).value.trim();
    g.clearRect(0, 0, c.width, c.height);
    if (!name) return;
    let size = 150;
    const face = (n: number) => `${n}px "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive`;
    g.font = face(size); while (g.measureText(name).width > c.width - 80 && size > 40) { size -= 6; g.font = face(size); }
    g.fillStyle = '#1B2A6B'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, c.width / 2, c.height / 2);
  });
  const close = () => wrap.remove();
  /* the signature kept here, and the ones saved from Draw (Export, Save for reuse) */
  /* (the drawing code is read when Sign opens, not when PDFBrick starts) */
  let drawn: Brick[] = [], O: typeof import('../draw/own') | null = null;
  const list = wrap.querySelector<HTMLElement>('.sigsaved')!;
  const showSaved = () => {
    const one = (attr: string, src: string, name: string) => `<button class="press" ${attr} title="${esc(name)}"><img src="${src}" alt="${esc(name)}"></button>`;
    list.hidden = !saved && !drawn.length;
    list.innerHTML = `<span class="lbl">${esc(t('Use saved signature'))}</span><div>${saved ? one('data-saved', esc(saved.src), t('Your saved signature')) : ''}${drawn.map(b => { const c = O!.croppedSvg(b.clip); return c ? one(`data-drawn="${esc(b.id)}"`, `data:image/svg+xml,${encodeURIComponent(c.svg)}`, b.name) : ''; }).join('')}</div>`;
  };
  showSaved();
  void Promise.all([import('../draw/own'), import('../draw/bricks').then(m => m.listBricks())]).then(([own, l]) => { O = own; drawn = l.filter(b => b.kind === 'signature'); if (drawn.length) showSaved(); });
  const place = async (sig: { src: string; w: number; h: number; /** its own size, in points */ pt?: boolean }) => {
    /* (the page in view, or the last one when the file has fewer pages by now) */
    const rev = controller.current(id), page = Math.min(state.currentPage, rev.pageCount - 1);
    // in the part of the page in view, centred, and always on the page (a small or wide page included)
    let pw = 595, ph = 842;
    try { const sz = (await renderer.sync(id, rev.id, rev.bytes)).doc.pages[page]?.size; if (sz) { pw = sz.width; ph = sz.height; } } catch { /* A4 */ }
    const w = sig.pt && O ? O.ownSize('signature', sig.w, sig.h, pw * 0.4, ph * 0.4).w : Math.min(150, pw * 0.4), h = (sig.h / sig.w) * w;
    const x = Math.max(8, pw / 2 - w / 2), y = Math.max(8, Math.min(ph - h - 24, ph * signAt(inView(page)) - h / 2));
    const pic = `DI:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    drawings.change(id, page, q => { q.pics.push({ id: pic, x, y, w, h, src: sig.src }); });
    close();
    state.workspace = 'draw'; refresh('chrome', 'workspace', 'doc');
    void import('../workspaces/draw').then(m => m.showItem(pic));
    toast(t('Signature placed. Drag it where it belongs and pull a corner to size it, then save.'));
  };
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-x]') || e.target === wrap) close();
    if (el.closest('[data-clear]')) { g.clearRect(0, 0, c.width, c.height); wrap.querySelector<HTMLInputElement>('[data-type]')!.value = ''; }
    if (el.closest('[data-saved]') && saved) void place(saved);
    const own = drawn.find(b => b.id === el.closest<HTMLElement>('[data-drawn]')?.dataset.drawn);
    if (own) void O!.drawingOf(own).then(d => { if (d) void place({ src: d.src, w: d.w, h: d.h, pt: true }); else toast(t('That drawing could not be made into a picture.'), 'bad'); });
    if (el.closest('[data-place]')) {
      const sig = trimmed(c);
      if (!sig) { toast(t('Sign in the box first.')); return; }
      if (wrap.querySelector<HTMLInputElement>('[data-keep]')!.checked) try { localStorage.setItem(KEY, JSON.stringify(sig)); } catch { /* not fatal */ }
      void place(sig);
    }
  });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

/** The phone's own Share (nearby sharing, email…) for the file in view, where it exists. */
export const canShareFiles = () => { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; } };

/** The document as it goes to someone else: what is drawn or typed is in it, hidden slides are not. Null when the person
 *  stopped at a test that fails. */
export async function shareBytes(id: string): Promise<Uint8Array | null> {
  if (!(await (await import('./doc-tests')).mayPublish(id, 'share'))) return null;
  keepTyping();
  if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return null; }
  const H = await import('../office/hidden-slides'), hid = H.hiddenSlides(id);
  const out = hid.length ? await H.withoutHidden(id, hid) : controller.current(id).bytes.slice();
  return (await import('./going-out')).goingOut(id, out);
}
export async function shareActive() {
  const id = state.activeDoc; if (!id) return;
  const out = await shareBytes(id); if (!out) return;
  const d = controller.get(id), file = new File([out as BlobPart], /\.pdf$/i.test(d.name) ? d.name : `${d.name}.pdf`, { type: 'application/pdf' });
  try { await navigator.share({ files: [file], title: d.name }); }
  catch (e) { if ((e as Error).name !== 'AbortError') toast(t('Could not share: {reason}', { reason: (e as Error).message }), 'bad'); }
}
