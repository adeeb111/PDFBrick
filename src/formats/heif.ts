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
  /** the part of the stored picture that is shown, when it is not all of it */
  crop?: { x: number; y: number; w: number; h: number };
  /** the smaller copies kept beside the main picture, turned the same way, smallest first */
  smaller: { id: number; w: number; h: number }[];
  /** pictures in the file besides the main one, its tiles, its small copy and what can be seen through */
  others: number;
  /** it keeps a layer that makes it brighter on an HDR screen */
  gain?: true;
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
    const none: Heif = { codec: '', brands, w: 0, h: 0, turn: 1, smaller: [], others: 0 };
    if (!meta) return none;
    const inside = boxes(meta.body + 4, meta.end), one = (t: string, from = inside) => from.find(x => x.type === t);
    const pitm = one('pitm'), main = pitm ? uint(pitm.body + 4, b[pitm.body] ? 4 : 2) : -1;
    /* the items' kinds: the main picture's, and the camera details' */
    const iinf = one('iinf'), kinds = new Map<number, string>();
    if (iinf) for (const x of boxes(iinf.body + (b[iinf.body] ? 8 : 6), iinf.end)) if (x.type === 'infe' && b[x.body] >= 2) { const big = b[x.body] >= 3; kinds.set(uint(x.body + 4, big ? 4 : 2), word(x.body + (big ? 10 : 8))); }
    const out: Heif = { ...none, codec: kinds.get(main) ?? '' };
    const iprp = one('iprp'), parts = iprp ? boxes(iprp.body, iprp.end) : [], ipco = one('ipco', parts), props = ipco ? boxes(ipco.body, ipco.end) : [];
    /* which item stands for which: [kind, from, to] */
    const iref = one('iref'), wideId = iref && b[iref.body] ? 4 : 2, refs: [string, number, number][] = [];
    if (iref) for (const x of boxes(iref.body + 4, iref.end)) for (let k = 0, n = uint(x.body + wideId, 2), at = x.body + wideId + 2; k < n && at + wideId <= x.end; k++, at += wideId) refs.push([x.type, uint(x.body, wideId), uint(at, wideId)]);
    /* a photo stored in tiles: some (iPhones of 2017 to 2018) say the colours of the tiles only */
    const tile = refs.find(r => r[0] === 'dimg' && r[1] === main)?.[2] ?? -1, own = new Map<number, Box[]>();
    for (const m of parts.filter(x => x.type === 'ipma')) {
      const big = b[m.body] >= 1, wide = b[m.body + 3] & 1; let at = m.body + 8;
      for (let k = uint(m.body + 4, 4); k > 0 && at < m.end; k--) {
        const id = uint(at, big ? 4 : 2), its = own.get(id) ?? []; own.set(id, its); at += big ? 4 : 2;
        for (let n = b[at++]; n > 0 && at < m.end; n--, at += wide ? 2 : 1) { const i = wide ? uint(at, 2) & 0x7fff : b[at] & 0x7f; if (props[i - 1]) its.push(props[i - 1]); }
      }
    }
    const has = (id: number) => own.get(id) ?? [];
    /* an item's size and how it is turned and mirrored, in the order given; [x from x, x from y, y from x, y from y] */
    const shown = (mine: Box[]) => {
      let m = [1, 0, 0, 1], w = 0, h = 0, crop: Heif['crop'];
      /* where a point of the picture as turned so far is in the stored one (a crop may come after a turn) */
      let back = (x: number, y: number): [number, number] => [x, y];
      for (const p of mine) {
        const at = p.body;
        if (p.type === 'ispe') { w = uint(at + 4, 4); h = uint(at + 8, 4); }
      }
      for (const p of mine) {
        const at = p.body, part = (i: number) => v.getInt32(at + i * 4) / (uint(at + i * 4 + 4, 4) || NaN);
        if (p.type === 'clap' && p.end - at >= 32) {
          const cw = Math.round(part(0)), ch = Math.round(part(2)), x = Math.floor((w - cw) / 2 + part(4)), y = Math.floor((h - ch) / 2 + part(6));
          /* (one that reaches outside the picture is not followed) */
          if (cw > 0 && ch > 0 && x >= 0 && y >= 0 && x + cw <= w && y + ch <= h) { const was = back, [ax, ay] = was(x, y), [bx, by] = was(x + cw, y + ch); crop = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) }; back = (p, q) => was(p + x, q + y); w = cw; h = ch; }
        }
        if (p.type === 'irot') for (let k = b[at] & 3; k > 0; k--) { m = [m[2], m[3], -m[0], -m[1]]; const was = back, W = w; back = (x, y) => was(W - y, x); [w, h] = [h, w]; }
        if (p.type === 'imir') { const was = back, W = w, H = h, side = b[at] & 1; m = side ? [-m[0], -m[1], m[2], m[3]] : [m[0], m[1], -m[2], -m[3]]; back = side ? (x, y) => was(W - x, y) : (x, y) => was(x, H - y); }
      }
      return { w, h, crop, turn: Math.max(1, ['', '1,0,0,1', '-1,0,0,1', '-1,0,0,-1', '1,0,0,-1', '0,1,1,0', '0,-1,1,0', '0,-1,-1,0', '0,1,-1,0'].indexOf(m.map(x => x + 0).join())) };
    };
    const mine = has(main); Object.assign(out, shown(mine)); if (!out.crop) delete out.crop;
    for (const p of mine.some(x => x.type === 'colr') ? mine : [...mine, ...has(tile)]) if (p.type === 'colr') {
      const at = p.body, kind = word(at);
      if (kind === 'nclx') out.nclx = { primaries: uint(at + 4, 2), transfer: uint(at + 6, 2) };
      else if ((kind === 'prof' || kind === 'rICC') && p.end - at > 132) out.icc = b.subarray(at + 4, p.end);
    }
    out.smaller = refs.filter(r => r[0] === 'thmb' && r[2] === main && kinds.get(r[1]) === 'hvc1').map(r => ({ id: r[1], ...shown(has(r[1])) }))
      .filter(s => s.w && s.turn === out.turn && Math.abs((s.w * out.h) / (s.h * out.w) - 1) < 0.006).sort((x, y) => x.w - y.w).map(({ id, w, h }) => ({ id, w, h }));
    const parted = new Set(refs.flatMap(r => (r[0] === 'dimg' ? [r[2]] : r[0] === 'thmb' ? [r[1]] : []))), is = (id: number, what: RegExp) => has(id).some(p => p.type === 'auxC' && what.test(String.fromCharCode(...b.subarray(p.body + 4, Math.min(p.end, p.body + 80))))), alpha = (id: number) => is(id, /alpha|auxid:1\0/), gain = (id: number) => is(id, /gainmap/i) || kinds.get(id) === 'tmap';
    if ([...kinds.keys()].some(gain)) out.gain = true;
    out.others = [...kinds].filter(([id, t]) => id !== main && /^(hvc1|av01|avc1|vvc1|jpeg|grid|iden|iovl)$/.test(t) && !parted.has(id) && !alpha(id) && !gain(id)).length;
    const iloc = one('iloc'), idat = one('idat'), exifs = [...kinds].filter(([, t]) => t === 'Exif').map(([id]) => id), about = (id: number) => refs.filter(r => r[0] === 'cdsc' && r[1] === id);
    /* the main picture's own details; those that are said to be of another picture only when there are no others */
    const exifId = exifs.find(id => about(id).some(r => r[2] === main)) ?? exifs.find(id => !about(id).length) ?? (exifs.length === 1 ? exifs[0] : undefined);
    if (iloc && exifId !== undefined) {
      const ver = b[iloc.body], sizes = uint(iloc.body + 4, 2), so = sizes >> 12, sl = (sizes >> 8) & 15, sb = (sizes >> 4) & 15, si = ver ? sizes & 15 : 0, big = ver >= 2;
      let at = iloc.body + 6; const n = uint(at, big ? 4 : 2); at += big ? 4 : 2;
      for (let k = 0; k < n && at < iloc.end; k++) {
        const id = uint(at, big ? 4 : 2); at += big ? 4 : 2; const how = ver ? uint(at, 2) & 15 : 0, away = uint(at + (ver ? 2 : 0), 2); at += ver ? 4 : 2;
        const base = uint(at, sb); at += sb; const ext = uint(at, 2); at += 2;
        for (let e = 0; e < ext && at < iloc.end; e++) {
          at += si; const off = uint(at, so), len = uint(at + so, sl); at += so + sl;
          if (id !== exifId || out.exif || away || how > 1 || (how === 1 && !idat)) continue;
          /* (its first four bytes say where the TIFF block starts) */
          const from = base + off + (how === 1 ? idat!.body : 0), end = len ? from + len : b.length, tiff = from + 4 + (from + 4 <= b.length ? uint(from, 4) : 0);
          if (end <= b.length && tiff + 8 < end) out.exif = b.subarray(tiff, end);
        }
      }
    }
    return out;
  } catch { return null; }
}
