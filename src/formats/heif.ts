// HEIC, HEIF and AVIF: what the boxes at the start of the file say about its main picture, without decoding it: its
// size, which way up it is meant to be, its colours and its camera details. (The picture itself: kit/src/photo.ts.)

export interface Heif {
  /** the main picture's codec: hvc1, av01, grid… */
  codec: string; brands: string[];
  /** its size as shown (0 when it does not say) */
  w: number; h: number;
  /** how the picture is turned and mirrored to be shown, as cameras write it (1 to 8) */
  turn: number;
  icc?: Uint8Array;
  /** colours by numbers (ISO 23091-2): primaries and transfer */
  nclx?: { primaries: number; transfer: number };
  /** the camera details, a TIFF block */
  exif?: Uint8Array;
}
interface Box { type: string; body: number; end: number }

export function readHeif(b: Uint8Array): Heif | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (b.length < 16 || word(4) !== 'ftyp') return null;
  const boxes = (at: number, end: number): Box[] => {
    const out: Box[] = [];
    while (at + 8 <= end && out.length < 100_000) {
      const l = v.getUint32(at), body = at + (l === 1 ? 16 : 8); if (l === 1 && at + 16 > end) break;
      const to = l === 0 ? end : l === 1 ? at + Number(v.getBigUint64(at + 8)) : at + l; if (to < body || to > b.length) break;
      out.push({ type: word(at + 4), body, end: Math.min(to, end) }); at = to;
    }
    return out;
  };
  const uint = (at: number, n: number) => { let x = 0; for (let i = 0; i < n; i++) x = x * 256 + b[at + i]; return x; };
  try {
    const top = boxes(0, b.length), ftyp = top[0], meta = top.find(x => x.type === 'meta'), brands: string[] = [];
    for (let i = ftyp.body; i + 4 <= ftyp.end; i += 4) if (i !== ftyp.body + 4) brands.push(word(i));
    const none: Heif = { codec: '', brands, w: 0, h: 0, turn: 1 };
    if (!meta) return none;
    const inside = boxes(meta.body + 4, meta.end), one = (t: string, from = inside) => from.find(x => x.type === t);
    const pitm = one('pitm'), main = pitm ? uint(pitm.body + 4, b[pitm.body] ? 4 : 2) : -1;
    /* the items' kinds: the main picture's, and the camera details' */
    const iinf = one('iinf'), kinds = new Map<number, string>();
    if (iinf) for (const x of boxes(iinf.body + (b[iinf.body] ? 8 : 6), iinf.end)) if (x.type === 'infe' && b[x.body] >= 2) { const big = b[x.body] >= 3; kinds.set(uint(x.body + 4, big ? 4 : 2), word(x.body + (big ? 10 : 8))); }
    const out: Heif = { ...none, codec: kinds.get(main) ?? '' };
    const iprp = one('iprp'), parts = iprp ? boxes(iprp.body, iprp.end) : [], ipco = one('ipco', parts), props = ipco ? boxes(ipco.body, ipco.end) : [];
    /* a photo stored in tiles: some (iPhones of 2017 to 2018) say the colours of the tiles only */
    const iref = one('iref'), tiles = iref && boxes(iref.body + 4, iref.end).find(x => x.type === 'dimg' && uint(x.body, b[iref.body] ? 4 : 2) === main), wideId = iref && b[iref.body] ? 4 : 2, tile = tiles ? uint(tiles.body + wideId + 2, wideId) : -1;
    const mine: Box[] = [], its: Box[] = [];
    for (const m of parts.filter(x => x.type === 'ipma')) {
      const big = b[m.body] >= 1, wide = b[m.body + 3] & 1; let at = m.body + 8;
      for (let k = uint(m.body + 4, 4); k > 0 && at < m.end; k--) {
        const id = uint(at, big ? 4 : 2); at += big ? 4 : 2;
        for (let n = b[at++]; n > 0 && at < m.end; n--, at += wide ? 2 : 1) { const i = wide ? uint(at, 2) & 0x7fff : b[at] & 0x7f; if (props[i - 1]) (id === main ? mine : id === tile ? its : []).push(props[i - 1]); }
      }
    }
    /* turned and mirrored in the order given; [x from x, x from y, y from x, y from y] */
    let m = [1, 0, 0, 1];
    if (!mine.some(p => p.type === 'colr')) mine.push(...its.filter(p => p.type === 'colr'));
    for (const p of mine) {
      const at = p.body;
      if (p.type === 'ispe') { out.w = uint(at + 4, 4); out.h = uint(at + 8, 4); }
      if (p.type === 'clap' && p.end - at >= 16 && uint(at + 4, 4) && uint(at + 12, 4)) { out.w = Math.round(uint(at, 4) / uint(at + 4, 4)); out.h = Math.round(uint(at + 8, 4) / uint(at + 12, 4)); }
      if (p.type === 'irot') for (let k = b[at] & 3; k > 0; k--) { m = [m[2], m[3], -m[0], -m[1]]; [out.w, out.h] = [out.h, out.w]; }
      if (p.type === 'imir') m = b[at] & 1 ? [-m[0], -m[1], m[2], m[3]] : [m[0], m[1], -m[2], -m[3]];
      if (p.type === 'colr') {
        const kind = word(at);
        if (kind === 'nclx') out.nclx = { primaries: uint(at + 4, 2), transfer: uint(at + 6, 2) };
        else if ((kind === 'prof' || kind === 'rICC') && p.end - at > 132) out.icc = b.subarray(at + 4, p.end);
      }
    }
    out.turn = Math.max(1, ['', '1,0,0,1', '-1,0,0,1', '-1,0,0,-1', '1,0,0,-1', '0,1,1,0', '0,-1,1,0', '0,-1,-1,0', '0,1,-1,0'].indexOf(m.map(x => x + 0).join()));
    const iloc = one('iloc'), idat = one('idat'), exifId = [...kinds].find(([, t]) => t === 'Exif')?.[0];
    if (iloc && exifId !== undefined) {
      const ver = b[iloc.body], sizes = uint(iloc.body + 4, 2), so = sizes >> 12, sl = (sizes >> 8) & 15, sb = (sizes >> 4) & 15, si = ver ? sizes & 15 : 0, big = ver >= 2;
      let at = iloc.body + 6; const n = uint(at, big ? 4 : 2); at += big ? 4 : 2;
      for (let k = 0; k < n && at < iloc.end; k++) {
        const id = uint(at, big ? 4 : 2); at += big ? 4 : 2; const how = ver ? uint(at, 2) & 15 : 0; at += ver ? 4 : 2;
        const base = uint(at, sb); at += sb; const ext = uint(at, 2); at += 2;
        for (let e = 0; e < ext && at < iloc.end; e++) {
          at += si; const off = uint(at, so), len = uint(at + so, sl); at += so + sl;
          if (id !== exifId || out.exif || how > 1 || (how === 1 && !idat)) continue;
          /* (its first four bytes say where the TIFF block starts) */
          const from = base + off + (how === 1 ? idat!.body : 0), end = len ? from + len : b.length, tiff = from + 4 + (from + 4 <= b.length ? uint(from, 4) : 0);
          if (end <= b.length && tiff + 8 < end) out.exif = b.subarray(tiff, end);
        }
      }
    }
    return out;
  } catch { return null; }
}
