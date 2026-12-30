// The audience's window in presenter view: only the slide, as the presenter's window sends it (workspaces/present.ts).
// It is PDFBrick's own page opened with ?audience=1; it reads no files and calls nothing in the desktop app.
import { t } from '../i18n/i18n';
import { CHANNEL } from './present';
import { MediaLayer, type MediaItem } from './present-media';
import { installFontFaces } from '../text/fonts';

export function mountAudience() {
  /* the slide's text (drawn as HTML inside the picture) in the same fonts as in the presenter's window */
  installFontFaces();
  document.title = t('PDFBrick audience');
  document.body.className = 'audience-page';
  document.body.innerHTML = `<div class="aud"><div class="stage" hidden><img alt=""><div class="aud-svg"></div></div><p class="aud-wait">${t('Waiting for the presentation… Double-click for full screen.')}</p></div>`;
  const stage = document.querySelector<HTMLElement>('.stage')!, img = stage.querySelector('img')!, art = stage.querySelector<HTMLElement>('.aud-svg')!, wait = document.querySelector<HTMLElement>('.aud-wait')!;
  let w = 0, h = 0, closing = 0;
  const fit = () => { if (!w || !h) return; const k = Math.min(innerWidth / w, innerHeight / h); Object.assign(stage.style, { width: `${w * k}px`, height: `${h * k}px` }); };
  const ch = new BroadcastChannel(CHANNEL);
  const media = new MediaLayer(stage, {});
  /** Only a video or sound from PDFBrick's own window, at its place on the slide. */
  const okItem = (i: MediaItem) => !!i && typeof i.id === 'string' && i.blob instanceof Blob && /^(video|audio)\//.test(i.type) && Array.isArray(i.box) && i.box.length === 4 && i.box.every(Number.isFinite);
  ch.onmessage = e => {
    const x = e.data as { type?: string; items?: MediaItem[]; id?: string; on?: boolean; at?: number };
    if (x?.type === 'media') { media.set((Array.isArray(x.items) ? x.items : []).filter(okItem)); return; }
    if (x?.type === 'play') {
      const el = media.get(String(x.id)); if (!el) return;
      if (Number.isFinite(x.at) && Math.abs(el.currentTime - x.at!) > 0.4) el.currentTime = x.at!;
      if (x.on) void media.start(el).then(ok => { if (!ok) ch.postMessage({ type: 'silent', id: x.id }); }); else el.pause();
      return;
    }
    const m = e.data as { type?: string; img?: string; svg?: string; black?: boolean; w?: number; h?: number };
    if (m?.type === 'end') { media.end(); stage.hidden = true; wait.hidden = false; wait.textContent = t('The presentation has ended.'); clearTimeout(closing); closing = window.setTimeout(() => window.close(), 1500); return; }
    if (m?.type !== 'frame') return;
    /* a new show in this window: it stays open */
    clearTimeout(closing);
    w = Number(m.w) || 0; h = Number(m.h) || 0; fit();
    /* only a picture of the page and its drawing (made by PDFBrick's own window) are shown */
    if (typeof m.img === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(m.img)) img.src = m.img; else if (m.img === '') img.removeAttribute('src');
    if (typeof m.svg === 'string' && m.svg.startsWith('<svg')) { const x = new DOMParser().parseFromString(m.svg, 'image/svg+xml'), d = x.documentElement; if (x.querySelector('parsererror') || d.localName !== 'svg') return; d.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach(x => x.remove()); for (const el of [d, ...d.querySelectorAll('*')]) for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /javascript:/i.test(a.value) || (el.localName === 'a' && /href$/i.test(a.name))) el.removeAttribute(a.name); art.replaceChildren(document.importNode(d, true)); }
    stage.hidden = false; wait.hidden = true;
    document.body.classList.toggle('black', !!m.black);
  };
  /* its size (in device pixels) goes to the presenter, which draws the slide sharp for it */
  const size = () => ({ w: Math.round(innerWidth * (devicePixelRatio || 1)), h: Math.round(innerHeight * (devicePixelRatio || 1)) });
  ch.postMessage({ type: 'hello', ...size() });
  let sent = 0;
  addEventListener('resize', () => { fit(); clearTimeout(sent); sent = window.setTimeout(() => ch.postMessage({ type: 'size', ...size() }), 300); });
  addEventListener('dblclick', () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); else void document.documentElement.requestFullscreen?.().catch(() => {}); });
}
