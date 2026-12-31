// Scan Studio: scan paper with a scanner on this PC (Windows app), the phone's camera (PDFBrick Web) or from pictures
// (any browser). The page's edges are found by themselves (drag the four corners to correct them); several receipts or
// photos on one picture can be split into pages of their own; choose a look, and the pages become a PDF. On the way
// it can drop pages scanned twice, start a new document at each sheet with a QR code on it, and make the text
// searchable (OCR), all on this computer.
import { onLinux } from '../core/system';
import { backCrumb } from '../app/nav';
import { toast, chooseFiles, esc } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { forPage } from '../core/photo';
import { unsavedElsewhere } from '../app/state';
import { clean } from '../scan/clean';
import { icons } from '../ui/icons';

type Pt = { x: number; y: number };
/** `bends`: how the sides bow away from the straight lines between the corners (scan/edges.ts), until a corner is moved. */
interface Shot { img: ImageBitmap; quad: Pt[]; bends: Pt[][] | null; look: 'auto' | 'colour' | 'grey' | 'bw'; turn: number }

/** Cancel and Escape ask first once there are pages: their corners, splits and turns would go with them. */
export const mayLeaveScan = async (pages: number) => !pages || await (await import('../app/form')).ask(t('Close Scan Studio? The pages scanned so far are not kept.'), 'Discard', { cancelFirst: true });

/** The 3×3 mapping that takes the unit square's corners to four points (for straightening). */
export function squareToQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  /* three corners on one line (or on one point) map to nothing: said, instead of a page drawn solid black */
  if (!Number.isFinite(g) || !Number.isFinite(h)) throw new Error(t('Three corners of a page are on one line: drag them back around the page.'));
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

/** Straightens the area inside the quad (top-left, top-right, bottom-right, bottom-left). */
export function warp(src: ImageData, quad: Pt[], W: number, H: number, bends: Pt[][] | null = null): ImageData {
  const m = squareToQuad(quad), out = new ImageData(W, H), s = src.data, o = out.data, sw = src.width, sh = src.height;
  /* how far a bowed side is from its straight line, at each column (top, bottom) and row (left, right) of the page */
  const along = (b: Pt[], n: number, back: boolean) => Float32Array.from({ length: n * 2 }, (_, i) => { const p = ((i >> 1) + 0.5) / n, t = (back ? 1 - p : p) * (b.length - 1), k = Math.min(b.length - 2, Math.floor(t)), c = i & 1 ? 'y' : 'x'; return b[k][c] + (b[k + 1][c] - b[k][c]) * (t - k); });
  const bow = bends && [along(bends[0], W, false), along(bends[1], H, false), along(bends[2], W, true), along(bends[3], H, true)];
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, d = m[6] * u + m[7] * v + 1;
      let fx = (m[0] * u + m[1] * v + m[2]) / d - 0.5, fy = (m[3] * u + m[4] * v + m[5]) / d - 0.5;
      if (bow) { const i = x * 2, j = y * 2; fx += bow[0][i] * (1 - v) + bow[2][i] * v + bow[3][j] * (1 - u) + bow[1][j] * u; fy += bow[0][i + 1] * (1 - v) + bow[2][i + 1] * v + bow[3][j + 1] * (1 - u) + bow[1][j + 1] * u; }
      const x0 = Math.max(0, Math.min(sw - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(sh - 2, Math.floor(fy))), ax = Math.min(1, Math.max(0, fx - x0)), ay = Math.min(1, Math.max(0, fy - y0));
      /* (a picture one pixel wide or high has no neighbour to mix in: read past its edge, the page came out black) */
      const i = (y0 * sw + x0) * 4, right = sw > 1 ? 4 : 0, down = sh > 1 ? sw * 4 : 0, j = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = s[i + c] * (1 - ax) + s[i + right + c] * ax, bot = s[i + down + c] * (1 - ax) + s[i + down + right + c] * ax;
        o[j + c] = top * (1 - ay) + bot * ay;
      }
      o[j + 3] = 255;
    }
  }
  return out;
}

/** Auto (white paper, colours kept), grey (the same without colour), or black and white (crisp text under
 *  uneven light); 'colour' is the picture as it was taken. */
export function applyLook(img: ImageData, look: Shot['look']) {
  if (look === 'colour') return;
  if (look !== 'bw') { clean(img, look === 'grey'); return; }
  /* on the evened paper one cut does for the whole page; a short ramp keeps the letters smooth, and what is dark all
     over (a filled header, a blacked-out line) stays solid */
  clean(img, true);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (d[i] - 130) * 255 / 80));
}

/** "2026-12-02 01.33": a made PDF's name, in the device's own date and time (not UTC, hours off and in the evening a day
 *  ahead). */
export function scanStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

/** What a scan made, what was left out, and where to save it: on a phone the viewer it opens in has Save and Share
 *  along the bottom and no File tab, so the File tab is not named there. */
export function scannedNote(done: string, left: string): string {
  const where = typeof document !== 'undefined' && document.body.classList.contains('mobile') ? '' : t('Save or share it from the File tab.');
  return [done, left, where].filter(Boolean).join(' ');
}

/** Phones open the camera; computers show the file picker (safe when the tap was used up loading Scan Studio). */
function pickPhotos(): Promise<File[]> {
  return chooseFiles('image/*', true, 'environment');
}

/** A quad m (a fraction of the size) in from each edge of the picture; 0 is the whole picture. */
const margins = (img: ImageBitmap, m = 0): Pt[] => [{ x: img.width * m, y: img.height * m }, { x: img.width * (1 - m), y: img.height * m }, { x: img.width * (1 - m), y: img.height * (1 - m) }, { x: img.width * m, y: img.height * (1 - m) }];

/** A phone's photo at the size a page is made at (render keeps 2400 px): a whole 48-megapixel one takes more memory
 *  than an iPhone gives a page, and Safari then closes it. */
async function smaller(f: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(f), img = new Image();
  try {
    img.src = url; await img.decode();
    const k = Math.min(1, 2800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const out = await createImageBitmap(c); c.width = c.height = 0; return out;
  } finally { URL.revokeObjectURL(url); }
}

async function load(given: Blob | ImageBitmap): Promise<Shot> {
  const f = 'close' in given ? given : await forPage(given, 2800), img = 'close' in f ? f : document.body.classList.contains('mobile') ? await smaller(f) : await createImageBitmap(f, { imageOrientation: 'from-image' });
  // the page's own edges when it stands out from what is around it; otherwise the whole picture (a page that fills
  // the picture, as every scanner page does, must not lose anything near its edges)
  const { findPage } = await import('../scan/detect');
  const page = findPage(img);
  return { img, look: 'auto', turn: 0, quad: page?.quad ?? margins(img), bends: page?.bends ?? null };
}

/** One page from the scanner (Windows app): Windows' own scan window opens. null when cancelled. */
async function fromScanner(): Promise<Blob | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  try { return new Blob([await invoke<ArrayBuffer>('scan_page')], { type: 'image/jpeg' }); }
  catch (e) { const m = String((e as Error)?.message ?? e); if (m !== 'CANCELLED') toast(m, 'bad'); return null; }
}

/** Where the pages come from: the scanner, pictures, or the phone. */
export async function openScanStudio() {
  const { isTauri } = await import('../app/native');
  if (!isTauri()) { await openScanner(); return; }
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Scan Studio'), [
    { k: 'select', id: 'from', label: t('Scan from'), value: onLinux() ? 'pictures' : 'scanner', options: [...(onLinux() ? [] : [['scanner', t('The scanner on this PC')] as [string, string]]), ['pictures', t('Pictures or photos already taken')], ['phone', t('My phone (PDFBrick Web, on the same Wi-Fi)')]] },
    { k: 'note', text: t('Pages are straightened and cleaned here, then become one PDF. Nothing leaves this PC.') },
  ], t('Start'));
  if (!v) return;
  if (v.from === 'phone') { (await import('./link')).showWebLink(); return; }
  if (v.from === 'pictures') { await openScanner(); return; }
  const first = await fromScanner();
  if (first) await openScanner([first]);
}

/** The page for a scanned picture: as wide as A4, unless it is so long and narrow that a side would pass the 14,400
 *  points (200 inches) PDF readers accept; then narrower, and never under their 3 points. */
export function scanPageSize(w: number, h: number): [number, number] {
  const k = Math.min(595.28 / w, 14_400 / h);
  return [Math.max(3, w * k), Math.max(3, h * k)];
}

/** The finished page at most `max` pixels on its long side, as it will be in the PDF. */
function develop(s: Shot, max: number, look = s.look): OffscreenCanvas {
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y), side = Math.max(dist(s.quad[0], s.quad[1]), dist(s.quad[3], s.quad[2]), dist(s.quad[0], s.quad[3]), dist(s.quad[1], s.quad[2]));
  const k = Math.min(1, max / Math.max(1, side), 3200 / Math.max(s.img.width, s.img.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(s.img.width * k)), Math.max(1, Math.round(s.img.height * k))), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(s.img, 0, 0, c.width, c.height);
  const small = (p: Pt) => ({ x: p.x * k, y: p.y * k }), q = s.quad.map(small);
  const W = Math.max(1, Math.round(Math.max(dist(q[0], q[1]), dist(q[3], q[2])))), H = Math.max(1, Math.round(Math.max(dist(q[0], q[3]), dist(q[1], q[2]))));
  const flat = warp(g.getImageData(0, 0, c.width, c.height), q, W, H, s.bends?.map(b => b.map(small)) ?? null);
  applyLook(flat, look);
  const turned = s.turn % 2 ? new OffscreenCanvas(H, W) : new OffscreenCanvas(W, H), tg = turned.getContext('2d')!;
  const tmp = new OffscreenCanvas(W, H); tmp.getContext('2d')!.putImageData(flat, 0, 0);
  tg.translate(turned.width / 2, turned.height / 2); tg.rotate((s.turn * Math.PI) / 2); tg.drawImage(tmp, -W / 2, -H / 2);
  return turned;
}
/** A finished page as a JPEG, at most 2800 px on its long side. */
const render = (s: Shot): Promise<Blob> => develop(s, 2800).convertToBlob({ type: 'image/jpeg', quality: s.look === 'bw' ? 0.8 : 0.85 });

/** Scan on a phone: the live camera first, then the page as it will be. */
export async function openPhoneScan() {
  const { openCamera } = await import('./camera'), got = await openCamera();
  if (got.length) await openScanner(got);
}

export async function openScanner(given?: (Blob | ImageBitmap)[]) {
  const { isTauri } = await import('../app/native');
  const desktop = isTauri();
  const first = given ?? await pickPhotos(); if (!first.length) return;
  const shots: Shot[] = [];
  for (const f of first) try { shots.push(await load(f)); } catch { toast((f as File).name ? t('{name} could not be read as a picture.', { name: (f as File).name }) : t('The scan could not be read as a picture.'), 'bad'); }
  if (!shots.length) return;
  let cur = 0;
  const el = document.createElement('div');
  el.className = 'scanapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Scan'));
  const phone = document.body.classList.contains('mobile'), stamp = scanStamp(new Date());
  const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const tool = (a: string, l: string, ic: string, tip = l) => `<button class="sc-tool press" data-a="${a}" title="${esc(tip)}">${ic}<span>${esc(l)}</span></button>`;
  el.innerHTML = `<header class="sbar">${phone ? `<button class="cam-b press" data-a="close" aria-label="${esc(t('Close'))}">${icons.close}</button>` : `${backCrumb(t('Scan'))}<button class="secondary press" data-a="close">${esc(t('Cancel'))}</button>`}<input class="sc-name" value="Scan ${stamp}" aria-label="${esc(t('File name'))}" spellcheck="false"><b class="sc-count"></b><div class="spacer"></div>${phone ? '' : `<button class="primary press" data-a="make">${esc(t('Make PDF'))}</button>`}</header>
    <div class="sc-stage"><div class="sc-shown"><img alt="${esc(t('The page as it will be'))}"></div><canvas hidden></canvas></div>
    <div class="sc-pages"></div>
    <div class="sc-looks" role="radiogroup" aria-label="${esc(t('Look'))}" hidden>${([['auto', t('Auto')], ['colour', t('Original')], ['grey', t('Grey')], ['bw', t('Black and white')]] as const).map(([k, l]) => `<button role="radio" class="press" data-look="${k}"><i></i><span>${esc(l)}</span></button>`).join('')}</div>
    <footer class="sc-bar">
      <div class="sc-tools">${phone ? tool('retake', t('Retake'), svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M15 13a3 3 0 1 1-1-2.200M14.500 9v2h-2"/>')) : ''}${tool('crop', t('Crop'), svg('<path d="M7 3v14h14M3 7h14v14"/>'), t('Drag the four corners onto the page\'s edges.'))}${tool('turn', t('Turn'), svg('<path d="M20 12a8 8 0 1 1-2.300-5.700"/><path d="M20 4v5h-5"/>'), t('Turn the page'))}${tool('looks', t('Filters'), svg('<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>'))}${tool('split', t('Split'), svg('<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'), t('Several receipts, cards or photos on one picture: one page each'))}${tool('del', t('Remove'), svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'), t('Remove this page'))}${phone ? tool('options', t('Options'), svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>')) : tool('more', t('Add pictures'), svg('<path d="M12 5v14M5 12h14"/>'))}${desktop && !onLinux() ? tool('scanner', t('Scan another page'), svg('<path d="M4 12h16M6 8l10-4M4 12v6h16v-6"/>')) : ''}</div>
      <div class="sc-crop" hidden><button class="secondary press" data-a="edges" title="${esc(t('Find the page\'s edges again'))}">${esc(t('Find edges'))}</button><button class="secondary press" data-a="whole">${esc(t('Whole picture'))}</button><button class="primary press" data-a="cropped">${esc(t('Done'))}</button></div>
      ${phone ? `<div class="sc-go"><button class="secondary press" data-a="again">${esc(t('Keep scanning'))}</button><button class="primary press" data-a="make">${esc(t('Save PDF'))}</button></div>` : ''}
    </footer>`;
  document.body.append(el);
  const canvas = el.querySelector('canvas')!, g = canvas.getContext('2d')!;
  let view = { k: 1, ox: 0, oy: 0 }, cropping = false, drag = -1, turnNo = 0;
  const shownEl = el.querySelector<HTMLImageElement>('.sc-shown img')!, stage = el.querySelector<HTMLElement>('.sc-stage')!, urls = new Set<string>();
  const urlOf = async (c: OffscreenCanvas) => { const u = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })); urls.add(u); return u; };
  const swap = (img: HTMLImageElement, u: string) => { const was = img.src; img.src = u; if (urls.delete(was)) URL.revokeObjectURL(was); };
  /** The small pictures of the pages, and of the page in each look, made again only when that page changed. */
  const faces = new WeakMap<Shot, { sig: string; src: string }>(), sigOf = (s: Shot) => JSON.stringify([s.quad, !!s.bends, s.look, s.turn]);
  const pagesEl = el.querySelector<HTMLElement>('.sc-pages')!;
  const list = () => {
    pagesEl.hidden = cropping || shots.length < 2;
    if (!pagesEl.hidden) pagesEl.innerHTML = shots.map((s, i) => { const f = faces.get(s); return `<button class="sc-page press${i === cur ? ' on' : ''}" data-page="${i}" aria-label="${esc(t('Page {n}', { n: i + 1 }))}">${f ? `<img alt="" src="${f.src}">` : ''}<span>${i + 1}</span></button>`; }).join('');
  };
  /** The page as it will be: at once at a small size, so a change is seen as it is made. */
  const show = async () => {
    const s = shots[cur], my = ++turnNo, dpr = Math.min(2, devicePixelRatio || 1), sig = sigOf(s);
    el.querySelector('.sc-count')!.textContent = shots.length > 1 ? t('Page {n} of {total}', { n: cur + 1, total: shots.length }) : '';
    el.querySelectorAll<HTMLElement>('[data-look]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.look === s.look)));
    list();
    if (cropping) { draw(); return; }
    stage.classList.add('busy');
    await new Promise(r => setTimeout(r, 0));
    if (my !== turnNo || !el.isConnected) return;
    try {
      const c = develop(s, Math.min(1500, Math.max(600, stage.clientHeight * dpr))), u = await urlOf(c);
      if (my !== turnNo || !el.isConnected) { urls.delete(u); URL.revokeObjectURL(u); return; }
      swap(shownEl, u);
      if (faces.get(s)?.sig !== sig) { const m = new OffscreenCanvas(Math.max(1, Math.round(96 * c.width / c.height)), 96); m.getContext('2d')!.drawImage(c, 0, 0, m.width, 96); faces.set(s, { sig, src: await urlOf(m) }); list(); }
      if (!looksEl.hidden) void paintLooks();
    } catch (err) { toast((err as Error).message, 'bad'); }
    finally { if (my === turnNo) stage.classList.remove('busy'); }
  };
  const looksEl = el.querySelector<HTMLElement>('.sc-looks')!;
  let looksOf = '';
  const paintLooks = async () => {
    const s = shots[cur], sig = JSON.stringify([shots.indexOf(s), s.img.width, s.quad, !!s.bends, s.turn]); if (sig === looksOf) return; looksOf = sig;
    for (const b of looksEl.querySelectorAll<HTMLElement>('[data-look]')) { const u = await urlOf(develop(s, 150, b.dataset.look as Shot['look'])); b.querySelector('i')!.style.backgroundImage = `url(${u})`; }
  };
  /** The picture as it was taken, with the page's corners to drag. */
  const draw = () => {
    if (!cropping) return;
    const s = shots[cur], box = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    canvas.width = box.width * dpr; canvas.height = box.height * dpr; canvas.style.width = `${box.width}px`; canvas.style.height = `${box.height}px`;
    const k = Math.min((box.width - 36) / s.img.width, (box.height - 36) / s.img.height);
    view = { k, ox: (box.width - s.img.width * k) / 2, oy: (box.height - s.img.height * k) / 2 };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, box.width, box.height);
    g.drawImage(s.img, view.ox, view.oy, s.img.width * k, s.img.height * k);
    /* (white with a dark edge: seen on white paper and on a dark table) */
    const edge = () => { for (const [c, w] of [['rgba(17,19,23,.75)', 5], ['#F1F2F4', 2.5]] as const) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); } };
    const at = (p: Pt) => ({ x: view.ox + p.x * k, y: view.oy + p.y * k }), P = s.quad.map(at);
    const trace = () => P.forEach((p, i) => {
      if (!i) g.moveTo(p.x, p.y);
      const n = P[(i + 1) % 4], b = s.bends?.[i];
      if (b) for (let j = 1; j < b.length - 1; j++) { const f = j / (b.length - 1); g.lineTo(p.x + (n.x - p.x) * f + b[j].x * k, p.y + (n.y - p.y) * f + b[j].y * k); }
      g.lineTo(n.x, n.y);
    });
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.rect(0, 0, box.width, box.height); trace(); g.closePath(); g.fill('evenodd');
    g.beginPath(); trace(); g.closePath(); edge();
    P.forEach((p, i) => {
      g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI * 2); g.fillStyle = 'rgba(241,242,244,0.28)'; g.fill(); edge();
      const n = P[(i + 1) % 4], a = Math.atan2(n.y - p.y, n.x - p.x), m = mid(i); g.save(); g.translate(m.x, m.y); g.rotate(a); g.beginPath(); g.rect(-15, -4, 30, 8); edge(); g.fillStyle = '#F1F2F4'; g.fill(); g.restore();
    });
    /* what is under the finger, larger, beside it */
    if (drag >= 0 && drag < 4) {
      const p = P[drag], q = s.quad[drag], R = 56, z = 2.2, cx = p.x < box.width / 2 ? box.width - R - 14 : R + 14, cy = R + 14;
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#111317'; g.fill(); g.clip();
      g.drawImage(s.img, cx - q.x * k * z, cy - q.y * k * z, s.img.width * k * z, s.img.height * k * z);
      g.beginPath(); for (const o of [1, 3]) { const n = P[(drag + o) % 4]; g.moveTo(cx, cy); g.lineTo(cx + (n.x - p.x) * z, cy + (n.y - p.y) * z); } edge(); g.restore();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); edge();
    }
  };
  /** The middle of a side, where it really runs. */
  const mid = (i: number) => { const s = shots[cur], p = s.quad[i], n = s.quad[(i + 1) % 4], b = s.bends?.[i]?.[8]; return { x: view.ox + ((p.x + n.x) / 2 + (b?.x ?? 0)) * view.k, y: view.oy + ((p.y + n.y) / 2 + (b?.y ?? 0)) * view.k }; };
  // drag a corner, or the middle of a side to move the whole side (mouse, finger or pen)
  let from: { x: number; y: number; quad: Pt[] } | null = null;
  canvas.addEventListener('pointerdown', e => {
    const s = shots[cur], r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const spots = [...s.quad.map(p => ({ x: view.ox + p.x * view.k, y: view.oy + p.y * view.k })), ...[0, 1, 2, 3].map(mid)], far = spots.map(p => Math.hypot(p.x - x, p.y - y)), near = far.indexOf(Math.min(...far));
    drag = far[near] < 32 ? near : -1;
    if (drag >= 0) { canvas.setPointerCapture(e.pointerId); from = { x, y, quad: s.quad.map(p => ({ ...p })) }; draw(); }
  });
  canvas.addEventListener('pointermove', e => {
    if (drag < 0 || !from) return;
    const s = shots[cur], r = canvas.getBoundingClientRect(), dx = (e.clientX - r.left - from.x) / view.k, dy = (e.clientY - r.top - from.y) / view.k;
    const put = (i: number) => { s.quad[i] = { x: Math.max(0, Math.min(s.img.width, from!.quad[i].x + dx)), y: Math.max(0, Math.min(s.img.height, from!.quad[i].y + dy)) }; };
    if (drag < 4) put(drag); else { put(drag - 4); put((drag - 3) % 4); }
    /* (moved by hand: the sides run straight between the corners again) */
    s.bends = null; draw();
  });
  for (const ev of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(ev, () => { drag = -1; from = null; draw(); });
  const crop = (on: boolean) => {
    cropping = on; canvas.hidden = !on; el.querySelector<HTMLElement>('.sc-shown')!.hidden = on; el.querySelector<HTMLElement>('.sc-crop')!.hidden = !on; el.querySelector<HTMLElement>('.sc-tools')!.hidden = on;
    const go = el.querySelector<HTMLElement>('.sc-go'); if (go) go.hidden = on; if (on) looksEl.hidden = true;
    void show();
  };
  /* messages sit just above the toolbar, however tall it is (on a phone it wraps onto two or three rows) */
  const bar = el.querySelector<HTMLElement>('.sc-bar')!, barHeight = () => document.body.style.setProperty('--scan-bar', `${bar.offsetHeight}px`);
  const barSeen = typeof ResizeObserver === 'function' ? new ResizeObserver(barHeight) : null;
  barSeen?.observe(bar); barHeight();
  /* (reloading or closing PDFBrick asks first, as Close here does) */
  const unsaved = () => (shots.length ? [t('Scan Studio')] : []); unsavedElsewhere.add(unsaved);
  const close = () => { unsavedElsewhere.delete(unsaved); el.remove(); removeEventListener('resize', draw); shots.forEach(s => s.img.close()); urls.forEach(u => URL.revokeObjectURL(u)); barSeen?.disconnect(); document.body.style.removeProperty('--scan-bar'); };
  el.addEventListener('click', async e => {
    const el2 = e.target as HTMLElement, a = el2.closest<HTMLElement>('[data-a]')?.dataset.a;
    const look = el2.closest<HTMLElement>('[data-look]')?.dataset.look as Shot['look'] | undefined;
    const page = el2.closest<HTMLElement>('[data-page]')?.dataset.page;
    if (look) { shots[cur].look = look; void show(); }
    if (page) { cur = Number(page); await show(); el.querySelector<HTMLElement>(`[data-page="${cur}"]`)?.focus(); }
    if (a === 'close' && (cropping ? (crop(false), false) : await mayLeaveScan(shots.length))) close();
    if (a === 'crop') crop(true);
    if (a === 'cropped') crop(false);
    if (a === 'whole') { shots[cur].quad = margins(shots[cur].img); shots[cur].bends = null; draw(); }
    if (a === 'looks') { looksEl.hidden = !looksEl.hidden; el2.closest('button')!.setAttribute('aria-pressed', String(!looksEl.hidden)); if (!looksEl.hidden) void paintLooks(); void show(); }
    if (a === 'turn') { shots[cur].turn = (shots[cur].turn + 1) % 4; void show(); }
    if (a === 'del' && (shots.length > 1 || await mayLeaveScan(1))) { shots.splice(cur, 1)[0].img.close(); if (!shots.length) return close(); cur = Math.min(cur, shots.length - 1); void show(); }
    if (a === 'more' || a === 'again' || a === 'retake') {
      const got = a === 'more' ? await pickPhotos() : await (await import('./camera')).openCamera(), fresh: Shot[] = [];
      for (const f of got) try { fresh.push(await load(f)); } catch { toast((f as File).name ? t('{name} could not be read as a picture.', { name: (f as File).name }) : t('The scan could not be read as a picture.'), 'bad'); }
      /* nothing added (the picker or the camera closed): the page in view stays */
      if (!fresh.length) return;
      fresh.forEach(f => { f.look = shots[cur].look; });
      if (a === 'retake') { shots.splice(cur, 1, ...fresh)[0].img.close(); } else { shots.push(...fresh); cur = shots.length - 1; }
      void show();
    }
    if (a === 'scanner') {
      const b = await fromScanner();
      if (b) try { shots.push(await load(b)); cur = shots.length - 1; void show(); } catch { toast(t('The scan could not be read as a picture.'), 'bad'); }
    }
    if (a === 'edges') { const { findPage } = await import('../scan/detect'); const q = findPage(shots[cur].img); shots[cur].quad = q?.quad ?? margins(shots[cur].img); shots[cur].bends = q?.bends ?? null; draw(); if (!q) toast(t('No page edges stand out from the background here; drag the corners.')); }
    if (a === 'split') {
      const { findItems } = await import('../scan/detect');
      const s = shots[cur], items = findItems(s.img);
      if (!items.length) { toast(t('Only one item was found on this picture.')); return; }
      // each item becomes a picture of its own, so pages can be turned and removed one by one
      const parts: Shot[] = [];
      for (const q of items) { const x = q[0].x, y = q[0].y, w = q[1].x - x, h = q[3].y - y; const img = await createImageBitmap(s.img, Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); parts.push({ img, look: s.look, turn: 0, quad: margins(img, 0), bends: null }); }
      shots.splice(cur, 1, ...parts); s.img.close(); void show();
      toast(tn(parts.length, 'Split into {n} page.', 'Split into {n} pages.'));
    }
    if (a === 'make' || a === 'options') {
      const { askForm } = await import('../app/form');
      /* (a phone saves at once; Options asks first, as the PC does) */
      const o = phone && a === 'make' ? { dupes: true, qr: false, ocr: false } : await askForm(tn(shots.length, 'Make a PDF of {n} page', 'Make a PDF of {n} pages'), [
        { k: 'check', id: 'dupes', label: t('Leave out pages scanned twice'), value: true },
        { k: 'check', id: 'qr', label: t('Start a new document at each sheet with a QR code (separator sheets are left out)'), value: false },
        ...(phone ? [] : [{ k: 'check' as const, id: 'ocr', label: t('Make the text searchable (OCR; takes a little while)'), value: false }]),
      ], t('Make PDF'));
      if (!o) return;
      const btn = el.querySelector<HTMLButtonElement>('[data-a="make"]')!; btn.disabled = true; btn.textContent = t('Making…');
      await new Promise(r => setTimeout(r, 30));
      try {
        const { PDFDocument } = await import('pdf-lib');
        const D = await import('../scan/detect'), { qrModules } = await import('../print/doctor');
        // each page drawn once; its look checked for repeats and separator sheets
        const pages: { blob: Blob; qr: boolean; sep: boolean; again?: boolean }[] = [], prints: { f: import('../scan/detect').Print; n: number }[] = [];
        // what was left out, named by page number, so a page wrongly left out can be found and put back
        const twice: string[] = [], seps: number[] = [];
        for (const [n, s] of shots.entries()) {
          const blob = await render(s); let again = false;
          if (o.dupes || o.qr) {
            const bm = await createImageBitmap(blob), c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d', { willReadFrequently: true })!;
            g.drawImage(bm, 0, 0); bm.close();
            const px = g.getImageData(0, 0, c.width, c.height);
            if (o.dupes) {
              const f = D.fingerprint(px), was = prints.find(p => D.same(p.f, f));
              if (was) { twice.push(t('page {n} (the same as page {same})', { n: n + 1, same: was.n + 1 })); again = true; }
              else prints.push({ f, n });
            }
            if (o.qr && qrModules(px.data, px.width, px.height).length) {
              // a sheet that is little more than its code is a separator: it starts the next document and is not kept
              let ink = 0; for (let i = 0; i < px.data.length; i += 16) if (px.data[i] < 128) ink++;
              const isSep = ink / (px.data.length / 16) < 0.06;
              pages.push({ blob, qr: true, sep: isSep, again });
              if (isSep) seps.push(n + 1);
              continue;
            }
          }
          pages.push({ blob, qr: false, sep: false, again });
        }
        /* two forms filled in with other words can look as much alike as one page scanned twice: the person says */
        if (twice.length && !await (await import('../app/form')).ask(t('These look scanned twice: {pages}. Leave them out? Cancel keeps every page.', { pages: twice.join(', ') }), 'Leave out', { cancelFirst: true })) { twice.length = 0; for (const p of pages) p.again = false; }
        // documents: a new one starts at each QR sheet (the sheet itself kept only if it holds more than its code)
        const groups: Blob[][] = [[]];
        for (const p of pages) {
          if (p.again) continue;
          if (p.qr && groups[groups.length - 1].length) groups.push([]);
          if (!p.sep) groups[groups.length - 1].push(p.blob);
        }
        const docs = groups.filter(g2 => g2.length);
        if (!docs.length) { btn.disabled = false; btn.textContent = makeWords; toast(t('Every page was left out.'), 'bad'); return; }
        const name = el.querySelector<HTMLInputElement>('.sc-name')!.value.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || `Scan ${stamp}`;
        const files: { name: string; bytes: Uint8Array }[] = [];
        for (const [n, group] of docs.entries()) {
          const doc = await PDFDocument.create();
          for (const b of group) {
            const jpg = await doc.embedJpg(new Uint8Array(await b.arrayBuffer()));
            const [W, H] = scanPageSize(jpg.width, jpg.height);
            doc.addPage([W, H]).drawImage(jpg, { x: 0, y: 0, width: W, height: H });
          }
          let bytes = await doc.save();
          if (o.ocr) {
            btn.textContent = docs.length > 1 ? t('Reading text ({n} of {total})…', { n: n + 1, total: docs.length }) : t('Reading text…');
            const { recognise, addTextLayer } = await import('../tools/optimize/ocr');
            const { renderer } = await import('../app/state');
            bytes = await addTextLayer(bytes, await recognise(renderer, bytes, (await import('../tools/optimize/ocr-langs')).ownLangs(), null, false, undefined, 30, undefined, true));
          }
          files.push({ name: `${name}${docs.length > 1 ? ` (${n + 1})` : ''}.pdf`, bytes });
        }
        const { openFiles } = await import('../app/actions');
        const opened = await openFiles(files);
        const { controller } = await import('../app/state'); for (const d of controller.list().slice(-files.length)) d.savedRevisionId = null;
        close();
        const kept = docs.reduce((s2, g2) => s2 + g2.length, 0);
        const left = [twice.length ? t('Left out as scanned twice: {pages}.', { pages: twice.join(', ') }) : '', seps.length ? tn(seps.length, 'Left out as separator sheet: page {pages}.', 'Left out as separator sheets: pages {pages}.', { pages: seps.join(', ') }) : ''].filter(Boolean).join(' ');
        const done = docs.length > 1 ? tn(kept, '{n} page scanned into {docs} documents.', '{n} pages scanned into {docs} documents.', { docs: docs.length }) : tn(kept, '{n} page scanned.', '{n} pages scanned.');
        /* (a phone reads the text by itself, and the card says so; a page left out is still said) */
        if (phone) { (await import('./read-scan')).readScans(opened); if (left) toast(scannedNote(done, left)); } else toast(scannedNote(done, left));
      } catch (err) { btn.disabled = false; btn.textContent = makeWords; toast(t('The PDF could not be made: {reason}', { reason: (err as Error).message }), 'bad'); }
    }
  });
  addEventListener('resize', draw);
  el.addEventListener('keydown', async e => { if (e.key === 'Escape') { e.preventDefault(); if (await mayLeaveScan(shots.length)) close(); } });
  /* (nothing is typed yet: a phone's keyboard stays down) */
  el.tabIndex = -1; el.focus({ preventScroll: true }); if (phone) setTimeout(() => { if (document.activeElement?.matches('.sc-name')) (document.activeElement as HTMLElement).blur(); }, 0);
  const makeWords = phone ? t('Save PDF') : t('Make PDF');
  void show();
}
