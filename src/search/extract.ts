// Text out of files for folder search, with where each piece is (page, slide, cell or line).
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';

export interface Unit { where: string; page?: number; text: string }
const MAX_TEXT = 2_000_000;
// a file in a searched folder may be anyone's: the parts read are unpacked only when their declared size is sane, so a
// small Office file that claims gigabytes is skipped instead of filling memory while the index is built
const MB = 1024 * 1024;
const unzipParts = (bytes: Uint8Array, want: (name: string) => boolean) => safeUnzip(bytes, { want, maxEntry: 64 * MB, maxTotal: 256 * MB, maxFiles: 5000 });

const xmlText = (xml: string) => xml.replace(/<a:br\/>|<w:br\/>|<\/w:p>|<\/a:p>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function textUnits(name: string, bytes: Uint8Array): Unit[] {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  let total = 0;
  const keep = (u: Unit) => { if (total > MAX_TEXT || !u.text.trim()) return false; total += u.text.length; return true; };
  if (ext === 'docx') {
    const z = unzipParts(bytes, n => n === 'word/document.xml');
    const paras = xmlText(strFromU8(z['word/document.xml'] ?? new Uint8Array())).split('\n');
    return paras.map((t, i) => ({ where: `Paragraph ${i + 1}`, text: t })).filter(keep);
  }
  if (ext === 'pptx') {
    const z = unzipParts(bytes, n => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    return Object.keys(z).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
      .map(k => { const n = Number(k.match(/slide(\d+)/)![1]); return { where: `Slide ${n}`, page: n, text: xmlText(strFromU8(z[k])).replace(/\n+/g, ' ') }; }).filter(keep);
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const z = unzipParts(bytes, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const shared = [...strFromU8(z['xl/sharedStrings.xml'] ?? new Uint8Array()).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText(m[1]));
    const names = [...strFromU8(z['xl/workbook.xml'] ?? new Uint8Array()).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => xmlText(m[1]));
    const out: Unit[] = [];
    for (const k of Object.keys(z).filter(k => k.includes('worksheets')).sort()) {
      const sheet = names[Number(k.match(/sheet(\d+)/)![1]) - 1] ?? 'Sheet';
      for (const c of strFromU8(z[k]).matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? '')?.[1] ?? /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] ?? '')?.[1];
        if (v == null) continue;
        const text = /t="s"/.test(c[2]) ? shared[Number(v)] ?? '' : xmlText(v);
        const u = { where: `${sheet} · ${c[1]}`, text };
        if (keep(u)) out.push(u);
      }
    }
    return out;
  }
  // plain text formats
  return new TextDecoder().decode(bytes.subarray(0, MAX_TEXT)).split(/\r?\n/).map((t, i) => ({ where: `Line ${i + 1}`, text: t })).filter(keep);
}
