// An AVIF that is sound but not put together the way the decoder insists on (older programs' files): the box that says
// what is in the file is written again at its end. A crop is left out (photo.ts cuts the picture itself), how many bits a
// colour has is added where it is missing, and one list of properties is made of several. The pictures stay as they are.

interface Box { type: string; from: number; body: number; end: number }

export function tidyAvif(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  const boxes = (at: number, end: number): Box[] => {
    const out: Box[] = [];
    while (at + 8 <= end) { const l = v.getUint32(at), to = l === 0 ? end : l === 1 && at + 16 <= end ? at + Number(v.getBigUint64(at + 8)) : at + l, body = at + (l === 1 ? 16 : 8); if (to < body || to > end) break; out.push({ type: word(at + 4), from: at, body, end: to }); at = to; }
    return out;
  };
  const join = (p: Uint8Array[]) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of p) { out.set(x, o); o += x.length; } return out; };
  const box = (type: string, ...p: Uint8Array[]) => { const all = join([new Uint8Array(8), ...p]); new DataView(all.buffer).setUint32(0, all.length); for (let i = 0; i < 4; i++) all[4 + i] = type.charCodeAt(i); return all; };
  const top = boxes(0, b.length), meta = top.find(x => x.type === 'meta'), inside = meta ? boxes(meta.body + 4, meta.end) : [], iprp = inside.find(x => x.type === 'iprp'), parts = iprp ? boxes(iprp.body, iprp.end) : [], ipco = parts.find(x => x.type === 'ipco');
  if (!meta || !iprp || !ipco) return null;
  const props = boxes(ipco.body, ipco.end), kept = props.map(p => b.subarray(p.from, p.end)), items = new Map<number, { i: number; must: boolean }[]>();
  for (const m of parts) if (m.type === 'ipma') {
    const big = b[m.body] >= 1, wide = b[m.body + 3] & 1; let at = m.body + 8;
    for (let k = v.getUint32(m.body + 4); k > 0 && at + 3 < m.end; k--) {
      const id = big ? v.getUint32(at) : v.getUint16(at), its = items.get(id) ?? []; items.set(id, its); at += big ? 4 : 2;
      for (let n = b[at++]; n > 0 && at < m.end; n--, at += wide ? 2 : 1) { const i = (wide ? v.getUint16(at) & 0x7fff : b[at] & 0x7f) - 1; if (props[i] && props[i].type !== 'clap' && !its.some(x => x.i === i)) its.push({ i, must: b[at] >= 128 }); }
    }
  }
  const depths = props.find(p => p.type === 'av1C');
  for (const its of items.values()) {
    if (!its.length || its.some(x => props[x.i]?.type === 'pixi')) continue;
    const said = b[(props[its.find(x => props[x.i]?.type === 'av1C')?.i ?? -1] ?? depths)?.body! + 2], bits = said & 0x40 ? (said & 0x20 ? 12 : 10) : 8, n = said & 0x10 ? 1 : 3;
    if (said === undefined) continue; kept.push(box('pixi', Uint8Array.of(0, 0, 0, 0, n, ...Array<number>(n).fill(bits)))); its.push({ i: kept.length - 1, must: false });
  }
  const ids = [...items].filter(([, its]) => its.length).sort((x, y) => x[0] - y[0]), list: number[] = [1, 0, 0, 1, ids.length >>> 24, (ids.length >> 16) & 255, (ids.length >> 8) & 255, ids.length & 255];
  /* (more than the list can count) */
  if (kept.length > 0x7fff || ids.some(([, its]) => its.length > 255)) return null;
  for (const [id, its] of ids) { list.push(id >>> 24, (id >> 16) & 255, (id >> 8) & 255, id & 255, its.length); for (const x of its) list.push((x.must ? 128 : 0) | ((x.i + 1) >> 8), (x.i + 1) & 255); }
  const made = box('iprp', box('ipco', ...kept), box('ipma', Uint8Array.from(list)));
  const now = box('meta', b.subarray(meta.body, meta.body + 4), ...inside.map(x => (x === iprp ? made : box(x.type, b.subarray(x.body, x.end)))));
  /* (the old box stays where it was, as empty room: the pictures are found by their place in the file) */
  const out = join([b.subarray(0, top[top.length - 1].end), now]), o = new DataView(out.buffer), last = top[top.length - 1];
  if (v.getUint32(last.from) === 0) o.setUint32(last.from, last.end - last.from);
  out.set([102, 114, 101, 101], meta.from + 4); return out;
}
