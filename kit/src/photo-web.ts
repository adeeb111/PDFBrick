// WebP and AVIF, by the libraries browsers use (libwebp; libavif with libaom), built by the Squoosh project and
// packed as @jsquash/webp and @jsquash/avif. AVIF comes as stored: it is turned afterwards.
import makeWebp from '@jsquash/webp/codec/dec/webp_dec.js';
import webpWasm from '@jsquash/webp/codec/dec/webp_dec.wasm?url';
import makeAvif from '@jsquash/avif/codec/dec/avif_dec.js';
import avifWasm from '@jsquash/avif/codec/dec/avif_dec.wasm?url';
import { asset } from './asset';
import { Refused } from './types';

type Decoder = { decode(b: Uint8Array, bits?: number): { data: Uint8ClampedArray; width: number; height: number } | null };
const ready: Record<string, Promise<Decoder>> = {};
export async function decodeWeb(kind: 'webp' | 'avif', b: Uint8Array) {
  const M = await (ready[kind] ??= asset(kind === 'webp' ? webpWasm : avifWasm).then(wasmBinary => (kind === 'webp' ? makeWebp : makeAvif)({ wasmBinary, noInitialRun: true } as never) as unknown as Promise<Decoder>)
    /* (one that did not load is loaded again next time, and is not the photo's fault) */
    .catch(() => { delete ready[kind]; throw new Refused('failed', 'The part that reads such photos could not be loaded.'); }));
  try { const p = kind === 'avif' ? M.decode(b, 8) : M.decode(b); if (!p) throw new Error('the picture is damaged'); return p; }
  /* (the decoder itself fell over: a fresh one next time) */
  catch (e) { if (e instanceof WebAssembly.RuntimeError) delete ready[kind]; throw e; }
}
