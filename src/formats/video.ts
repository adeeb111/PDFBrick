// A short video as stills: one for each scene, taken where the scene has settled and shows the most. Played by the
// browser's own video player, so nothing is added to the app and nothing leaves the device. Speech is not read.
import { t } from '../i18n/i18n';

export const VIDEOS = ['mp4', 'm4v', 'mov', 'webm'];
/** Only the first hour of a long video is looked at. */
export const VIDEO_MOST = { seconds: 3600 };
/** How many stills are kept at most: 30 of a short video, more of a long one. */
export const mostOf = (seconds: number) => Math.min(120, Math.max(30, Math.ceil(seconds / 10)));
export interface Still { at: number; bytes: Uint8Array; type: string }
const W = 320, H = 180, BX = 8, BY = 6;

export const clock = (s: number) => { const n = Math.floor(s), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, two = (x: number) => String(x).padStart(2, '0'); return h ? `${h}:${two(m)}:${two(n % 60)}` : `${m}:${two(n % 60)}`; };
const far = (a: number, b: number) => Math.abs(a - b) > 14;
/** The parts of the screen that never rest while the rest does (a face in the corner, a running clock, a blinking light):
 *  1 for each dot to look at, 0 for one to leave out. All are looked at when most of the picture moves: that is a film. */
export function restful(small: Uint8Array[], w = W): Uint8Array {
  const n = small[0].length, h = n / w, bw = Math.ceil(w / BX), bh = Math.ceil(h / BY), moves = new Uint16Array(bw * bh), look = new Uint8Array(n).fill(1);
  if (small.length < 8) return look;
  for (let k = 1; k < small.length; k++) {
    const a = small[k - 1], b = small[k], hit = new Uint8Array(moves.length);
    for (let i = 0; i < n; i++) if (far(a[i], b[i])) hit[Math.floor(Math.floor(i / w) / BY) * bw + Math.floor((i % w) / BX)]++;
    for (let i = 0; i < hit.length; i++) if (hit[i] > 1) moves[i]++;
  }
  const never = [...moves].map(m => m > (small.length - 1) * 0.3); if (never.filter(Boolean).length > never.length * 0.4) return look;
  /* (with the parts next to them: a face leans, a clock's digit grows) */
  for (let i = 0; i < n; i++) { const x = Math.floor((i % w) / BX), y = Math.floor(Math.floor(i / w) / BY); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < bw && y + dy >= 0 && y + dy < bh && never[(y + dy) * bw + x + dx]) look[i] = 0; }
  return look;
}
/** Told from two small grey copies: is what was on the screen gone? Something added to it (the next point of a slide, one
 *  more line in a terminal) is still the same scene; it is another one when a good part of its detail is not there, or one
 *  place of it that is larger than a mouse pointer. */
export function gone(a: Uint8Array, b: Uint8Array, w = W, look?: Uint8Array): boolean {
  let detail = 0, lost = 0, other = 0, seen = 0; const bw = Math.ceil(w / BX), at = new Uint16Array(bw * Math.ceil(a.length / w / BY));
  for (let i = 0; i < a.length; i++) {
    if (look && !look[i]) continue; seen++;
    const moved = far(a[i], b[i]); if (moved) other++;
    if ((i % w && far(a[i], a[i - 1])) || (i >= w && far(a[i], a[i - w]))) { detail++; if (moved) { lost++; at[Math.floor(Math.floor(i / w) / BY) * bw + Math.floor((i % w) / BX)]++; } }
  }
  if (other > seen * 0.4 || (lost > 20 && lost > detail * 0.08)) return true;
  if (lost < 40) return false;
  /* (a figure in a full page: three parts side by side, each well changed) */
  const full = (i: number) => at[i] >= 10; for (let i = 0; i + 2 < at.length; i++) if (i % bw < bw - 2 && full(i) && full(i + 1) && full(i + 2)) return true;
  return false;
}
/** Nothing on it: a black or white moment before the video begins. */
export const blank = (a: Uint8Array) => { let lo = 255, hi = 0; for (const g of a) { if (g < lo) lo = g; if (g > hi) hi = g; } return hi - lo < 16; };

/** The scenes in small grey copies taken one after another: where each begins, and the copy to keep, its last one (a
 *  slide or a screen that fills up shows the most just before it goes). `apart`: how many copies lie between two stills
 *  of a film that never stands still; `settled`: how many more alike follow the first of a scene, or it is the middle of
 *  a fade or a swipe. */
export function scenes(small: Uint8Array[], apart = 10, most = 30, w = W, settled = 2): { from: number; keep: number }[] {
  const all: { from: number; keep: number }[] = [], look = restful(small, w); let from = 0;
  for (let i = 1; i <= small.length; i++) if (i === small.length || gone(small[i - 1], small[i], w, look) || gone(small[from], small[i], w, look)) { all.push({ from, keep: i - 1 }); from = i; }
  let out: typeof all = []; for (const s of all) { const last = out[out.length - 1]?.keep ?? 0; if (s.keep - s.from >= settled || s.keep - last >= apart) out.push(s); }
  if (!out.length) out.push(all[Math.floor(all.length / 2)]);
  const full = out.filter(s => !blank(small[s.keep])); if (full.length) out = full;
  /* (too many: the one that leaves the smallest gap goes, so the rest stay spread over the whole video) */
  const gap = (i: number) => (out[i + 1]?.from ?? small.length) - out[i - 1].from;
  while (out.length > Math.max(1, most)) { let k = 1; for (let i = 2; i < out.length; i++) if (gap(i) < gap(k)) k = i; out.splice(k, 1); }
  return out;
}

const heard = (v: HTMLVideoElement, what: string, ms: number, stop?: AbortSignal) => new Promise<void>((ok, no) => {
  const off = () => { clearTimeout(late); v.removeEventListener(what, yes); v.removeEventListener('error', bad); stop?.removeEventListener('abort', bad); };
  const yes = () => { off(); ok(); }, bad = () => { off(); no(new Error(t('This video cannot be played on this device, so it cannot be read. Save it as MP4 (H.264) and try again; on an iPhone, record with Settings, Camera, Formats, Most Compatible.'))); }, late = setTimeout(bad, ms);
  v.addEventListener(what, yes); v.addEventListener('error', bad); stop?.addEventListener('abort', bad);
});

/** The stills of a video, and how long it is (seconds). */
export async function videoStills(bytes: Uint8Array, ext: string, step: (part: number) => void = () => {}, stop?: AbortSignal): Promise<{ stills: Still[]; length: number; /** the scenes there were, kept or not */ all: number }> {
  const v = document.createElement('video'), url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: ext === 'webm' ? 'video/webm' : 'video/mp4' }));
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    const there = heard(v, 'loadeddata', 20_000, stop); v.src = url; v.load();
    /* (an iPhone loads no picture until the video is played) */
    v.play().then(() => v.pause(), () => {}); await there; v.pause();
    const go = async (s: number) => { if (Math.abs(v.currentTime - s) < 0.001 && v.readyState >= 2 && !v.seeking) return; 
      /* (the picture can come a moment after the player says it is there; none comes when it is the same picture) */
      const shown = new Promise<void>(ok => { if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => ok()); else ok(); });
      const w = heard(v, 'seeked', 15_000, stop); v.currentTime = s; await w; await Promise.race([shown, new Promise(ok => setTimeout(ok, 80))]);
    };
    /* (a recording that was never closed does not say its length: going past its end tells it) */
    if (!Number.isFinite(v.duration)) await go(1e7).catch(() => {});
    const length = Number.isFinite(v.duration) ? v.duration : v.currentTime;
    if (!v.videoWidth || !length) throw new Error(t('There is no picture in this video, only sound.'));
    const seen = Math.min(length, VIDEO_MOST.seconds), gap = Math.max(0.5, seen / 900), times: number[] = []; for (let s = 0; s < seen - 0.05 || !times.length; s += gap) times.push(s);
    times.push(Math.max(0, seen - 0.05));
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = W; c.height = H; g.imageSmoothingQuality = 'high';
    const small: Uint8Array[] = [];
    for (const [i, s] of times.entries()) {
      await go(s); g.drawImage(v, 0, 0, W, H); const p = g.getImageData(0, 0, W, H).data, grey = new Uint8Array(W * H);
      for (let k = 0; k < grey.length; k++) grey[k] = (p[k * 4] * 77 + p[k * 4 + 1] * 151 + p[k * 4 + 2] * 28) >> 8;
      small.push(grey); step((i + 1) / times.length);
    }
    const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    const stills: Still[] = [], apart = Math.ceil(5 / gap), settled = gap > 1.5 ? 0 : gap > 0.8 ? 1 : 2, all = scenes(small, apart, Infinity, W, settled).length;
    for (const s of scenes(small, apart, mostOf(seen), W, settled)) {
      await go(times[s.keep]); g.drawImage(v, 0, 0, c.width, c.height);
      const b = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.85)); if (b) stills.push({ at: times[s.from], bytes: new Uint8Array(await b.arrayBuffer()), type: 'image/jpeg' });
    }
    return { stills, length, all };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
