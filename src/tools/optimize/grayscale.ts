import type { ToolContext } from '../types';
import { requireDoc, baseName, untaggedNote, taggedNote } from '../organize/_shared';
import { PDFDocument, PDFName } from 'pdf-lib';
import { t } from '../../i18n/i18n';

/** A black-and-white copy for printing. Grayscale keeps the pages as they are (text, sharp lines, about the same size)
 *  and takes their colour away; the picture copy flattens every page into a picture, in colour. Either opens as a new
 *  file. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Grayscale or picture copy', [
    { k: 'select', id: 'col', label: 'Copy', value: 'gray', options: [['gray', 'Grayscale: text stays text, about the same size'], ['color', 'Pictures: every page flattened, in colour']] },
    { k: 'select', id: 'dpi', label: 'Picture quality', value: '150', options: [['100', 'Small file (100 dpi)'], ['150', 'Normal (150 dpi)'], ['300', 'Print quality (300 dpi)']] },
    { k: 'note', text: 'Pictures: text in the copy cannot be selected or searched, and the file is much larger. Comments and form fields keep their colour in the grayscale copy. The file open now is not changed.' },
  ], 'Make copy');
  if (!v) return;
  if (v.col === 'gray') {
    const { grayPages } = await import('../../core/gray');
    const doc = await PDFDocument.load(rev.bytes, { updateMetadata: false, ignoreEncryption: true });
    grayPages(doc);
    await ctx.openAsNew(`${baseName(ctx.docName())}-grayscale.pdf`, await doc.save({ useObjectStreams: true }));
    ctx.toast(t('Made a grayscale copy. It opened as a new tab.'));
    return;
  }
  const out = await PDFDocument.create(), scale = Number(v.dpi) / 72;
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (let i = 0; i < rev.pageCount; i++) {
      const px = await ctx.renderer.pixels(e, doc, i, scale), d = px.data;
      const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.putImageData(new ImageData(new Uint8ClampedArray(d), px.width, px.height), 0, 0);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.85));
      if (!blob) throw new Error(t('Page {n} is too large to turn into a picture at this resolution. Choose a lower one', { n: i + 1 }));
      const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const w = px.width / scale, h = px.height / scale;
      out.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
    }
  });
  const tagged = await carryOver(rev.bytes, out);
  await ctx.openAsNew(`${baseName(ctx.docName())}-pictures.pdf`, await out.save());
  ctx.toast(t('Made a picture copy. It opened as a new tab.') + (tagged === null ? await untaggedNote(rev.bytes) : taggedNote(tagged)));
}

/** One picture per page, in the same order: the bookmarks and page labels still fit, and the copy keeps the file's
 *  properties, language and XMP metadata. Says whether the file is tagged (null when it could not be read), so the
 *  file is not read again for that. */
export async function carryOver(bytes: Uint8Array, out: PDFDocument): Promise<boolean | null> {
  const { readOutline, writeOutline, readLabels, writeLabels } = await import('../../core/carry');
  try {
    const src = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }), labels = readLabels(src);
    writeOutline(out, readOutline(src));
    if (labels) writeLabels(out, labels);
    (await import('../../core/ops')).copyInfo(src, out);
    return src.catalog.has(PDFName.of('StructTreeRoot'));
  } catch { return null; /* a file pdf-lib cannot read: the copy has no bookmarks, as before */ }
}
