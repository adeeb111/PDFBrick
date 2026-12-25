// Scan Studio: scan paper with a scanner on this PC (Windows app), the phone's camera (PDFBrick Web) or from pictures
// (any browser). The page's edges are found by themselves (drag the four corners to correct them); several receipts or
// photos on one picture can be split into pages of their own; choose a look, and the pages become a PDF. On the way
// it can drop pages scanned twice, start a new document at each sheet with a QR code on it, and make the text
// searchable (OCR), all on this computer.
import { backCrumb } from '../app/nav';
import { toast, chooseFiles, esc } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { unsavedElsewhere } from '../app/state';

type Pt = { x: number; y: number };
interface Shot { img: ImageBitmap; quad: Pt[]; look: 'colour' | 'grey' | 'bw'; turn: number }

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
export function warp(src: ImageData, quad: Pt[], W: number, H: number): ImageData {
  const m = squareToQuad(quad), out = new ImageData(W, H), s = src.data, o = out.data, sw = src.width, sh = src.height;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, d = m[6] * u + m[7] * v + 1;
      const fx = (m[0] * u + m[1] * v + m[2]) / d - 0.5, fy = (m[3] * u + m[4] * v + m[5]) / d - 0.5;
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

/** Grey, or black and white with a local threshold (keeps text crisp under uneven light). */
export function applyLook(img: ImageData, look: Shot['look']) {
  if (look === 'colour') return;
  const d = img.data, W = img.width, H = img.height, g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  if (look === 'grey') { for (let i = 0; i < W * H; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i]; return; }
  const sum = new Float64Array((W + 1) * (H + 1)), r = Math.max(8, Math.round(Math.min(W, H) / 40));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x1 = Math.max(0, x - r), y1 = Math.max(0, y - r), x2 = Math.min(W, x + r + 1), y2 = Math.min(H, y + r + 1);
    const mean = (sum[y2 * (W + 1) + x2] - sum[y1 * (W + 1) + x2] - sum[y2 * (W + 1) + x1] + sum[y1 * (W + 1) + x1]) / ((x2 - x1) * (y2 - y1));
    // dark enough is black whatever is around it: inside a large black area the local mean is dark too, and the
    // local test alone would leave only its rim (blacked-out lines and filled headers came out hollow)
    const v = g[y * W + x] < mean - 12 || g[y * W + x] < 80 ? 0 : 255;
    d[(y * W + x) * 4] = d[(y * W + x) * 4 + 1] = d[(y * W + x) * 4 + 2] = v;
  }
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

async function load(f: Blob): Promise<Shot> {
  const img = document.body.classList.contains('mobile') ? await smaller(f) : await createImageBitmap(f, { imageOrientation: 'from-image' });
  // the page's own edges when it stands out from what is around it; otherwise the whole picture (a page that fills
  // the picture, as every scanner page does, must not lose anything near its edges)
  const { findPage } = await import('../scan/detect');
  return { img, look: 'bw', turn: 0, quad: findPage(img) ?? margins(img) };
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
    { k: 'select', id: 'from', label: t('Scan from'), value: 'scanner', options: [['scanner', t('The scanner on this PC')], ['pictures', t('Pictures or photos already taken')], ['phone', t('My phone (PDFBrick Web, on the same Wi-Fi)')]] },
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

/** A finished page as a JPEG, at most 2400 px on its long side. */
async function render(s: Shot): Promise<Blob> {
  const k = Math.min(1, 2400 / Math.max(s.img.width, s.img.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(s.img.width * k)), Math.max(1, Math.round(s.img.height * k))), g = c.getContext('2d')!;
  g.drawImage(s.img, 0, 0, c.width, c.height);
  const q = s.quad.map(p => ({ x: p.x * k, y: p.y * k })), dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const W = Math.max(1, Math.round(Math.max(dist(q[0], q[1]), dist(q[3], q[2])))), H = Math.max(1, Math.round(Math.max(dist(q[0], q[3]), dist(q[1], q[2]))));
  const flat = warp(g.getImageData(0, 0, c.width, c.height), q, W, H);
  applyLook(flat, s.look);
  const turned = s.turn % 2 ? new OffscreenCanvas(H, W) : new OffscreenCanvas(W, H), tg = turned.getContext('2d')!;
  const tmp = new OffscreenCanvas(W, H); tmp.getContext('2d')!.putImageData(flat, 0, 0);
  tg.translate(turned.width / 2, turned.height / 2); tg.rotate((s.turn * Math.PI) / 2); tg.drawImage(tmp, -W / 2, -H / 2);
  return turned.convertToBlob({ type: 'image/jpeg', quality: s.look === 'bw' ? 0.8 : 0.85 });
}

export async function openScanner(given?: Blob[]) {
  const { isTauri } = await import('../app/native');
  const desktop = isTauri();
  const first = given ?? await pickPhotos(); if (!first.length) return;
  const shots: Shot[] = [];
  for (const f of first) try { shots.push(await load(f)); } catch { toast((f as File).name ? t('{name} could not be read as a picture.', { name: (f as File).name }) : t('The scan could not be read as a picture.'), 'bad'); }
  if (!shots.length) return;
  let cur = 0;
  const el = document.createElement('div');
  el.className = 'scanapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Scan'));
  el.innerHTML = `<header class="sbar">${backCrumb(t('Scan'))}<button class="secondary press" data-a="close">${esc(t('Cancel'))}</button><b class="sc-count"></b><div class="spacer"></div><button class="primary press" data-a="make">${esc(t('Make PDF'))}</button></header>
    <div class="sc-stage"><canvas></canvas></div>
    <p class="hint sc-hint">${esc(t('Drag the four corners onto the page\'s edges.'))}</p>
    <footer class="sc-bar">
      <div class="seg mini" role="radiogroup" aria-label="${esc(t('Look'))}"><button role="radio" data-look="colour">${esc(t('Colour'))}</button><button role="radio" data-look="grey">${esc(t('Grey'))}</button><button role="radio" data-look="bw">${esc(t('Document'))}</button></div>
      <button class="secondary press" data-a="turn" title="${esc(t('Turn the page'))}">${esc(t('Turn'))}</button>
      <button class="secondary press" data-a="del" title="${esc(t('Remove this page'))}">${esc(t('Remove'))}</button>
      <button class="secondary press" data-a="edges" title="${esc(t('Find the page\'s edges again'))}">${esc(t('Find edges'))}</button>
      <button class="secondary press" data-a="split" title="${esc(t('Several receipts, cards or photos on one picture: one page each'))}">${esc(t('Split items'))}</button>
      <button class="secondary press" data-a="more">${esc(t('Add pictures'))}</button>
      ${desktop ? `<button class="secondary press" data-a="scanner">${esc(t('Scan another page'))}</button>` : ''}
      <div class="sc-pages"></div>
    </footer>`;
  document.body.append(el);
  const canvas = el.querySelector('canvas')!, g = canvas.getContext('2d')!;
  let view = { k: 1, ox: 0, oy: 0 };
  const draw = () => {
    const s = shots[cur], box = el.querySelector('.sc-stage')!.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    canvas.width = box.width * dpr; canvas.height = box.height * dpr; canvas.style.width = `${box.width}px`; canvas.style.height = `${box.height}px`;
    const k = Math.min(box.width / s.img.width, box.height / s.img.height) * 0.94;
    view = { k, ox: (box.width - s.img.width * k) / 2, oy: (box.height - s.img.height * k) / 2 };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, box.width, box.height);
    g.drawImage(s.img, view.ox, view.oy, s.img.width * k, s.img.height * k);
    const P = s.quad.map(p => ({ x: view.ox + p.x * k, y: view.oy + p.y * k }));
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.rect(0, 0, box.width, box.height); g.moveTo(P[0].x, P[0].y); P.slice(1).forEach(p => g.lineTo(p.x, p.y)); g.closePath(); g.fill('evenodd');
    g.strokeStyle = '#4C8DFF'; g.lineWidth = 2; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
    P.forEach(p => { g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI * 2); g.fillStyle = 'rgba(76,141,255,0.25)'; g.fill(); g.lineWidth = 2.5; g.stroke(); });
    el.querySelector('.sc-count')!.textContent = t('Page {n} of {total}', { n: cur + 1, total: shots.length });
    el.querySelectorAll<HTMLElement>('[data-look]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.look === s.look)));
    el.querySelector('.sc-pages')!.innerHTML = shots.map((_, i) => `<button class="sc-page${i === cur ? ' on' : ''}" data-page="${i}" aria-label="${esc(t('Page {n}', { n: i + 1 }))}">${i + 1}</button>`).join('');
  };
  // drag a corner (mouse, finger or pen)
  let drag = -1;
  canvas.addEventListener('pointerdown', e => {
    const s = shots[cur], r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    drag = s.quad.findIndex(p => Math.hypot(view.ox + p.x * view.k - x, view.oy + p.y * view.k - y) < 28);
    if (drag >= 0) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (drag < 0) return;
    const s = shots[cur], r = canvas.getBoundingClientRect();
    s.quad[drag] = { x: Math.max(0, Math.min(s.img.width, (e.clientX - r.left - view.ox) / view.k)), y: Math.max(0, Math.min(s.img.height, (e.clientY - r.top - view.oy) / view.k)) };
    draw();
  });
  canvas.addEventListener('pointerup', () => { drag = -1; });
  canvas.addEventListener('pointercancel', () => { drag = -1; });
  /* messages sit just above the toolbar, however tall it is (on a phone it wraps onto two or three rows) */
  const bar = el.querySelector<HTMLElement>('.sc-bar')!, barHeight = () => document.body.style.setProperty('--scan-bar', `${bar.offsetHeight}px`);
  const barSeen = typeof ResizeObserver === 'function' ? new ResizeObserver(barHeight) : null;
  barSeen?.observe(bar); barHeight();
  /* (reloading or closing PDFBrick asks first, as Close here does) */
  const unsaved = () => (shots.length ? [t('Scan Studio')] : []); unsavedElsewhere.add(unsaved);
  const close = () => { unsavedElsewhere.delete(unsaved); el.remove(); removeEventListener('resize', draw); shots.forEach(s => s.img.close()); barSeen?.disconnect(); document.body.style.removeProperty('--scan-bar'); };
  el.addEventListener('click', async e => {
    const el2 = e.target as HTMLElement, a = el2.closest<HTMLElement>('[data-a]')?.dataset.a;
    const look = el2.closest<HTMLElement>('[data-look]')?.dataset.look as Shot['look'] | undefined;
    const page = el2.closest<HTMLElement>('[data-page]')?.dataset.page;
    if (look) { shots[cur].look = look; draw(); }
    if (page) { cur = Number(page); draw(); el.querySelector<HTMLElement>(`[data-page="${cur}"]`)?.focus(); }
    if (a === 'close' && await mayLeaveScan(shots.length)) close();
    if (a === 'turn') { shots[cur].turn = (shots[cur].turn + 1) % 4; draw(); toast(t('The page will be turned {deg}°.', { deg: shots[cur].turn * 90 })); }
    if (a === 'del' && (shots.length > 1 || await mayLeaveScan(1))) { shots.splice(cur, 1)[0].img.close(); if (!shots.length) return close(); cur = Math.min(cur, shots.length - 1); draw(); }
    if (a === 'more') {
      const had = shots.length;
      for (const f of await pickPhotos()) try { shots.push(await load(f)); } catch { toast(t('{name} could not be read as a picture.', { name: f.name }), 'bad'); }
      /* nothing added (the picker closed): the page in view stays */
      if (shots.length > had) { cur = shots.length - 1; draw(); }
    }
    if (a === 'scanner') {
      const b = await fromScanner();
      if (b) try { shots.push(await load(b)); cur = shots.length - 1; draw(); } catch { toast(t('The scan could not be read as a picture.'), 'bad'); }
    }
    if (a === 'edges') { const { findPage } = await import('../scan/detect'); const q = findPage(shots[cur].img); shots[cur].quad = q ?? margins(shots[cur].img); draw(); if (!q) toast(t('No page edges stand out from the background here; drag the corners.')); }
    if (a === 'split') {
      const { findItems } = await import('../scan/detect');
      const s = shots[cur], items = findItems(s.img);
      if (!items.length) { toast(t('Only one item was found on this picture.')); return; }
      // each item becomes a picture of its own, so pages can be turned and removed one by one
      const parts: Shot[] = [];
      for (const q of items) { const x = q[0].x, y = q[0].y, w = q[1].x - x, h = q[3].y - y; const img = await createImageBitmap(s.img, Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); parts.push({ img, look: s.look, turn: 0, quad: margins(img, 0) }); }
      shots.splice(cur, 1, ...parts); s.img.close(); draw();
      toast(tn(parts.length, 'Split into {n} page.', 'Split into {n} pages.'));
    }
    if (a === 'make') {
      const { askForm } = await import('../app/form');
      const o = await askForm(tn(shots.length, 'Make a PDF of {n} page', 'Make a PDF of {n} pages'), [
        { k: 'check', id: 'dupes', label: t('Leave out pages scanned twice'), value: true },
        { k: 'check', id: 'qr', label: t('Start a new document at each sheet with a QR code (separator sheets are left out)'), value: false },
        { k: 'check', id: 'ocr', label: t('Make the text searchable (OCR; takes a little while)'), value: false },
      ], t('Make PDF'));
      if (!o) return;
      const btn = el2.closest<HTMLButtonElement>('button')!; btn.disabled = true; btn.textContent = t('Making…');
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
        if (!docs.length) { btn.disabled = false; btn.textContent = t('Make PDF'); toast(t('Every page was left out.'), 'bad'); return; }
        const stamp = scanStamp(new Date());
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
          files.push({ name: `Scan ${stamp}${docs.length > 1 ? ` (${n + 1})` : ''}.pdf`, bytes });
        }
        const { openFiles } = await import('../app/actions');
        await openFiles(files);
        const { controller } = await import('../app/state'); for (const d of controller.list().slice(-files.length)) d.savedRevisionId = null;
        close();
        const kept = docs.reduce((s2, g2) => s2 + g2.length, 0);
        const left = [twice.length ? t('Left out as scanned twice: {pages}.', { pages: twice.join(', ') }) : '', seps.length ? tn(seps.length, 'Left out as separator sheet: page {pages}.', 'Left out as separator sheets: pages {pages}.', { pages: seps.join(', ') }) : ''].filter(Boolean).join(' ');
        const done = docs.length > 1 ? tn(kept, '{n} page scanned into {docs} documents.', '{n} pages scanned into {docs} documents.', { docs: docs.length }) : tn(kept, '{n} page scanned.', '{n} pages scanned.');
        toast(scannedNote(done, left));
      } catch (err) { btn.disabled = false; btn.textContent = t('Make PDF'); toast(t('The PDF could not be made: {reason}', { reason: (err as Error).message }), 'bad'); }
    }
  });
  addEventListener('resize', draw);
  el.addEventListener('keydown', async e => { if (e.key === 'Escape') { e.preventDefault(); if (await mayLeaveScan(shots.length)) close(); } });
  requestAnimationFrame(draw);
}
