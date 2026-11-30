import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';

const PAPER: Record<string, [number, number] | null> = { fit: null, a4: [595.28, 841.89], letter: [612, 792] };

/** PNG and JPEG go in as they are; other formats (HEIC excepted) are converted in the browser first. */
export async function toEmbeddable(name: string, bytes: Uint8Array): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array }> {
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return { kind: 'jpg', bytes };
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { kind: 'png', bytes };
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer]));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
    return { kind: 'jpg', bytes: new Uint8Array(await blob!.arrayBuffer()) };
  } catch { throw new Error(`${name} could not be read as a picture.`); }
  finally { URL.revokeObjectURL(url); }
}

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('image/*,.webp,.bmp,.gif,.tif,.tiff', true);
  if (!files.length) return;
  const v = await ctx.form(`Images to PDF (${files.length})`, [
    { k: 'select', id: 'paper', label: 'Page size', value: 'fit', options: [['fit', 'Same as each picture'], ['a4', 'A4'], ['letter', 'Letter']] },
    { k: 'select', id: 'orient', label: 'Orientation', value: 'auto', options: [['auto', 'Turn to fit each picture'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { k: 'note', text: 'Orientation applies to A4 and Letter pages; with "Same as each picture" each page takes the picture\'s own shape. iPhone HEIC photos: export them as JPEG first.' },
    { k: 'number', id: 'margin', label: 'Margin', value: 0, min: 0, max: 100, unit: 'pt' },
    { k: 'check', id: 'sort', label: 'Sort by file name', value: true },
  ], 'Make PDF');
  if (!v) return;
  if (v.sort) files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const doc = await PDFDocument.create();
  const bad: string[] = [];
  for (const f of files) {
    // one picture that cannot be read is skipped and named, the rest still make the PDF
    let e: Awaited<ReturnType<typeof toEmbeddable>>;
    try { e = await toEmbeddable(f.name, f.bytes); } catch { bad.push(f.name); continue; }
    const img = e.kind === 'png' ? await doc.embedPng(e.bytes) : await doc.embedJpg(e.bytes);
    const m = Number(v.margin), paper = PAPER[String(v.paper)];
    let W = img.width * 0.75 + 2 * m, H = img.height * 0.75 + 2 * m;
    if (paper) {
      [W, H] = paper;
      const land = v.orient === 'landscape' || (v.orient === 'auto' && img.width > img.height);
      if (land) [W, H] = [H, W];
    }
    const k = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height), w = img.width * k, h = img.height * k;
    doc.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  }
  if (!doc.getPageCount()) { ctx.toast(`None of the pictures could be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}.`, 'bad'); return; }
  await ctx.openAsNew(files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Images.pdf', await doc.save());
  ctx.toast(`Made a ${doc.getPageCount()}-page PDF. It opened as a new tab.${bad.length ? ` Skipped, could not be read: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}.` : ''}`, bad.length ? 'bad' : undefined);
}
