// Draws one scene onto a canvas. The editor preview and the video use the same drawing, so
// what you see while editing is what the video shows.
import type { Scene } from './model';

export const FONT = '"Inter Variable", Inter, "Segoe UI", "Noto Sans", system-ui, sans-serif';
export const COLORS = {
  light: { bg: '#FAF8F5', fg: '#1C1E22', muted: '#5B6270' },
  dark: { bg: '#15171B', fg: '#F1F2F4', muted: '#A3AAB6' },
};

const images = new Map<string, Promise<ImageBitmap>>();
const KEEP = 24;
/** Decoded pictures, the most recently used few kept while the editor is open (a long story does not hold every one). */
export function bitmap(src: string): Promise<ImageBitmap> {
  let p = images.get(src);
  if (p) { images.delete(src); images.set(src, p); }   /* most recent last */
  // the oldest is let go, not closed: a thumbnail still drawing with it must not find it closed (the browser frees it)
  else if (images.size >= KEEP) images.delete(images.keys().next().value!);
  // a picture that fails to decode is tried again next time, not remembered as failed
  if (!p) { p = fetch(src).then(r => r.blob()).then(b => createImageBitmap(b)); images.set(src, p); p.catch(() => { if (images.get(src) === p) images.delete(src); }); }
  return p;
}
export function forgetBitmaps() { images.forEach(p => void p.then(b => b.close()).catch(() => {})); images.clear(); }

/** The words of a paragraph, each one wider than the width (Chinese or Japanese written without spaces, a long web
 *  address) cut where the width ends, so no line runs off the page or the frame. */
export function words(measure: (s: string) => number, para: string, width: number): string[] {
  return para.split(/\s+/).filter(Boolean).flatMap(w => {
    if (measure(w) <= width) return [w];
    const out: string[] = [];
    let cur = '';
    const chars = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(w)].map(x => x.segment) : Array.from(w);
    for (const ch of chars) { if (cur && measure(cur + ch) > width) { out.push(cur); cur = ch; } else cur += ch; }
    if (cur) out.push(cur);
    return out;
  });
}

/** Splits text into lines that fit a width. */
export function wrap(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, text: string, width: number, maxLines = 6): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of words(s => g.measureText(s).width, para, width)) {
      const t = line ? `${line} ${word}` : word;
      if (g.measureText(t).width <= width || !line) line = t;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  /* the last line shortened until it fits with its … */
  if (out.length > maxLines) { out.length = maxLines; let l = out[maxLines - 1]; while (l && g.measureText(`${l}…`).width > width) l = l.slice(0, -1); out[maxLines - 1] = `${l.trimEnd()}…`; }
  return out;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * What the video leaves out of a scene's words: each output has its own room (a video frame holds less than a
 * printed page, the scrolling page holds all of it), so the editor says where a scene's words are shortened.
 */
let meas: OffscreenCanvasRenderingContext2D | null = null;
export function videoCuts(s: Scene): string[] {
  const out: string[] = [];
  if (typeof OffscreenCanvas === 'undefined') return out;
  meas ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!meas) return out;
  const W = 1920, H = 1080;
  const over = (text: string, font: string, width: number, max: number) => { meas!.font = font; return wrap(meas!, text, width, 99).length > max; };
  if (s.kind === 'text') {
    if (over(s.caption || ' ', `600 ${Math.round(H * 0.075)}px ${FONT}`, W * 0.78, 3)) out.push('heading');
    if (s.text.trim() && over(s.text, `400 ${Math.round(H * 0.034)}px ${FONT}`, W * 0.66, 6)) out.push('text');
  } else if (s.caption.trim() && over(s.caption, `500 ${Math.round(H * 0.034)}px ${FONT}`, W * 0.7, 2)) out.push('caption');
  return out;
}

/**
 * Paints a scene. `t` runs 0→1 through the scene's time (for the slow zoom). `img` is the
 * decoded picture for picture and page scenes.
 */
export function drawScene(g: Ctx, s: Scene, W: number, H: number, theme: 'light' | 'dark', t = 0, img?: ImageBitmap) {
  const c = COLORS[theme];
  g.save();
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  if (s.kind === 'text') {
    const ts = Math.round(H * 0.075), bs = Math.round(H * 0.034);
    g.font = `600 ${ts}px ${FONT}`;
    const title = wrap(g, s.caption || ' ', W * 0.78, 3);
    g.font = `400 ${bs}px ${FONT}`;
    const body = s.text.trim() ? wrap(g, s.text, W * 0.66, 6) : [];
    const blockH = title.length * ts * 1.15 + (body.length ? ts * 0.5 + body.length * bs * 1.45 : 0);
    let y = (H - blockH) / 2 + ts * 0.9;
    g.textAlign = 'center'; g.fillStyle = c.fg;
    g.font = `600 ${ts}px ${FONT}`;
    for (const l of title) { g.fillText(l, W / 2, y); y += ts * 1.15; }
    if (body.length) {
      y += ts * 0.5 - ts * 0.15; g.fillStyle = c.muted; g.font = `400 ${bs}px ${FONT}`;
      for (const l of body) { g.fillText(l, W / 2, y); y += bs * 1.45; }
    }
  } else if (img) {
    const z = s.zoom ? 1 + 0.07 * t : 1;
    const k = Math.min(W / img.width, H / img.height) * z, w = img.width * k, h = img.height * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    if (s.caption.trim()) {
      const cs = Math.round(H * 0.034);
      g.font = `500 ${cs}px ${FONT}`;
      const lines = wrap(g, s.caption, W * 0.7, 2);
      const lw = Math.max(...lines.map(l => g.measureText(l).width)) + cs * 1.6, lh = lines.length * cs * 1.35 + cs * 0.9;
      const x = (W - lw) / 2, y = H - lh - H * 0.05;
      g.fillStyle = 'rgba(16,18,22,0.72)';
      g.beginPath(); g.roundRect(x, y, lw, lh, cs * 0.45); g.fill();
      g.fillStyle = '#FFFFFF'; g.textAlign = 'center';
      lines.forEach((l, i) => g.fillText(l, W / 2, y + cs * 0.45 + cs * 1.02 + i * cs * 1.35));
    }
  }
  g.restore();
}
