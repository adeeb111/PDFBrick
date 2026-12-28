// Finishing a document made from a template (Adeeb 2026-11-29), from the "Next with" strip: put your logo in the top
// corner of the first page, or one of your saved drawings (bricks: a signature block, a network diagram, a letterhead
// you drew once). The logo is remembered on this computer so the next template takes one click.
import { keepTyping } from '../app/typing';
import { state, renderer, controller, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { toast, esc, replaceMenu, openPicker } from '../app/dom';
import type { DPic } from '../draw/model';
import { row, leadIn } from '../ui/rows';
import { MARKS } from '../ui/marks';
import { t, currentLang } from '../i18n/i18n';

const LOGO = 'pdfbrick.logo';
const remembered = () => { try { return localStorage.getItem(LOGO); } catch { return null; } };

export function menu(anchor: HTMLElement, html: string, pick: (k: string) => void) {
  // the strip may have been drawn again while the step loaded: use its button as it is now
  if (!anchor.isConnected) anchor = document.querySelector<HTMLElement>(`.nextbar [data-step="${anchor.dataset.step}"]`) ?? anchor;
  const m = document.createElement('div');
  m.className = 'menu newmenu finishmenu'; m.setAttribute('role', 'menu');
  const r = anchor.getBoundingClientRect();
  Object.assign(m.style, { position: 'fixed', left: `${Math.max(8, Math.min(r.left, innerWidth - 328))}px`, top: `${r.bottom + 4}px` });
  m.innerHTML = html;
  document.body.append(m);
  // right to left (Arabic): the menu hangs from the button's right edge, as the window mirrors
  if (document.documentElement.dir === 'rtl') m.style.left = `${Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth))}px`;
  // no room below the button (the ribbon at the foot of a phone's screen): the menu opens above it, inside the screen
  const mh = m.getBoundingClientRect().height;
  if (r.bottom + 4 + mh > innerHeight - 8) Object.assign(m.style, { top: `${Math.max(8, r.top - 4 - mh)}px`, maxHeight: `${innerHeight - 16}px`, overflowY: 'auto' });
  const quiet = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', esc_, true); };
  const close = () => { quiet(); anchor.focus({ preventScroll: true }); };
  replaceMenu('.newmenu', m, quiet);
  const out = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
  const esc_ = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  addEventListener('pointerdown', out, true); addEventListener('keydown', esc_, true);
  m.addEventListener('click', e => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (k) { close(); pick(k); } });
  m.querySelector<HTMLElement>('[data-k]')?.focus({ preventScroll: true });
}

const pageSize = (id: string, i: number) => { const p = renderer.get(id)?.doc.pages[i]; return p ? { w: p.size.width, h: p.size.height } : { w: 595, h: 842 }; };

function readPicture(): Promise<string | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/png,image/jpeg,image/svg+xml,image/webp';
    input.onchange = async () => {
      const f = input.files?.[0]; if (!f) return resolve(null);
      // drawn onto a canvas: PNG for the PDF whatever came in, and no bigger than a logo needs
      const url = URL.createObjectURL(f);
      try {
        const img = new Image(); img.src = url; await img.decode();
        const k = Math.min(1, 600 / Math.max(img.naturalWidth || 600, img.naturalHeight || 600));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round((img.naturalWidth || 600) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 300) * k));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      } catch { toast(t('That picture could not be read. Try a PNG or JPEG.'), 'bad'); resolve(null); }
      finally { URL.revokeObjectURL(url); }
    };
    input.oncancel = () => resolve(null);
    openPicker(input);
  });
}

async function placeLogo(src: string) {
  const id = state.activeDoc; if (!id) return;
  const img = new Image(); img.src = src; await img.decode().catch(() => {});
  const ratio = (img.naturalWidth || 2) / (img.naturalHeight || 1);
  const { w: pw } = pageSize(id, 0), flow = drawings.page(id, 0).frames.find(f => f.flow);
  const m = flow?.flow?.margin ?? 36, maxW = 150, maxH = 54;
  const w = Math.min(maxW, maxH * ratio), h = w / ratio;
  const pic: DPic = { id: `DP:${Date.now().toString(36)}`, x: pw - m - w, y: Math.max(12, m / 2 - h / 2 + 6), w, h, src, layer: 'drawing' };
  drawings.change(id, 0, p => { p.pics = [...p.pics.filter(x => !x.id.startsWith('DP:logo')), { ...pic, id: `DP:logo${Date.now().toString(36)}` }]; });
  refresh('doc', 'pages');
  toast(t('Logo added to the top corner of page 1. Drag it in Draw to move or resize it.'));
}

export function addLogo(anchor: HTMLElement) {
  const saved = remembered();
  const choose = async () => {
    const src = await readPicture(); if (!src) return;
    try { localStorage.setItem(LOGO, src); } catch { /* too big to remember: still placed */ }
    await placeLogo(src);
  };
  if (!saved) { void choose(); return; }
  menu(anchor, `<button role="menuitem" data-k="saved" class="logoitem"><img src="${saved}" alt=""><span><b>${esc(t('Your logo'))}</b><span>${esc(t('The one you used last time'))}</span></span></button>
    <button role="menuitem" data-k="new"><b>${esc(t('Choose a picture…'))}</b><span>${esc(t('PNG, JPEG or SVG; it is remembered for next time'))}</span></button>`,
  k => void (k === 'saved' ? placeLogo(saved) : choose()));
}

export async function addDrawing(anchor: HTMLElement) {
  const id = state.activeDoc; if (!id) return;
  const { listBricks, brickBounds } = await import('../draw/bricks');
  const bricks = await listBricks();
  if (!bricks.length) {
    toast(t('Nothing saved yet. In Draw, draw a signature, a logo or a banner, then choose Export, Save for reuse.'));
    return;
  }
  menu(anchor, bricks.map(b => `<button role="menuitem" data-k="${esc(b.id)}"><b>${esc(b.name)}</b><span>${esc(t('Saved {date}', { date: new Date(b.at).toLocaleDateString(currentLang()) }))}</span></button>`).join(''), async k => {
    const b = bricks.find(x => x.id === k); if (!b) return;
    const { pasteClip } = await import('../draw/features');
    const i = Math.min(state.currentPage, controller.current(id).pageCount - 1), { w, h } = pageSize(id, i), bb = brickBounds(b.clip);
    drawings.change(id, i, p => { pasteClip(p, b.clip, w / 2 - (bb.x + bb.w / 2), h / 2 - (bb.y + bb.h / 2)); });
    refresh('doc', 'pages');
    toast(t('{name} added to page {page}. Move it in Draw.', { name: b.name, page: i + 1 }));
  });
}


/** Confidential, Draft and the like across every page (a faint diagonal watermark), or the full watermark, stamp and
 *  header and footer tools for anything else. Marks go into the pages, so they are best added when the text is done. */
export function addMark(anchor: HTMLElement) {
  menu(anchor, `${MARKS.map(([mk, colour, h]) => `<button role="menuitem" data-k="m:${mk}">${leadIn('mark', colour)}<span class="rt"><b>${mk.charAt(0) + mk.slice(1).toLowerCase()}</b><span>${h}</span></span></button>`).join('')}
    <button role="menuitem" data-k="t:watermark">${row('mark', t('Your own watermark…'), t('Text or a picture'))}</button>
    <button role="menuitem" data-k="t:stamp">${row('stamp', t('A stamp…'), t('Approved, Paid, Received'))}</button>
    <button role="menuitem" data-k="t:header-footer">${row('header', t('In the header or footer…'), t('On every page'))}</button>`,
  async k => {
    const id = state.activeDoc; if (!id) return;
    keepTyping();
    if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
    if (k.startsWith('t:')) { await (await import('../app/actions')).runTool(k.slice(2)); return; }
    const [text, color] = MARKS.find(m => `m:${m[0]}` === k)!;
    const { applyWatermark } = await import('../tools/edit/watermark');
    await controller.apply(id, { kind: 'watermark', label: t('{mark} on every page', { mark: text }), run: bytes => applyWatermark(bytes, { kind: 'text', text, size: text.length > 10 ? 54 : 72, color, opacity: 18, layout: 'diagonal' }, null) });
    refresh('doc', 'pages');
    const flow = drawings.page(id, 0).frames.some(f => f.flow);
    const mark = text.charAt(0) + text.slice(1).toLowerCase();
    toast(flow ? t('{mark} is on every page: you see it on the File tab and when printed, not while typing. Undo takes it away.', { mark }) : t('{mark} is on every page. Undo takes it away.', { mark }));
  });
}

/** A soft page colour on every page (or White to take it off). A document keeps it as it grows; for other files it is
 *  put on the pages there are now. Print can still leave it out to save ink. */
export async function addPageColor(anchor: HTMLElement) {
  const { PAGE_COLORS, withPageColor } = await import('../core/page-color');
  const opts: [string, string][] = [['', 'White'], ...PAGE_COLORS];
  menu(anchor, opts.map(([c, l]) => `<button role="menuitem" data-k="c:${c}" class="logoitem"><i class="swatch" style="background:${c || '#fff'}"></i><span><b>${l === 'White' ? esc(t('White')) : l}</b><span>${esc(c ? t('Prints as well; Print can leave it out') : t('No colour'))}</span></span></button>`).join(''), async k => {
    const id = state.activeDoc; if (!id) return;
    keepTyping();
    const color = k.slice(2) || null, label = opts.find(o => o[0] === (color ?? ''))![1];
    const flow = drawings.page(id, 0).frames.find(f => f.flow);
    if (flow) {
      drawings.change(id, 0, p => { const f = p.frames.find(x => x.flow); if (f) f.flow = { ...f.flow!, bg: color ?? undefined }; });
      const { commitDrawings } = await import('../draw/commit');
      await commitDrawings(id, 'editable', true);
    } else {
      if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
      await controller.apply(id, { kind: 'page-color', label: t('Page colour: {colour}', { colour: label }), run: bytes => withPageColor(bytes, color) });
    }
    refresh('doc', 'pages');
    toast(color ? t('Pages are {colour} now. Pick White to take it off.', { colour: label.toLowerCase() }) : t('Pages are white again.'));
  });
}
