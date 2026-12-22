/** A font's own table of the letters its codes stand for (ToUnicode), read from its text. */
export function unicodeTable(src: string): Map<number, string> {
  const out = new Map<number, string>(), hex = (h: string) => parseInt(h, 16);
  const units = (h: string) => (h.slice(0, 400).match(/.{1,4}/g) ?? []).map(hex);
  /* (a font has at most 65,536 codes: a table that goes on past them many times over is made to hang) */
  let left = 400_000;
  for (const block of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { if (left-- <= 0) return out; out.set(hex(m[1]), String.fromCharCode(...units(m[2]))); }
  for (const block of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
    const a = hex(m[1]), b = hex(m[2]);
    if (m[3].startsWith('[')) { let k = 0; for (const d of m[3].matchAll(/<([0-9a-fA-F]*)>/g)) { if (left-- <= 0) return out; out.set(a + k++, String.fromCharCode(...units(d[1]))); } }
    /* (a range counts up in its last letter) */
    else { const u = units(m[3].slice(1, -1)); for (let c = a; c <= b && c - a < 65536 && left-- > 0; c++) out.set(c, String.fromCharCode(...u.slice(0, -1), ...(u.length ? [u[u.length - 1] + c - a] : []))); }
  }
  return out;
}
