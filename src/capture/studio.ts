// Screenshot Studio: take screenshots (the whole screen, a window or a browser tab, after a delay if wanted, then the
// part that matters), or paste them (Windows + Shift + S, then Ctrl+V here). Mark them up with boxes, arrows and
// numbered steps, black out what is private, read their text (OCR), and make them into a numbered how-to document,
// pictures, or a drawing. Nothing leaves this computer.
import { onLinux } from '../core/system';
import { toast, esc, download } from '../app/dom';
import { t, tn, locale } from '../i18n/i18n';
import { ask } from '../app/form';
import { unsavedElsewhere } from '../app/state';

type Mark = { k: 'box' | 'arrow' | 'black'; x: number; y: number; x2: number; y2: number } | { k: 'num'; x: number; y: number; n: number };
interface Shot { id: string; img: ImageBitmap; caption: string; marks: Mark[] }
type Tool = 'box' | 'arrow' | 'num' | 'black';
const ACCENT = '#D93B2B'; /* markup red, the usual colour for screenshot callouts */

/** One frame of the screen, window or tab the person picks, after the delay. null when cancelled or not possible. */
async function grab(delay: number): Promise<ImageBitmap | null> {
  if (!navigator.mediaDevices?.getDisplayMedia) { toast((onLinux() ? t('Screen capture is not available here. Take a screenshot with your desktop’s own tool, then press Ctrl+V in Screenshot Studio.') : t('Screen capture is not available here. Take a screenshot with Windows + Shift + S, then press Ctrl+V in Screenshot Studio.')), 'bad'); return null; }
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }); }
  catch { return null; }
  try {
    for (let s = delay; s > 0; s--) { toast(t('Taking the screenshot in {s}…', { s })); await new Promise(r => setTimeout(r, 1000)); }
    const v = document.createElement('video'); v.srcObject = stream; v.muted = true; await v.play();
    await new Promise(r => setTimeout(r, 250)); /* the first frame can be blank */
    return await createImageBitmap(v);
  } finally { stream.getTracks().forEach(t => t.stop()); }
}

/** The part of a picture the person drags over, or chooses with the arrow keys (full screen, over the frozen frame). Enter
 *  with nothing chosen, or a click without a drag, keeps all of it; Esc cancels. */
function pickRegion(img: ImageBitmap): Promise<ImageBitmap | null> {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'capregion'; el.tabIndex = -1;
    /* (a dialog of its own: read out as one, and no key reaches the app behind it while it is open) */
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('Drag over the part to keep, or choose it with the arrow keys and Shift + arrow keys. Enter keeps it, or all when nothing is chosen. Esc cancels.'));
    const c = document.createElement('canvas'); el.append(c);
    el.insertAdjacentHTML('beforeend', `<p class="caphint">${esc(t('Drag over the part to keep, or choose it with the arrow keys and Shift + arrow keys. Enter keeps it, or all when nothing is chosen. Esc cancels.'))}</p><div class="capsel" hidden></div>`);
    document.body.append(el); el.focus();
    const k = Math.min(innerWidth / img.width, innerHeight / img.height), ox = (innerWidth - img.width * k) / 2, oy = (innerHeight - img.height * k) / 2;
    c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; c.style.width = `${innerWidth}px`; c.style.height = `${innerHeight}px`;
    const g = c.getContext('2d')!; g.scale(devicePixelRatio, devicePixelRatio); g.drawImage(img, ox, oy, img.width * k, img.height * k);
    const sel = el.querySelector<HTMLElement>('.capsel')!;
    let from: { x: number; y: number } | null = null, keyed: { x: number; y: number; x2: number; y2: number } | null = null;
    const done = (v: ImageBitmap | null) => { el.remove(); resolve(v); };
    el.addEventListener('keydown', e => { e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { done(null); return; }
      if (e.key === 'Enter') { if (keyed) void keep(keyed.x, keyed.y, keyed.x2, keyed.y2); else done(img); return; }
      const d = ARROWS[e.key]; if (!d || from) return;
      /* the first arrow shows a box in the middle; then the arrows move it, and Shift with them sizes it (Ctrl: finely) */
      const step = e.ctrlKey ? 1 : 16;
      keyed = keyed ? nudge(keyed, d[0] * step, d[1] * step, e.shiftKey, innerWidth, innerHeight, Math.max(16, 9 * k)) : { x: innerWidth / 4, y: innerHeight / 4, x2: innerWidth * 3 / 4, y2: innerHeight * 3 / 4 };
      sel.hidden = false; Object.assign(sel.style, { left: `${keyed.x}px`, top: `${keyed.y}px`, width: `${keyed.x2 - keyed.x}px`, height: `${keyed.y2 - keyed.y}px` });
    });
    el.addEventListener('pointerdown', e => { keyed = null; from = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); sel.hidden = false; Object.assign(sel.style, { left: `${e.clientX}px`, top: `${e.clientY}px`, width: '0', height: '0' }); });
    el.addEventListener('pointermove', e => { if (!from) return; Object.assign(sel.style, { left: `${Math.min(e.clientX, from.x)}px`, top: `${Math.min(e.clientY, from.y)}px`, width: `${Math.abs(e.clientX - from.x)}px`, height: `${Math.abs(e.clientY - from.y)}px` }); });
    el.addEventListener('pointerup', e => { if (!from) return; const a = from; from = null; void keep(a.x, a.y, e.clientX, e.clientY); });
    const keep = async (ax: number, ay: number, bx: number, by: number) => {
      const x0 = (Math.min(bx, ax) - ox) / k, y0 = (Math.min(by, ay) - oy) / k, w = Math.abs(bx - ax) / k, h = Math.abs(by - ay) / k;
      if (w < 8 || h < 8) { done(img); return; }
      const r = within(x0, y0, w, h, img.width, img.height);
      if (!r) { done(img); return; }
      done(await createImageBitmap(img, r.x, r.y, r.w, r.h));
    };
  });
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** A box moved by dx, dy inside W x H, or with `size` its far corner moved, never closer than `least` to the first (0: anywhere, so an arrow can turn round). */
export function nudge(b: { x: number; y: number; x2: number; y2: number }, dx: number, dy: number, size: boolean, W: number, H: number, least: number) {
  const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(z, v));
  if (size) return { ...b, x2: clamp(b.x2 + dx, least ? Math.min(W, b.x + least) : 0, W), y2: clamp(b.y2 + dy, least ? Math.min(H, b.y + least) : 0, H) };
  const mx = clamp(dx, -Math.min(b.x, b.x2), W - Math.max(b.x, b.x2)), my = clamp(dy, -Math.min(b.y, b.y2), H - Math.max(b.y, b.y2));
  return { x: b.x + mx, y: b.y + my, x2: b.x2 + mx, y2: b.y2 + my };
}

/** The part of a W x H picture inside a dragged box (picture pixels; it may start or end outside the picture, in the
 *  bands beside it): cut at the picture's edges on every side, so nothing outside the box is kept. null when the box
 *  misses the picture. */
export function within(x0: number, y0: number, w: number, h: number, W: number, H: number) {
  const x = Math.max(0, Math.round(x0)), y = Math.max(0, Math.round(y0));
  const x1 = Math.min(W, Math.round(x0 + w)), y1 = Math.min(H, Math.round(y0 + h));
  return x1 - x >= 1 && y1 - y >= 1 ? { x, y, w: x1 - x, h: y1 - y } : null;
}

/** The shot with its marks drawn in, as a canvas at full size. */
function flatten(s: Shot): OffscreenCanvas {
  const c = new OffscreenCanvas(s.img.width, s.img.height), g = c.getContext('2d')!;
  g.drawImage(s.img, 0, 0);
  const lw = Math.max(2, Math.round(Math.min(s.img.width, s.img.height) / 220));
  for (const m of s.marks) {
    g.lineWidth = lw; g.strokeStyle = ACCENT; g.fillStyle = ACCENT;
    if (m.k === 'black') { g.fillStyle = '#000'; g.fillRect(Math.min(m.x, m.x2), Math.min(m.y, m.y2), Math.abs(m.x2 - m.x), Math.abs(m.y2 - m.y)); }
    else if (m.k === 'box') { g.strokeRect(Math.min(m.x, m.x2), Math.min(m.y, m.y2), Math.abs(m.x2 - m.x), Math.abs(m.y2 - m.y)); }
    else if (m.k === 'arrow') {
      const a = Math.atan2(m.y2 - m.y, m.x2 - m.x), head = lw * 5;
      g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x2 - Math.cos(a) * head * 0.6, m.y2 - Math.sin(a) * head * 0.6); g.stroke();
      g.beginPath(); g.moveTo(m.x2, m.y2); g.lineTo(m.x2 - head * Math.cos(a - 0.45), m.y2 - head * Math.sin(a - 0.45)); g.lineTo(m.x2 - head * Math.cos(a + 0.45), m.y2 - head * Math.sin(a + 0.45)); g.closePath(); g.fill();
    } else if (m.k === 'num') {
      const r = lw * 6;
      g.beginPath(); g.arc(m.x, m.y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#FFF'; g.font = `600 ${Math.round(r * 1.1)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(m.n), m.x, m.y + 1);
    }
  }
  return c;
}

export async function openScreenshotStudio() {
  if (document.querySelector('.capdlg')) return;
  const shots: Shot[] = [];
  let cur = -1, tool: Tool = 'box', delay = 0;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog capdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Screenshot Studio'))}">
    <div class="fhead"><h2>${esc(t('Screenshot Studio'))}</h2><span class="grow"></span>
      <select data-delay aria-label="${esc(t('Delay'))}"><option value="0">${esc(t('No delay'))}</option>${[3, 5, 10].map(n => `<option value="${n}">${esc(tn(n, 'After {n} second', 'After {n} seconds'))}</option>`).join('')}</select>
      <button class="primary press" data-take>${esc(t('Take a screenshot'))}</button></div>
    <p class="hint">${esc((onLinux() ? t('Take a screenshot with your desktop’s own tool and press Ctrl+V here.') : t('Pick a screen, window or tab, then drag over the part to keep. Or take one with Windows + Shift + S and press Ctrl+V here.')))}</p>
    <div class="capbody"><nav class="captray" aria-label="${esc(t('Screenshots'))}"></nav>
      <div class="capmain"><div class="captools" role="radiogroup" aria-label="${esc(t('Mark up'))}">${([['box', t('Box')], ['arrow', t('Arrow')], ['num', t('Step number')], ['black', t('Black out')]] as [Tool, string][]).map(([v, l]) => `<label><input type="radio" name="captool" value="${v}"${v === tool ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}<button class="secondary press" data-undo>${esc(t('Undo mark'))}</button><button class="secondary press" data-ocr>${esc(t('Copy its text'))}</button><button class="secondary press" data-del>${esc(t('Remove'))}</button></div>
        <div class="capstage"><canvas tabindex="0" role="application" aria-label="${esc(t('Screenshot'))}" aria-describedby="capkeys"></canvas><p class="hint capempty">${esc(t('No screenshots yet.'))}</p></div>
        <p class="hint" id="capkeys" hidden>${esc(t('With the keyboard, on the picture: Enter adds a mark, the arrow keys move it, Shift + arrow keys size it.'))}</p>
        <label class="fl">${esc(t('Caption'))}<input data-caption placeholder="${esc(t('What this step shows, for the how-to document'))}" autocomplete="off"></label></div></div>
    <div class="row ffoot"><span class="grow"></span><button class="secondary press" data-png>${esc(t('Save as pictures'))}</button><button class="secondary press" data-draw>${esc(t('Open in Draw'))}</button><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="primary press" data-doc>${esc(t('Make a how-to document'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const $ = <T extends Element = HTMLElement>(s: string) => wrap.querySelector<T>(s)!;
  const canvas = $<HTMLCanvasElement>('.capstage canvas'), stage = $('.capstage');
  let view = { k: 1, ox: 0, oy: 0 };
  const add = (img: ImageBitmap) => { shots.push({ id: Math.random().toString(36).slice(2), img, caption: '', marks: [] }); cur = shots.length - 1; draw(); $<HTMLInputElement>('[data-caption]').focus(); };
  const draw = () => {
    $('.captray').innerHTML = shots.map((s, i) => `<button class="${i === cur ? 'on' : ''}" data-i="${i}" aria-label="${esc(t('Screenshot {n}', { n: i + 1 }))}"><b>${i + 1}</b><span>${esc(s.caption || `${s.img.width} × ${s.img.height}`)}</span></button>`).join('');
    $('.capempty').hidden = shots.length > 0; canvas.hidden = !shots.length; $('#capkeys').hidden = !shots.length;
    $<HTMLInputElement>('[data-caption]').value = shots[cur]?.caption ?? '';
    /* what needs a screenshot, or a mark on it, is off without one; the keyboard goes to the main button instead */
    const s = shots[cur], off: [string, boolean][] = [['[data-undo]', !s?.marks.length], ['[data-ocr]', !s], ['[data-del]', !s]];
    for (const [q, no] of off) { const b = $<HTMLButtonElement>(q), had = no && document.activeElement === b; b.disabled = no; if (had) $('[data-take]').focus(); }
    paint();
  };
  /* the picture alone: once for each time the screen is drawn, however fast the pointer moves */
  let due = 0;
  const soon = () => { due ||= requestAnimationFrame(() => { due = 0; paint(); }); };
  const paint = () => {
    const s = shots[cur]; if (!s) return;
    const box = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    canvas.width = box.width * dpr; canvas.height = box.height * dpr; canvas.style.width = `${box.width}px`; canvas.style.height = `${box.height}px`;
    const k = Math.min(box.width / s.img.width, box.height / s.img.height, 1.5);
    view = { k, ox: (box.width - s.img.width * k) / 2, oy: (box.height - s.img.height * k) / 2 };
    const g = canvas.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, box.width, box.height);
    g.drawImage(flatten(s), view.ox, view.oy, s.img.width * k, s.img.height * k);
  };
  const at = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.ox) / view.k, y: (e.clientY - r.top - view.oy) / view.k }; };
  let start: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', e => {
    const s = shots[cur]; if (!s) return;
    const p = at(e);
    if (tool === 'num') { s.marks.push({ k: 'num', x: p.x, y: p.y, n: s.marks.filter(m => m.k === 'num').length + 1 }); draw(); return; }
    start = p; canvas.setPointerCapture(e.pointerId);
    s.marks.push({ k: tool, x: p.x, y: p.y, x2: p.x, y2: p.y });
  });
  canvas.addEventListener('pointermove', e => { const s = shots[cur]; if (!start || !s) return; const m = s.marks[s.marks.length - 1] as { x2: number; y2: number }, p = at(e); m.x2 = p.x; m.y2 = p.y; soon(); });
  canvas.addEventListener('pointerup', () => { const s = shots[cur]; if (start && s) { const m = s.marks[s.marks.length - 1] as { x: number; y: number; x2: number; y2: number }; if (Math.hypot(m.x2 - m.x, m.y2 - m.y) < 4) s.marks.pop(); draw(); } start = null; });
  /* the same marks from the keyboard: Enter puts one in the middle, the arrows move the last one, Shift with them sizes it */
  canvas.addEventListener('keydown', e => {
    const s = shots[cur]; if (!s || start || e.ctrlKey || e.altKey || e.metaKey) return;
    const W = s.img.width, H = s.img.height, d = ARROWS[e.key], m = s.marks[s.marks.length - 1];
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      s.marks.push(tool === 'num' ? { k: 'num', x: W / 2, y: H / 2, n: s.marks.filter(m => m.k === 'num').length + 1 } : { k: tool, x: W * 3 / 8, y: H * 3 / 8, x2: W * 5 / 8, y2: H * 5 / 8 });
      draw(); return;
    }
    if (!d || !m) return;
    e.preventDefault();
    const step = Math.max(1, Math.round(Math.min(W, H) / 100)), num = m.k === 'num', b = nudge(num ? { x: m.x, y: m.y, x2: m.x, y2: m.y } : m, d[0] * step, d[1] * step, e.shiftKey && !num, W, H, 0);
    Object.assign(m, num ? { x: b.x, y: b.y } : { x: b.x, y: b.y, x2: b.x2, y2: b.y2 });
    soon();
  });
  wrap.querySelector('.captools')!.addEventListener('change', e => { tool = (e.target as HTMLInputElement).value as Tool; });
  $<HTMLSelectElement>('[data-delay]').addEventListener('change', e => { delay = Number((e.target as HTMLSelectElement).value); });
  $<HTMLInputElement>('[data-caption]').addEventListener('input', e => { const s = shots[cur]; if (s) { s.caption = (e.target as HTMLInputElement).value; wrap.querySelector(`.captray [data-i="${cur}"] span`)!.textContent = s.caption || `${s.img.width} × ${s.img.height}`; } });
  // pasted pictures (Windows + Shift + S puts the screenshot on the clipboard)
  const paste = async (e: ClipboardEvent) => {
    /* (words go where the cursor is; a picture is the next screenshot, though the caption has the cursor) */
    if ((e.target as HTMLElement).closest?.('input, textarea') && e.clipboardData?.types.includes('text/plain')) return;
    const item = [...(e.clipboardData?.items ?? [])].find(i => i.type.startsWith('image/'));
    const f = item?.getAsFile(); if (!f) return;
    e.preventDefault(); add(await createImageBitmap(f));
  };
  addEventListener('paste', paste);
  /* removed screenshots are kept until the studio closes, so Undo can bring one back */
  const gone: Shot[] = [];
  let asking = false;
  /* one redraw a frame while the window is being resized */
  let queued = 0;
  const framed = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
  /* (reloading or closing PDFBrick asks first, as Close here does) */
  const unsaved = () => (shots.length ? [t('Screenshot Studio')] : []); unsavedElsewhere.add(unsaved);
  const close = () => { unsavedElsewhere.delete(unsaved); cancelAnimationFrame(queued); shots.forEach(s => s.img.close()); gone.forEach(s => s.img.close()); wrap.remove(); removeEventListener('paste', paste); removeEventListener('keydown', keys, true); removeEventListener('resize', framed); };
  // closing throws the screenshots away, so it asks first when there are any
  const leave = async () => {
    if (shots.length) { asking = true; try { if (!(await ask(t('Close without saving the changes?'), t('Close without saving')))) return; } finally { asking = false; } }
    close();
  };
  /* (not while a screenshot is being taken, nor while asking; Esc in the caption only leaves the caption) */
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || wrap.hidden || asking || document.querySelector('.capregion')) return;
    e.preventDefault();
    if ((e.target as HTMLElement).closest?.('.capdlg input')) { (e.target as HTMLElement).blur(); return; }
    void leave();
  };
  addEventListener('keydown', keys, true); addEventListener('resize', framed);

  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    const i = el.closest<HTMLElement>('.captray [data-i]')?.dataset.i; if (i) { cur = Number(i); draw(); wrap.querySelector<HTMLElement>(`.captray [data-i="${cur}"]`)?.focus(); return; }
    if (el.closest('[data-x]')) { void leave(); return; }
    if (el.closest('[data-take]')) {
      wrap.hidden = true;
      let frame: ImageBitmap | null = null, part: ImageBitmap | null = null;
      try { frame = await grab(delay); part = frame && await pickRegion(frame); }
      catch (err) { toast(t('The screenshot could not be taken: {reason}', { reason: (err as Error).message }), 'bad'); }
      finally { wrap.hidden = false; }
      if (part) add(part); if (frame && part !== frame) frame.close();
      return;
    }
    const s = shots[cur];
    if (el.closest('[data-undo]') && s) { s.marks.pop(); draw(); return; }
    if (el.closest('[data-del]') && s) {
      const at = cur, shot = shots.splice(at, 1)[0];
      gone.push(shot); cur = Math.min(cur, shots.length - 1); draw();
      toast(t('Removed'), 'ok', { label: t('Undo'), run: () => { if (!wrap.isConnected || !gone.includes(shot)) return; gone.splice(gone.indexOf(shot), 1); shots.splice(Math.min(at, shots.length), 0, shot); cur = shots.indexOf(shot); draw(); } });
      return;
    }
    try { await act(el, s); } catch (err) { toast(t('That did not work: {reason}', { reason: (err as Error).message }), 'bad'); }
  });
  // the steps that read or write the screenshots: a failure says why instead of stopping silently
  const act = async (el: HTMLElement, s: Shot | undefined) => {
    if (el.closest('[data-ocr]') && s) {
      toast(t('Reading the text…'));
      const text = await ocrText(s);
      if (!text) { toast(t('No text was found in this screenshot.'), 'bad'); return; }
      await navigator.clipboard.writeText(text).then(() => toast(t('Text copied.')), () => toast(t('The text could not be put on the clipboard.'), 'bad'));
      return;
    }
    if (!shots.length) { if (el.closest('[data-png], [data-draw], [data-doc]')) toast(t('Take or paste a screenshot first.')); return; }
    if (el.closest('[data-png]')) {
      const files = await Promise.all(shots.map(async (x, n) => ({ name: `${String(n + 1).padStart(2, '0')} ${(x.caption || 'Screenshot').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60)}.png`, bytes: new Uint8Array(await (await flatten(x).convertToBlob({ type: 'image/png' })).arrayBuffer()) })));
      if (files.length === 1) download(files[0].name, files[0].bytes, 'image/png');
      else { const { zipSync } = await import('fflate'); download('Screenshots.zip', zipSync(Object.fromEntries(files.map(f => [f.name, f.bytes]))), 'application/zip'); }
      return;
    }
    if (el.closest('[data-draw]')) { const d = await toDrawing(shots); close(); await d(); return; }
    if (el.closest('[data-doc]')) { const bytes = await howTo(shots); const { openFiles } = await import('../app/actions'); close(); await openFiles([{ name: 'How-to.pdf', bytes }]); toast(t('How-to document made: each screenshot is a numbered step with its caption.')); }
  };
  draw();
}

const RTL_WORD = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/, LETTER = /\p{L}/u;
/** The words of one line in the order they are read, from where they stand on the picture. A line mostly in Arabic or
 *  Hebrew is read from the right; the words of the other direction inside a line keep their own order (Latin words and
 *  the numbers after them in an Arabic line, Arabic words in an English one). */
export function inReadingOrder(words: { x: number; s: string }[]): string {
  const at = [...words].sort((a, b) => a.x - b.x).map(w => ({ s: w.s, d: !LETTER.test(w.s) ? '' : RTL_WORD.test(w.s) ? 'r' : 'l' }));
  const rtl = at.filter(w => w.d === 'r').length > at.filter(w => w.d === 'l').length, other = rtl ? 'l' : 'r';
  if (rtl) at.reverse();
  for (let i = 0; i < at.length; i++) {
    /* a run of the other direction: from its first word to its last, with the numbers and signs between and, in an
       Arabic line, those that stand after its last word (Version 2.0) */
    if (!at[i].d && rtl) { let k = i; while (k < at.length && !at[k].d) k++; if (at[k]?.d !== other) { i = k - 1; continue; } }
    else if (at[i].d !== other) continue;
    let end = i; for (let k = i; k < at.length && (!at[k].d || at[k].d === other); k++) if (at[k].d) end = k;
    at.splice(i, end - i + 1, ...at.slice(i, end + 1).reverse());
    i = end;
  }
  return at.map(w => w.s).join(' ');
}

/** The screenshot's words, read on this computer. */
async function ocrText(s: Shot): Promise<string> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create(), png = await doc.embedPng(new Uint8Array(await (await flatten(s).convertToBlob({ type: 'image/png' })).arrayBuffer()));
  // drawn at 72 per inch so OCR reads the pixels as they are
  doc.addPage([s.img.width, s.img.height]).drawImage(png, { x: 0, y: 0, width: s.img.width, height: s.img.height });
  const { recognise } = await import('../tools/optimize/ocr'), { renderer } = await import('../app/state');
  const words = (await recognise(renderer, await doc.save(), (await import('../tools/optimize/ocr-langs')).ownLangs(), null, false)).get(0) ?? [];
  // words back into lines by their height on the picture
  const lines: { y: number; h: number; w: typeof words }[] = [];
  for (const w of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) { const l = lines.find(q => Math.abs(q.y - w.y) < Math.max(q.h, w.h) * 0.6); if (l) l.w.push(w); else lines.push({ y: w.y, h: w.h, w: [w] }); }
  return lines.map(l => inReadingOrder(l.w)).join('\n');
}

/** A how-to document: a title page line, then each screenshot as "Step n" with its caption, the picture fitted under
 *  it, two to a page when they are wide and short. */
async function howTo(shots: Shot[]): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const { Stamper } = await import('../tools/_text'), { facesFor } = await import('../text/fonts');
  const doc = await PDFDocument.create(), st = new Stamper(doc);
  const W = 595.28, H = 841.89, M = 54, maxW = W - 2 * M;
  // text in any language: drawn in embedded fonts that have its letters (the standard fonts turned all but Western
  // European letters into "?"), each part of a line in the font that has it
  const runs = async (t: string, size: number, bold: boolean) => (await facesFor(t, 'Noto Sans', bold, false)).map(r => ({ s: r.s, w: ((r.face.fk as unknown as { layout(s: string): { advanceWidth: number } }).layout(r.s).advanceWidth / r.face.fk.unitsPerEm) * size }));
  const width = async (t: string, size: number) => (await runs(t, size, false)).reduce((a, r) => a + r.w, 0);
  /** Text with its baseline at y (PDF space, y up). */
  const put = async (page: import('pdf-lib').PDFPage, t: string, x: number, y: number, size: number, color: string, bold = false) => {
    let at = x; const stamps = [];
    for (const r of await runs(t, size, bold)) { stamps.push({ s: r.s, x: at, y: H - y - size * 0.35, size, color, bold }); at += r.w; }
    await st.draw(page, stamps);
  };
  /** A caption cut into lines that fit; a word longer than a line (or text without spaces) is cut between letters. */
  const wrap = async (t: string, size: number) => {
    const out: string[] = []; let line = '';
    for (const word of t.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (await width(next, size) <= maxW) { line = next; continue; }
      if (line) out.push(line);
      line = '';
      for (const g of [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)].map(x => x.segment)) {
        if (line && await width(line + g, size) > maxW) { out.push(line); line = g; } else line += g;
      }
    }
    if (line) out.push(line);
    return out;
  };
  let page = doc.addPage([W, H]), y = H - M;
  await put(page, t('How-to'), M, y - 20, 22, '#1A1A1F', true);
  await put(page, tn(shots.length, '{n} step · {date}', '{n} steps · {date}', { date: new Date().toLocaleDateString(locale()) }), M, y - 40, 10, '#73737F');
  y -= 70;
  for (const [n, s] of shots.entries()) {
    const png = await doc.embedPng(new Uint8Array(await (await flatten(s).convertToBlob({ type: 'image/png' })).arrayBuffer()));
    const k0 = Math.min(maxW / png.width, (H - 2 * M) / png.height, 1), full = png.height * k0;
    const capLines = await wrap(s.caption.trim(), 11);
    // the step starts on a new page when it does not fit here and would on a page of its own
    const need = 24 + capLines.length * 15 + 6 + full + 30;
    if (y - need < M && y < H - M) { page = doc.addPage([W, H]); y = H - M; }
    await put(page, t('Step {n}', { n: n + 1 }), M, y - 14, 14, '#D93B2B', true);
    y -= 24;
    for (const l of capLines) {
      if (y - 15 < M) { page = doc.addPage([W, H]); y = H - M; }
      await put(page, l, M, y - 11, 11, '#1F1F26'); y -= 15;
    }
    y -= 6;
    // the picture fills the room left under its caption; when that is too little, it goes on the next page
    if (y - M < Math.min(full, 160)) { page = doc.addPage([W, H]); y = H - M; }
    const ih = Math.min(full, y - M), k = ih / png.height, iw = png.width * k;
    page.drawRectangle({ x: M - 0.5, y: y - ih - 0.5, width: iw + 1, height: ih + 1, borderColor: rgb(0.8, 0.82, 0.85), borderWidth: 0.6 });
    page.drawImage(png, { x: M, y: y - ih, width: iw, height: ih });
    y -= ih + 30;
  }
  await st.finish();
  return doc.save();
}

/** Words in lines of at most n letters. */
const lines = (s: string, n: number) => s.trim().split(/\s+/).reduce((a, w) => { const l = a[a.length - 1]; if (l && l.length + w.length + 1 > n) a.push(w); else a[a.length - 1] = l ? `${l} ${w}` : w; return a; }, ['']).join('\n');
/** Where pictures go to all fit on a page, each as large as the number of columns that suits them best allows, with room
 *  for a caption under it. Places are counted from the page's middle (as Draw puts ready-made items on a page). */
export function onPage(sizes: { w: number; h: number }[], W: number, H: number) {
  const M = 30, gap = 16, cap = 30, n = sizes.length;
  const at = (cols: number) => {
    const rows = Math.ceil(n / cols), cw = (W - 2 * M - gap * (cols - 1)) / cols, ch = (H - 2 * M - gap * (rows - 1)) / rows - cap;
    const list = sizes.map((s, i) => { const k = Math.min(cw / s.w, ch / s.h, 1); return { x: M + (i % cols) * (cw + gap) - W / 2, y: M + Math.floor(i / cols) * (ch + cap + gap) - H / 2, w: s.w * k, h: s.h * k, room: cw }; });
    return { list, area: ch > 0 ? list.reduce((a, r) => a + r.w * r.h, 0) : -1 };
  };
  return Array.from({ length: Math.max(1, n) }, (_, i) => at(i + 1)).reduce((a, b) => (b.area > a.area ? b : a)).list;
}

/** The screenshots on a new drawing, each with its caption under it, to mark up further with Draw's own tools. */
async function toDrawing(shots: Shot[]) {
  const pics = await Promise.all(shots.map(async s => ({ s, url: await new Promise<string>(res => { void flatten(s).convertToBlob({ type: 'image/png' }).then(b => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); }); }) })));
  return async () => {
    const { emptyPage } = await import('../draw/model');
    const { placeClip, newBlankDrawing } = await import('../workspaces/draw');
    const page = emptyPage();
    for (const [n, r] of onPage(pics.map(q => ({ w: q.s.img.width, h: q.s.img.height })), 842, 595).entries()) {
      const { s, url } = pics[n];
      page.pics.push({ id: `P:cap${n}${Date.now().toString(36)}`, src: url, x: r.x, y: r.y, w: r.w, h: r.h });
      page.texts.push({ id: `T:cap${n}${Date.now().toString(36)}`, text: lines(`${n + 1}. ${s.caption}`, Math.max(12, Math.floor(r.room / 5))), x: r.x, y: r.y + r.h + 13, size: 10 });
    }
    await newBlankDrawing();
    await placeClip({ kind: 'pdfbrick-drawing', page }, tn(shots.length, '{n} screenshot on a new drawing. Draw\'s tools mark them up further.', '{n} screenshots on a new drawing. Draw\'s tools mark them up further.'));
  };
}
