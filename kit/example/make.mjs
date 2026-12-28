// Small files for the example and the check, made here byte by byte: a PDF with words, and a PNG.
import { deflateSync } from 'node:zlib';

/** (Node's own crc32 came with 22.2: the kit has to run on 22.0 too) */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = b => { let c = -1; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** A PDF with these pages, each a list of lines. */
export function pdf(pages) {
  const parts = [], at = [], enc = s => Buffer.from(s, 'latin1'), kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  const add = (n, body) => { at[n] = parts.reduce((k, p) => k + p.length, 0); parts.push(enc(`${n} 0 obj\n${body}\nendobj\n`)); };
  parts.push(enc('%PDF-1.7\n')); add(1, '<</Type/Catalog/Pages 2 0 R>>'); add(2, `<</Type/Pages/Kids[${kids}]/Count ${pages.length}>>`); add(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  pages.forEach((lines, i) => {
    const s = `BT /F1 14 Tf 60 780 Td 20 TL ${lines.map(l => `(${l.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
    add(4 + i * 2, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`); add(5 + i * 2, `<</Length ${s.length}>>\nstream\n${s}\nendstream`);
  });
  const n = at.length, start = parts.reduce((k, p) => k + p.length, 0);
  parts.push(enc(`xref\n0 ${n}\n0000000000 65535 f \n${at.slice(1).map(a => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${n}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`));
  return new Uint8Array(Buffer.concat(parts));
}

/** A PNG: left half red, right half blue. */
export function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w * 3 + 1) + 1 + x * 3 + (x < w / 2 ? 0 : 2)] = 255;
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(d.length); crc.writeUInt32BE(crc32(b)); return Buffer.concat([len, b, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
