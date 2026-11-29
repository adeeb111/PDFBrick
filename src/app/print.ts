// Print (Ctrl+P, the Print button): the open file as the printer will get it. Unsaved drawings and text boxes are put
// into the PDF first (as Save does), each page is drawn by PDFium at print resolution into a print-only layer, and the
// system print dialog opens. Drawing the pages ourselves means it prints the same in the browser and the desktop app,
// whatever PDF viewer the system has.
import { state, controller, renderer } from './state';
import { drawings } from '../draw/store';
import { toast } from './dom';

let busy = false;

export async function printActive() {
  const id = state.activeDoc;
  if (!id) { toast('Open a file to print it.'); return; }
  if (busy) return;
  busy = true;
  const urls: string[] = [];
  try {
    if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
    let bytes = controller.current(id).bytes;
    // a page colour (Page colour in the Next strip) prints, unless white pages are wanted to save ink
    const pc = await import('../core/page-color');
    const { PDFDocument } = await import('pdf-lib');
    if (pc.hasPageColor(await PDFDocument.load(bytes, { updateMetadata: false }))) {
      const { askForm } = await import('./form');
      const v = await askForm('Print', [{ k: 'select', id: 'bg', label: 'Page colour', value: 'keep', options: [['keep', 'Print it as shown'], ['white', 'White pages (saves ink)']] }], 'Print');
      if (!v) return;
      if (v.bg === 'white') bytes = await pc.withPageColor(bytes, null);
    }
    const count = controller.current(id).pageCount;
    if (count > 20) toast(`Getting ${count} pages ready to print…`);
    // about 150 dpi; larger files a little less, so a long report does not run out of memory
    const scale = count > 150 ? 1.25 : count > 60 ? 1.6 : 2.1;
    const sizes: { w: number; h: number }[] = [];
    await renderer.withDoc(bytes, async (e, doc) => {
      for (const page of doc.pages) {
        const blob = await e.renderPage(doc, page, { scaleFactor: scale, withAnnotations: true }).toPromise();
        urls.push(URL.createObjectURL(blob as Blob));
        sizes.push({ w: page.size.width, h: page.size.height });
      }
    });
    document.querySelector('.printroot')?.remove();
    const root = document.createElement('div');
    root.className = 'printroot';
    root.setAttribute('aria-hidden', 'true');
    // the first page decides the sheet's orientation; other pages fit inside it
    const land = sizes[0] && sizes[0].w > sizes[0].h;
    root.innerHTML = `<style>@page { size: ${land ? 'landscape' : 'portrait'}; margin: 0; }</style>${urls.map(u => `<div class="printpage"><img src="${u}" alt=""></div>`).join('')}`;
    document.body.append(root);
    await Promise.all([...root.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    const done = () => { root.remove(); urls.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    // some webviews never send afterprint; clean up once the dialog has had time to take the pages
    setTimeout(() => { if (root.isConnected) done(); }, 60_000);
  } catch (e) {
    urls.forEach(u => URL.revokeObjectURL(u));
    toast(`Could not print: ${String((e as Error).message ?? e)}`, 'bad');
  } finally { busy = false; }
}
