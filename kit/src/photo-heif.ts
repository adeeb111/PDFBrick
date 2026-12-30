// HEIC, by libheif (with libde265 in it): a program of its own under the LGPL, kept unchanged in its own file so that it
// can be replaced by another build of it, and loaded only when such a photo comes. It turns the picture the right way up
// itself. Of a burst, a Live Photo or a sequence only the main picture is read.
import url from 'libheif-js/libheif-wasm/libheif-bundle.mjs?url';
import type { Pixels } from '../../src/formats/pixels';
import { onDisk, place } from './asset';
import { Refused } from './types';

interface Heif {
  heif_context_alloc(): number; heif_context_free(c: number): void; heif_context_read_from_memory(c: number, b: Uint8Array): { code: unknown; message?: string };
  heif_js_context_get_primary_image_handle(c: number): number & { code?: unknown }; heif_js_context_get_image_handle(c: number, id: number): number & { code?: unknown }; heif_image_handle_release(h: number): void; heif_image_release(i: number): void;
  heif_image_handle_get_width(h: number): number; heif_image_handle_get_height(h: number): number; heif_image_handle_has_alpha_channel(h: number): number;
  heif_js_decode_image2(h: number, space: unknown, chroma: unknown): { code?: unknown; message?: string; image: number; channels: { id: unknown; width: number; height: number; stride: number; data: Uint8Array }[] };
  heif_error_code: { heif_error_Ok: unknown }; heif_colorspace: { heif_colorspace_RGB: unknown }; heif_chroma: { heif_chroma_interleaved_RGB: unknown; heif_chroma_interleaved_RGBA: unknown };
}
let ready: Promise<Heif> | undefined;
const load = async (): Promise<Heif> => {
  const at = place(url), from = at.protocol === 'file:' ? (await import(/* @vite-ignore */ 'node:url')).pathToFileURL(import.meta.env.DEV ? String(onDisk(url)) : (await import(/* @vite-ignore */ 'node:url')).fileURLToPath(at)).href : at.href;
  return ((await import(/* @vite-ignore */ from)) as { default(o?: object): Heif }).default({ print() {}, printErr() {} });
};

/** `small`: the number of the file's own small copy, when that will do; the picture itself when the copy cannot be read. */
export const withHeif = <T>(b: Uint8Array, use: (p: Pixels) => Promise<T>, small?: number): Promise<T> => {
  /* (not when the copy was read and what is made of it failed: the whole picture takes more of everything) */
  let read = false; return small ? item(b, use, small, () => { read = true; }).catch(e => { if (read) throw e; return item(b, use, 0); }) : item(b, use, 0);
};
/** The rows of a decoded picture, w by tall as the file says; white where the decoder gave less. Whether it did. */
export function heifRows({ data, stride, width, height }: { data: Uint8Array; stride: number; width: number; height: number }, w: number, tall: number, n: 3 | 4, give: Parameters<Pixels['rows']>[0]): boolean {
  const row = new Uint8Array(w * 4), across = Math.min(w, width);
  for (let y = 0; y < tall; y++) {
    if (across < w || y >= height || !y) row.fill(255);
    if (y < height) { if (n === 4) row.set(data.subarray(y * stride, y * stride + across * 4)); else for (let x = 0, o = 0, i = y * stride; x < across; x++, o += 4, i += 3) { row[o] = data[i]; row[o + 1] = data[i + 1]; row[o + 2] = data[i + 2]; } }
    give(y, row);
  }
  return across < w || height < tall;
}
async function item<T>(b: Uint8Array, use: (p: Pixels) => Promise<T>, small: number, wasRead?: () => void): Promise<T> {
  /* (a decoder that did not load is loaded again next time, and is not the photo's fault) */
  const L = await (ready ??= load().catch(() => { ready = undefined; throw new Refused('failed', 'The part that reads HEIC photos could not be loaded.'); })), c = L.heif_context_alloc(); let h = 0, image = 0;
  try {
    const r = L.heif_context_read_from_memory(c, b); if (r.code !== L.heif_error_code.heif_error_Ok) throw new Error(`the picture is damaged: ${r.message ?? ''}`);
    let main: number & { code?: unknown } = small ? L.heif_js_context_get_image_handle(c, small) : 0; if (!main || main.code) main = L.heif_js_context_get_primary_image_handle(c); if (!main || main.code) throw new Error('there is no picture in it'); h = main;
    const w = L.heif_image_handle_get_width(h), tall = L.heif_image_handle_get_height(h), alpha = !!L.heif_image_handle_has_alpha_channel(h), n = alpha ? 4 : 3 as const;
    const p: Pixels = { w, h: tall, alpha, rows: give => {
      const d = L.heif_js_decode_image2(h, L.heif_colorspace.heif_colorspace_RGB, alpha ? L.heif_chroma.heif_chroma_interleaved_RGBA : L.heif_chroma.heif_chroma_interleaved_RGB); if (d.code || !d.channels?.[0]) throw new Error(`the picture is damaged: ${d.message ?? ''}`);
      wasRead?.(); image = d.image; if (heifRows(d.channels[0], w, tall, n, give)) p.hurt = true;
    } };
    return await use(p);
  } catch (e) { if (e instanceof WebAssembly.RuntimeError) { ready = undefined; h = image = 0; } throw e; } finally { if (ready) { if (image) L.heif_image_release(image); if (h) L.heif_image_handle_release(h); L.heif_context_free(c); } }
}
