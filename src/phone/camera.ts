// The live camera for Scan on a phone: the page is outlined while it is aimed at, and the picture is taken by itself
// once the page is held still. Nothing is recorded: one frame becomes the page, on the phone.
import { esc, chooseFiles, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { findSheet } from '../scan/edges';
import { small, type Pt } from '../scan/detect';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const AUTO = 'pdfbrick.scanauto';
/** Held this long (ms) before the picture is taken. */
const HOLD = 1100;

/** The camera, until a picture is taken, chosen, or it is closed (none). */
export function openCamera(): Promise<Blob[] | ImageBitmap[]> {
  return new Promise(resolve => {
    let auto = true; try { auto = localStorage.getItem(AUTO) !== '0'; } catch { /* on */ }
    const el = document.createElement('div');
    el.className = 'scanapp camapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Scan'));
    el.innerHTML = `<header class="cam-top"><button class="cam-b press" data-x aria-label="${esc(t('Close'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button><span class="spacer"></span><button class="cam-b press" data-light hidden aria-pressed="false" aria-label="${esc(t('Light'))}">${svg('<path d="M13 3 6 13h5l-1 8 7-10h-5z"/>')}</button></header>
      <div class="cam-view"><video playsinline muted autoplay></video><canvas aria-hidden="true"></canvas><p class="cam-say" role="status">${esc(t('Starting the camera…'))}</p></div>
      <footer class="cam-bar"><button class="cam-b press" data-photos aria-label="${esc(t('Choose photos'))}">${svg('<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/>')}</button>
        <button class="cam-shot press" data-shot aria-label="${esc(t('Take the picture'))}"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="33"/><circle class="cam-ring" cx="36" cy="36" r="33" pathLength="1"/></svg><i></i></button>
        <button class="cam-b cam-auto press" data-auto aria-pressed="${auto}">${esc(t('Auto'))}</button></footer>`;
    document.body.append(el);
    const video = el.querySelector('video')!, over = el.querySelector('canvas')!, g = over.getContext('2d')!, say = el.querySelector('.cam-say')!, ring = el.querySelector<SVGCircleElement>('.cam-ring')!;
    let stream: MediaStream | null = null, timer = 0, done = false, quad: Pt[] | null = null, still = 0, missed = 0, jumped = 0, last = 0;
    const tell = (s: string) => { if (say.textContent !== s) say.textContent = s; };
    const fill = (v: number) => { ring.style.strokeDashoffset = String(1 - v); };
    const end = (got: Blob[] | ImageBitmap[]) => {
      if (done) return; done = true;
      clearTimeout(timer); stream?.getTracks().forEach(x => x.stop()); video.srcObject = null; removeEventListener('keydown', key, true); seen.disconnect(); el.remove(); resolve(got);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); end([]); } };
    addEventListener('keydown', key, true);
    /* (taken off the page by anything else: the camera goes off with it) */
    const seen = new MutationObserver(() => { if (!el.isConnected) end([]); }); seen.observe(document.body, { childList: true });

    const shoot = async () => {
      if (!video.videoWidth || done) return;
      clearTimeout(timer); el.classList.add('taken'); navigator.vibrate?.(15);
      try {
        const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d')!.drawImage(video, 0, 0);
        const b = await createImageBitmap(c); c.width = c.height = 0; end([b]);
      } catch { el.classList.remove('taken'); toast(t('The picture could not be taken. Try again.'), 'bad'); look(); }
    };
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio || 1), W = over.clientWidth, H = over.clientHeight;
      if (over.width !== Math.round(W * dpr) || over.height !== Math.round(H * dpr)) { over.width = Math.round(W * dpr); over.height = Math.round(H * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      if (!quad) return;
      const k = Math.min(W / video.videoWidth, H / video.videoHeight), ox = (W - video.videoWidth * k) / 2, oy = (H - video.videoHeight * k) / 2;
      g.beginPath(); quad.forEach((p, i) => (i ? g.lineTo(ox + p.x * k, oy + p.y * k) : g.moveTo(ox + p.x * k, oy + p.y * k))); g.closePath();
      /* (white with a dark edge: seen on white paper and on a dark table) */
      g.fillStyle = 'rgba(241,242,244,.16)'; g.fill(); g.lineJoin = 'round'; for (const [c, w] of [['rgba(17,19,23,.75)', 6], ['#F1F2F4', 3]] as const) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
    };
    const look = () => {
      if (done) return;
      const at = performance.now();
      if (video.videoWidth && video.readyState >= 2 && !document.hidden) {
        const s = small(video as unknown as HTMLCanvasElement, 240, video.videoWidth, video.videoHeight), f = findSheet(s.d, s.w, s.h, 26, quad?.map(p => ({ x: p.x / s.kx, y: p.y / s.ky })) ?? null), now = f && f.sure > 0.6 ? f.quad.map(p => ({ x: p.x * s.kx, y: p.y * s.ky })) : null;
        if (now) {
          const far = quad ? Math.max(...now.map((p, i) => Math.hypot(p.x - quad![i].x, p.y - quad![i].y))) / Math.hypot(video.videoWidth, video.videoHeight) : 1;
          missed = 0;
          if (far < 0.022) { quad = quad!.map((p, i) => ({ x: p.x * 0.55 + now[i].x * 0.45, y: p.y * 0.55 + now[i].y * 0.45 })); still += last ? Math.min(400, at - last) : 0; jumped = 0; }
          /* (one frame read differently is a wobble; three in a row, and the page or the phone has moved) */
          else if (!quad || ++jumped >= 3) { quad = now; still = 0; jumped = 0; }
          tell(auto ? t('Hold still') : t('Page found')); fill(auto ? Math.min(1, still / HOLD) : 0);
          if (auto && still >= HOLD) { draw(); void shoot(); return; }
        } else if (++missed > 3) { quad = null; still = 0; fill(0); tell(t('Point at the page')); }
        draw(); last = at;
      }
      /* (a slower phone rests as long as it worked, so the picture stays smooth) */
      timer = window.setTimeout(look, Math.max(70, (performance.now() - at) * 1.2));
    };
    const fail = (why: string) => {
      el.classList.add('nocam');
      el.querySelector('.cam-view')!.innerHTML = `<div class="cam-no"><p>${esc(why)}</p><button class="primary press" data-app>${esc(t('Use the camera app'))}</button><button class="secondary press" data-photos>${esc(t('Choose photos'))}</button></div>`;
    };
    el.addEventListener('click', async e => {
      const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return;
      if ('x' in b.dataset) end([]);
      /* (asked for in the tap itself: Safari opens no picker later) */
      else if ('photos' in b.dataset || 'app' in b.dataset) { const files = await chooseFiles('image/*', true, 'app' in b.dataset ? 'environment' : undefined); if (files.length) end(files); }
      else if ('shot' in b.dataset) void shoot();
      else if ('auto' in b.dataset) { auto = !auto; still = 0; fill(0); b.setAttribute('aria-pressed', String(auto)); try { localStorage.setItem(AUTO, auto ? '1' : '0'); } catch { /* this time */ } }
      else if ('light' in b.dataset) { const on = b.getAttribute('aria-pressed') !== 'true'; try { await stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }); b.setAttribute('aria-pressed', String(on)); } catch { b.hidden = true; } }
    });
    if (!navigator.mediaDevices?.getUserMedia) { fail(t('This browser does not show the camera here.')); return; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } }).then(async s => {
      if (done) { s.getTracks().forEach(x => x.stop()); return; }
      stream = s; video.srcObject = s;
      const can = s.getVideoTracks()[0]?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      el.querySelector<HTMLElement>('[data-light]')!.hidden = !can?.torch;
      await video.play().catch(() => undefined);
      tell(t('Point at the page')); look();
    }, (err: Error) => { if (!done) fail(err?.name === 'NotAllowedError' ? t('The camera is not allowed for PDFBrick. Allow it in the browser’s settings, or use one of these.') : t('The camera could not be started.')); });
  });
}
