// Makes the video on this PC with the browser engine's own encoder (WebCodecs): H.264 in an
// MP4 where the PC supports it, otherwise VP9 in a WebM. No narration or music, by design.
import { onLinux } from '../core/system';
import type { Story } from './model';
import { drawScene } from './render';
import { t } from '../i18n/i18n';

const FPS = 30, FADE = 0.6;

export interface VideoResult { bytes: Uint8Array; ext: 'mp4' | 'webm'; type: string }

async function pickCodec(W: number, H: number, bitrate: number) {
  const tries = [
    { codec: 'avc1.640028', ext: 'mp4' as const }, { codec: 'avc1.4d0028', ext: 'mp4' as const },
    { codec: 'avc1.42001f', ext: 'mp4' as const }, { codec: 'vp09.00.40.08', ext: 'webm' as const }, { codec: 'vp8', ext: 'webm' as const },
  ];
  if (typeof VideoEncoder === 'undefined') throw new Error('__TAURI_INTERNALS__' in window ? (onLinux() ? t('This computer cannot make videos here: it has no video encoder PDFBrick can use.') : t('This PC cannot make videos here (no video encoder in WebView2). Update Windows or Microsoft Edge WebView2.')) : t('This browser cannot make videos. Use a recent Chrome or Edge, or the PDFBrick Windows app.'));
  for (const t of tries) {
    const config: VideoEncoderConfig = { codec: t.codec, width: W, height: H, bitrate, framerate: FPS, ...(t.ext === 'mp4' ? { avc: { format: 'avc' as const } } : {}) };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, ext: t.ext }; } catch { /* try the next */ }
  }
  throw new Error(t('No video format is available on this PC.'));
}

/** Renders every frame and encodes it. `progress` gets 0..1; `cancelled` stops early. */
export async function makeVideo(story: Story, progress: (f: number) => void, cancelled: () => boolean): Promise<VideoResult> {
  const [W, H] = story.video === '720p' ? [1280, 720] : [1920, 1080];
  const { config, ext } = await pickCodec(W, H, story.video === '720p' ? 5_000_000 : 8_000_000);
  const scenes = story.scenes;
  if (!scenes.length) throw new Error(t('Add a scene first.'));
  // a picture that cannot be read shows as a blank scene (as in the preview), so one bad picture does not stop the video
  // pictures are decoded as their scene comes up and let go once it has passed, so a long story holds two at a time
  const own = new Map<number, ImageBitmap | undefined>();
  const pic = async (k: number) => {
    if (!own.has(k)) own.set(k, scenes[k]?.src ? await fetch(scenes[k].src!).then(r => r.blob()).then(b => createImageBitmap(b)).catch(() => undefined) : undefined);
    return own.get(k);
  };
  const drop = (below: number) => { for (const [k, b] of own) if (k < below) { b?.close(); own.delete(k); } };

  let muxer: { addVideoChunk(c: EncodedVideoChunk, m?: EncodedVideoChunkMetadata): void; finalize(): void };
  let target: { buffer: ArrayBuffer };
  if (ext === 'mp4') {
    const m = await import('mp4-muxer');
    const tg = new m.ArrayBufferTarget();
    muxer = new m.Muxer({ target: tg, video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
    target = tg;
  } else {
    const m = await import('webm-muxer');
    const tg = new m.ArrayBufferTarget();
    muxer = new m.Muxer({ target: tg, video: { codec: config.codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', width: W, height: H, frameRate: FPS } });
    target = tg;
  }
  let failed: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failed = e as Error; } });
  enc.configure(config);

  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d')!;
  const starts: number[] = []; let acc = 0;
  for (const s of scenes) { starts.push(acc); acc += s.seconds; }
  const frames = Math.round(acc * FPS);
  /* however it ends (done, cancelled, or the encoder failed), the pictures and the encoder are let go */
  try {
    // the scene shown moves on as time does: it is the first whose span holds the time, and the last once time is past all
    let i = 0;
    for (let f = 0; f < frames; f++) {
      if (cancelled()) throw new Error('cancelled');
      if (failed) throw failed;
      const time = f / FPS;
      while (i < scenes.length - 1 && time >= starts[i] + scenes[i].seconds) i++;

      const local = time - starts[i];
      drop(i);
      drawScene(g, scenes[i], W, H, story.theme, local / scenes[i].seconds, await pic(i));
      // cross-fade into the next scene over its first moments
      const next = i + 1;
      if (next < scenes.length && local > scenes[i].seconds - FADE) {
        g.globalAlpha = (local - (scenes[i].seconds - FADE)) / FADE;
        drawScene(g, scenes[next], W, H, story.theme, 0, await pic(next));
        g.globalAlpha = 1;
      }
      const frame = new VideoFrame(canvas, { timestamp: Math.round(time * 1e6), duration: Math.round(1e6 / FPS) });
      try { enc.encode(frame, { keyFrame: f % (FPS * 2) === 0 }); } finally { frame.close(); }
      // keep the window responsive and the encoder's queue short
      if (enc.encodeQueueSize > 8 || f % 15 === 0) { await new Promise(r => setTimeout(r, 0)); progress(f / frames); }
    }
    await enc.flush();
    if (failed) throw failed;
  } finally {
    drop(Infinity);
    if (enc.state !== 'closed') enc.close();
  }
  muxer.finalize();
  progress(1);
  return { bytes: new Uint8Array(target.buffer), ext, type: ext === 'mp4' ? 'video/mp4' : 'video/webm' };
}
