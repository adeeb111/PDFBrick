// PDF LZW written for tests: codes of 9 to 12 bits, EarlyChange 1 unless given 0, its widths kept in step with a reader.
// `reset` writes a clear code when the table is full, as most makers do; without it the full table goes on being used
// (the way a stream that grows thousands of times over is made). `end` writes the end code.
export function lzwEncode(data: Uint8Array, { early = 1, reset = true, end = true }: { early?: number; reset?: boolean; end?: boolean } = {}): Uint8Array {
  const out: number[] = [];
  let acc = 0, nbits = 0;
  let dn = 258, dw = 9, dprev = false;
  const emit = (code: number) => {
    acc = (acc << dw) | code; nbits += dw;
    while (nbits >= 8) { out.push((acc >>> (nbits - 8)) & 0xff); nbits -= 8; }
    acc &= (1 << nbits) - 1;
    if (code === 256) { dn = 258; dw = 9; dprev = false; return; }
    if (dprev && dn < 4096) dn++;
    dprev = true;
    if (dw < 12 && dn + early >= 1 << dw) dw++;
  };
  let dict = new Map<number, number>(), next = 258;
  emit(256);
  let w = -1;
  for (const c of data) {
    if (w < 0) { w = c; continue; }
    const k = w * 256 + c, hit = dict.get(k);
    if (hit !== undefined) { w = hit; continue; }
    emit(w);
    if (next < 4096) dict.set(k, next++);
    else if (reset) { emit(256); dict = new Map(); next = 258; }
    w = c;
  }
  if (w >= 0) emit(w);
  if (end) emit(257);
  if (nbits) out.push((acc << (8 - nbits)) & 0xff);
  return Uint8Array.from(out);
}

/** Codes written as PDF LZW, the widths kept in step with a reader (EarlyChange 1). */
export function lzwCodes(codes: Iterable<number>): Uint8Array {
  const out: number[] = [];
  let acc = 0, nbits = 0, dn = 258, dw = 9, dprev = false;
  for (const code of codes) {
    acc = (acc << dw) | code; nbits += dw;
    while (nbits >= 8) { out.push((acc >>> (nbits - 8)) & 0xff); nbits -= 8; }
    acc &= (1 << nbits) - 1;
    if (code === 256) { dn = 258; dw = 9; dprev = false; continue; }
    if (dprev && dn < 4096) dn++;
    dprev = true;
    if (dw < 12 && dn + 1 >= 1 << dw) dw++;
  }
  if (nbits) out.push((acc << (8 - nbits)) & 0xff);
  return Uint8Array.from(out);
}
/** A stream made to grow: the table filled with ever longer runs of one byte, then its longest entry (3,839 bytes)
 *  written `repeats` times, 1.5 bytes each, and the end code. */
export function* bombCodes(repeats: number) {
  yield 256; yield 0;
  for (let c = 258; c < 4096; c++) yield c;
  for (let i = 0; i < repeats; i++) yield 4095;
  yield 257;
}
