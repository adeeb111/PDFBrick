// zlib data inside a picture, unpacked with a ceiling: a small picture can hold data that unpacks to gigabytes.
import { Gunzip, Unzlib } from 'fflate';

/** The data unpacked, cut at `cap` bytes. Throws when it is damaged. */
export const unzlibUpTo = (packed: Uint8Array, cap: number): Uint8Array => upTo(Unzlib, packed, cap);
/** The same for gzip data. */
export const gunzipUpTo = (packed: Uint8Array, cap: number): Uint8Array => upTo(Gunzip, packed, cap);
function upTo(Kind: typeof Unzlib | typeof Gunzip, packed: Uint8Array, cap: number): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const z = new Kind((c: Uint8Array) => { const k = c.subarray(0, cap - n); if (k.length) { parts.push(k.slice()); n += k.length; } });
  for (let i = 0; i < packed.length && n < cap; i += 16384) z.push(packed.subarray(i, i + 16384), i + 16384 >= packed.length);
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
