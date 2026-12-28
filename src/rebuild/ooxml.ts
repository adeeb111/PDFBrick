// Shared bits for writing Word, PowerPoint and Excel files (Office Open XML).
import { zipSync, strToU8 } from 'fflate';

export const x = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  // characters XML 1.0 does not allow
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
/** Office's name for a spelling language. */
const LANGS: Record<string, string> = { en: 'en-US', fr: 'fr-FR', es: 'es-ES', ar: 'ar-SA', bn: 'bn-BD', de: 'de-DE', pt: 'pt-PT', it: 'it-IT', zh: 'zh-CN' };
export const wordLang = (l: string) => LANGS[l] ?? l;
/** The bytes of a picture kept as base64 text; null when the text is damaged (that picture alone is left out). */
export function fromBase64(s: string): Uint8Array | null {
  let bin: string; try { bin = atob(s); } catch { return null; }
  /* (a plain loop: Uint8Array.from with a function per byte is about 20 times slower on a large picture) */
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/** Bytes as text of one character each (Latin-1), a piece at a time: one spread of millions of arguments overflows
 *  the stack. */
export function binaryOf(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return s; }
export const toBase64 = (b: Uint8Array) => btoa(binaryOf(b));
/** Whether a paragraph's text reads right to left: mostly Arabic, Hebrew, Urdu or the like (as Rebuild orders a line). */
export const rtlText = (t: string) => { const r = (t.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g) ?? []).length, a = (t.match(/\p{L}/gu) ?? []).length; return r > 0 && r * 2 >= a; };
export const EMU = (pt: number) => Math.round(pt * 12700);
export const TW = (pt: number) => Math.round(pt * 20);
export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export function zip(files: Record<string, string | Uint8Array>): Uint8Array {
  const out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(files)) out[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(out, { level: 6 });
}

/** The original PDF, kept inside the Office file as a custom part (Office ignores it; PDFBrick can read it back). */
export const ORIGINAL_REL = 'urn:pdfbrick:original-pdf';

export function imageSize(b: Uint8Array): { w: number; h: number } {
  if (b[0] === 0x89 && b.length >= 24) { const dv = new DataView(b.buffer, b.byteOffset); return { w: dv.getUint32(16), h: dv.getUint32(20) }; }
  // JPEG: walk the segments to the frame header
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + len;
  }
  return { w: 100, h: 100 };
}

export const coreProps = (title: string) => `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(title)}</dc:title><dc:creator>PDFBrick</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`;
