// Scan paper with the phone's camera (PDFBrick Web) or from pictures (any browser): drag the
// four corners to the page's edges, choose a look, and the pages become a PDF.
import { backCrumb } from '../app/nav';
import { toast } from '../app/dom';

type Pt = { x: number; y: number };
interface Shot { img: ImageBitmap; quad: Pt[]; look: 'colour' | 'grey' | 'bw'; turn: number }

/** The 3×3 mapping that takes the unit square's corners to four points (for straightening). */
export function squareToQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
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
      const i = (y0 * sw + x0) * 4, j = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = s[i + c] * (1 - ax) + s[i + 4 + c] * ax, bot = s[i + sw * 4 + c] * (1 - ax) + s[i + sw * 4 + 4 + c] * ax;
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
    const v = g[y * W + x] < mean - 12 ? 0 : 255;
    d[(y * W + x) * 4] = d[(y * W + x) * 4 + 1] = d[(y * W + x) * 4 + 2] = v;
  }
}

function pickPhotos(): Promise<File[]> {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
    i.setAttribute('capture', 'environment'); /* phones open the camera; computers show the file picker */
    i.onchange = () => res([...(i.files ?? [])]); i.oncancel = () => res([]); i.click();
  });
}

async function load(f: File): Promise<Shot> {
  const img = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const m = 0.04;
  return { img, look: 'bw', turn: 0, quad: [{ x: img.width * m, y: img.height * m }, { x: img.width * (1 - m), y: img.height * m }, { x: img.width * (1 - m), y: img.height * (1 - m) }, { x: img.width * m, y: img.height * (1 - m) }] };
}

/** A finished page as a JPEG, at most 2400 px on its long side. */
async function render(s: Shot): Promise<Blob> {
  const k = Math.min(1, 2400 / Math.max(s.img.width, s.img.height));
  const c = new OffscreenCanvas(Math.round(s.img.width * k), Math.round(s.img.height * k)), g = c.getContext('2d')!;
  g.drawImage(s.img, 0, 0, c.width, c.height);
  const q = s.quad.map(p => ({ x: p.x * k, y: p.y * k })), dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const W = Math.round(Math.max(dist(q[0], q[1]), dist(q[3], q[2]))), H = Math.round(Math.max(dist(q[0], q[3]), dist(q[1], q[2])));
  const flat = warp(g.getImageData(0, 0, c.width, c.height), q, W, H);
  applyLook(flat, s.look);
  const turned = s.turn % 2 ? new OffscreenCanvas(H, W) : new OffscreenCanvas(W, H), tg = turned.getContext('2d')!;
  const tmp = new OffscreenCanvas(W, H); tmp.getContext('2d')!.putImageData(flat, 0, 0);
  tg.translate(turned.width / 2, turned.height / 2); tg.rotate((s.turn * Math.PI) / 2); tg.drawImage(tmp, -W / 2, -H / 2);
  return turned.convertToBlob({ type: 'image/jpeg', quality: s.look === 'bw' ? 0.8 : 0.85 });
}

export async function openScanner() {
  const first = await pickPhotos(); if (!first.length) return;
  const shots: Shot[] = [];
  for (const f of first) try { shots.push(await load(f)); } catch { toast(`${f.name} could not be read as a picture.`, 'bad'); }
  if (!shots.length) return;
  let cur = 0;
  const el = document.createElement('div');
  el.className = 'scanapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Scan');
  el.innerHTML = `<header class="sbar">${backCrumb('Scan')}<button class="secondary press" data-a="close">Cancel</button><b class="sc-count"></b><div class="spacer"></div><button class="primary press" data-a="make">Make PDF</button></header>
    <div class="sc-stage"><canvas></canvas></div>
    <p class="hint sc-hint">Drag the four corners onto the page's edges.</p>
    <footer class="sc-bar">
      <div class="seg mini" role="radiogroup" aria-label="Look"><button role="radio" data-look="colour">Colour</button><button role="radio" data-look="grey">Grey</button><button role="radio" data-look="bw">Document</button></div>
      <button class="secondary press" data-a="turn" title="Turn the page">Turn</button>
      <button class="secondary press" data-a="del" title="Remove this page">Remove</button>
      <button class="secondary press" data-a="more">Add page</button>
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
    el.querySelector('.sc-count')!.textContent = `Page ${cur + 1} of ${shots.length}`;
    el.querySelectorAll<HTMLElement>('[data-look]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.look === s.look)));
    el.querySelector('.sc-pages')!.innerHTML = shots.map((_, i) => `<button class="sc-page${i === cur ? ' on' : ''}" data-page="${i}" aria-label="Page ${i + 1}">${i + 1}</button>`).join('');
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
  const close = () => { el.remove(); removeEventListener('resize', draw); shots.forEach(s => s.img.close()); };
  el.addEventListener('click', async e => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    const look = t.closest<HTMLElement>('[data-look]')?.dataset.look as Shot['look'] | undefined;
    const page = t.closest<HTMLElement>('[data-page]')?.dataset.page;
    if (look) { shots[cur].look = look; draw(); }
    if (page) { cur = Number(page); draw(); }
    if (a === 'close') close();
    if (a === 'turn') { shots[cur].turn = (shots[cur].turn + 1) % 4; draw(); toast(`The page will be turned ${shots[cur].turn * 90}°.`); }
    if (a === 'del') { shots.splice(cur, 1)[0].img.close(); if (!shots.length) return close(); cur = Math.min(cur, shots.length - 1); draw(); }
    if (a === 'more') { for (const f of await pickPhotos()) try { shots.push(await load(f)); } catch { /* skip */ } cur = shots.length - 1; draw(); }
    if (a === 'make') {
      const btn = t.closest<HTMLButtonElement>('button')!; btn.disabled = true; btn.textContent = 'Making…';
      try {
        const { PDFDocument } = await import('pdf-lib');
        const doc = await PDFDocument.create();
        for (const s of shots) {
          const jpg = await doc.embedJpg(new Uint8Array(await (await render(s)).arrayBuffer()));
          const W = 595.28, H = (jpg.height / jpg.width) * W; /* a page as wide as A4 */
          doc.addPage([W, H]).drawImage(jpg, { x: 0, y: 0, width: W, height: H });
        }
        const { openFiles } = await import('../app/actions');
        const name = `Scan ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}.pdf`;
        await openFiles([{ name, bytes: await doc.save() }]);
        const { controller } = await import('../app/state'); const d = controller.list().at(-1); if (d) d.savedRevisionId = null;
        close();
        toast(`${shots.length} page${shots.length === 1 ? '' : 's'} scanned. Save or share it from Home.`);
      } catch (err) { btn.disabled = false; btn.textContent = 'Make PDF'; toast(`The PDF could not be made: ${(err as Error).message}`, 'bad'); }
    }
  });
  addEventListener('resize', draw);
  el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  requestAnimationFrame(draw);
}
