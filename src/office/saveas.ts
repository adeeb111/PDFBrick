// Save as: PDF, Word, PowerPoint or Excel from whatever is open. Documents and presentations
// made in PDFBrick export natively (fully editable); other PDFs go through Rebuild.
import { state, controller, renderer } from '../app/state';
import { toast } from '../app/dom';
import { keepFile } from '../app/native';
import { drawings } from '../draw/store';
import { withoutArt } from '../draw/pdf';
import { flowFrame, flowSize } from './flow';
import { isEmpty } from '../draw/model';
import { t, tn } from '../i18n/i18n';

/** Says where a file went: the path picked in the desktop app, or the downloads in a browser (`browser`). False when
 *  the person cancelled the Save as. */
function said(where: string | null, browser: string, extra: string[] = []): boolean {
  if (!where) return false;
  toast([where === 'download' ? browser : t('Saved to {path}.', { path: where }), ...extra].join(' '), extra.length ? 'bad' : undefined);
  return true;
}

const base = () => controller.get(state.activeDoc!).name.replace(/\.[^.]+$/, '');

export async function saveAs(kind: 'pdf' | 'word' | 'ppt' | 'excel') {
  const id = state.activeDoc;
  if (!id) { toast(t('Open or make something first.')); return; }
  const { saveActive, runTool } = await import('../app/actions');
  const pages = drawings.allPages(id), flow = flowFrame(pages.get(0));
  if (kind === 'pdf') return void saveActive(true);
  if (kind === 'word' || kind === 'ppt') { const { okToSave } = await import('./losses'); if (!(await okToSave(id, controller.get(id).name))) return; }
  if (kind === 'word') {
    if (!flow) return void runTool('pdf-to-word');
    const { htmlToDocx, picturesForWord } = await import('./docx-io');
    const [w, h] = flowSize(flow.flow);
    said(await keepFile(`${base()}.docx`, htmlToDocx(await picturesForWord(flow.html), { w, h, margin: flow.flow!.margin, numbers: flow.flow!.numbers }, base()), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), t('Word file saved to your downloads.'));
    return;
  }
  if (kind === 'ppt') {
    const hasArt = [...pages.values()].some(p => !isEmpty(p));
    if (!hasArt || flow) return void runTool('pdf-to-ppt');
    const { slidesToPptx, picturesToPng } = await import('./pptx-io');
    const rev = controller.current(id), n = rev.pageCount;
    // the PDF page itself (when it has content) becomes the slide's background picture
    const bytes = await withoutArt(rev.bytes);
    const out = await renderer.withDoc(bytes, async (e, doc) => {
      const bgs: (Uint8Array | null)[] = [];
      for (let i = 0; i < n; i++) {
        const px = await renderer.pixels(e, doc, i, 0.25);
        let ink = 0; for (let k = 0; k < px.data.length; k += 4) if (px.data[k] < 250 || px.data[k + 1] < 250 || px.data[k + 2] < 250) ink++;
        if (ink < 4) { bgs.push(null); continue; }
        const big = await renderer.pixels(e, doc, i, 2);
        const c = new OffscreenCanvas(big.width, big.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(big.data), big.width, big.height), 0, 0);
        bgs.push(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer()));
      }
      return bgs;
    });
    const sizes = renderer.get(id)?.doc.pages.map(p => p.size) ?? [], sz = sizes[0] ?? { width: 960, height: 540 };
    // copies, so the pictures PowerPoint cannot take (GIF, WebP and others) are made PNG without changing the slides
    const slides = Array.from({ length: n }, (_, i) => structuredClone(drawings.page(id, i)));
    const lost = await picturesToPng(slides, new Map());
    const where = await keepFile(`${base()}.pptx`, slidesToPptx(slides, { w: sz.width, h: sz.height }, base(), out), 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    // PowerPoint has one slide size for the whole file: slides of another size are said, never resized quietly
    const odd = sizes.filter(s => Math.abs(s.width - sz.width) > 1 || Math.abs(s.height - sz.height) > 1).length;
    const notes = [odd ? tn(odd, '{n} slide has a different size from the first; PowerPoint uses one size for all, so it is shown at the first slide\'s size.', '{n} slides have a different size from the first; PowerPoint uses one size for all, so they are shown at the first slide\'s size.') : '', lost ? tn(lost, '{n} picture could not be read and was left out.', '{n} pictures could not be read and were left out.') : ''].filter(Boolean);
    said(where, t('PowerPoint file saved to your downloads.'), notes);
    return;
  }
  if (flow) {
    // tables in the document → one sheet each
    const d = new DOMParser().parseFromString(`<body>${flow.html}</body>`, 'text/html');
    const { buildXlsx, tableRows } = await import('../rebuild/xlsx');
    const sheets = [...d.querySelectorAll('table')].map((tb, i) => ({ name: `Table ${i + 1}`, rows: tableRows(tb) }));
    if (!sheets.length) { toast(t('This document has no tables to put in Excel.')); return; }
    said(await keepFile(`${base()}.xlsx`, buildXlsx(sheets, base()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), tn(sheets.length, 'Excel file saved with {n} sheet.', 'Excel file saved with {n} sheets.'));
    return;
  }
  void runTool('pdf-to-excel');
}
