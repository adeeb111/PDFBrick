import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
/* every place the secret can be read back: raw bytes, every stream inflated, UTF-16BE and hex forms */
export async function recover(out: Uint8Array, secret: string) {
  const hits: string[] = [];
  const raw = Buffer.from(out).toString('latin1');
  const u16 = Buffer.from(secret, 'utf16le').swap16().toString('latin1');
  const hx = Buffer.from(secret, 'latin1').toString('hex');
  if (raw.includes(secret)) hits.push('raw');
  if (raw.includes(u16)) hits.push('raw-utf16');
  if (raw.toLowerCase().includes(hx)) hits.push('raw-hex');
  const d = await PDFDocument.load(out, { updateMetadata: false });
  for (const [ref, o] of d.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue;
    let b: Uint8Array; try { b = decodePDFRawStream(o).decode(); } catch { continue; }
    const s = Buffer.from(b).toString('latin1');
    if (s.includes(secret) || s.includes(u16) || s.toLowerCase().includes(hx)) hits.push(`stream ${ref}`);
  }
  /* zlib streams anywhere in the raw bytes, also those pdf-lib does not see (old revisions) */
  for (let i = raw.indexOf('stream'); i >= 0; i = raw.indexOf('stream', i + 6)) {
    let j = i + 6; if (raw[j] === '\r') j++; if (raw[j] === '\n') j++;
    try { const s = inflateSync(Buffer.from(out.subarray(j, j + 200000)), { finishFlush: 2 }).toString('latin1'); if (s.includes(secret)) hits.push(`zlib@${j}`); } catch { /* not zlib */ }
  }
  return [...new Set(hits)];
}

