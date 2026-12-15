// A slide's video and sound in Present: played from the PowerPoint file the deck was opened from, over the picture that
// stands for them. In presenter view the audience's window plays them, and the presenter's own copy is silent unless
// that window may not make a sound.
import type { DPage, DPic } from '../draw/model';

const TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', wmv: 'video/x-ms-wmv', avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', wma: 'audio/x-ms-wma', mid: 'audio/midi' };
export const mediaType = (part: string) => TYPES[part.split('.').pop()!.toLowerCase()] ?? '';

/** What goes to the audience's window about one of them. */
export interface MediaItem { id: string; type: string; blob: Blob; /** its place, as parts of the slide's width and height */ box: [number, number, number, number] }
export type MediaWord = { type: 'media'; items: MediaItem[] } | { type: 'play'; id: string; on: boolean; at: number };

/** The elements that play them, laid over a slide. `click`: a press on one. */
export class MediaLayer {
  private els = new Map<string, { el: HTMLMediaElement; url: string }>();
  constructor(private stage: HTMLElement, private on: { click?: (id: string) => void; failed?: () => void; state?: (id: string, el: HTMLMediaElement) => void; muted?: boolean }) {}
  /** Shows these and drops the others; one already here goes on playing. */
  set(items: MediaItem[]) {
    const want = new Set(items.map(i => i.id));
    for (const [id, m] of this.els) if (!want.has(id)) { m.el.pause(); m.el.removeAttribute('src'); m.el.remove(); URL.revokeObjectURL(m.url); this.els.delete(id); }
    for (const i of items) {
      let m = this.els.get(i.id);
      if (!m) {
        const el = document.createElement(i.type.startsWith('audio/') ? 'audio' : 'video'), url = URL.createObjectURL(i.blob);
        el.preload = 'auto'; el.muted = !!this.on.muted; el.setAttribute('playsinline', ''); el.dataset.media = i.id; el.src = url;
        el.addEventListener('error', () => { if (this.els.has(i.id)) { this.els.get(i.id)!.el.remove(); this.on.failed?.(); } });
        for (const k of ['play', 'pause', 'ended', 'seeked']) el.addEventListener(k, () => this.on.state?.(i.id, el));
        m = { el, url }; this.els.set(i.id, m); this.stage.append(el);
      }
      Object.assign(m.el.style, { position: 'absolute', left: `${i.box[0] * 100}%`, top: `${i.box[1] * 100}%`, width: `${i.box[2] * 100}%`, height: `${i.box[3] * 100}%` });
      /* (until it is played, the picture the slide has for it shows) */
      m.el.classList.toggle('waiting', m.el.paused && !m.el.currentTime);
    }
  }
  get ids() { return [...this.els.keys()]; }
  get(id: string) { return this.els.get(id)?.el; }
  toggle(id: string) { const el = this.get(id); if (!el) return; if (el.paused) void this.start(el); else el.pause(); }
  /** Plays; false when the window may not make a sound yet, and it plays without. */
  async start(el: HTMLMediaElement): Promise<boolean> {
    el.classList.remove('waiting');
    try { await el.play(); return true; } catch (e) {
      if ((e as Error).name !== 'NotAllowedError') return true;
      el.muted = true; try { await el.play(); } catch { /* it cannot be played here */ }
      return false;
    }
  }
  end() { this.set([]); }
}

/** The video and sound on a slide, read from the deck's own file (each part once). */
export function mediaReader(file: () => Uint8Array | undefined) {
  const seen = new Map<string, Promise<Blob | null>>();
  const blob = (part: string) => {
    let b = seen.get(part);
    if (!b) {
      b = (async () => { const f = file(), type = mediaType(part); if (!f || !type) return null; const { safeUnzip } = await import('../formats/zip'), d = safeUnzip(f, { want: n => n === part })[part]; return d ? new Blob([d as BlobPart], { type }) : null; })().catch(() => null);
      seen.set(part, b);
    }
    return b;
  };
  return async (p: DPage, W: number, H: number): Promise<MediaItem[]> => {
    const out: MediaItem[] = [];
    for (const q of p.pics as DPic[]) { const b = q.media ? await blob(q.media) : null; if (b) out.push({ id: q.id, type: b.type, blob: b, box: [q.x / W, q.y / H, q.w / W, q.h / H] }); }
    return out;
  };
}
