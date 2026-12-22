// A file's pages as pictures (PDF, Word, Excel, PowerPoint), so that an AI app or a script can look at what it made:
// pdfbrick office pictures, and the AI door's page_pictures (mcp.rs). Drawn by PDFBrick itself, never by Office: how it
// looks in Office can differ in small things. Nothing is kept.
import { renderer } from '../app/state';
import { parsePages } from '../app/form';

type File = { name: string; bytes: Uint8Array };
export interface PagePicture { page: number; w: number; h: number; jpeg: Uint8Array }
/** The longer side of a picture, in pixels: 9 point text can still be read. */
const SIDE = 1280;

/** The pages asked for ('' for all), until `most` pages or `room` bytes are full; `next`: the page to go on from. In a deck
 *  a page is a slide, hidden ones too, so its number is the slide's. */
export async function pagePictures(f: File, asked: string, most = 500, room = Infinity): Promise<{ pages: number; pictures: PagePicture[]; next?: number; notes: string[] }> {
  let bytes = f.bytes; const notes: string[] = [];
  if (/\.(docx|xlsx|pptx)$/i.test(f.name)) { const made = await (await import('./own-pdf')).ownPdf(f.name, f.bytes, true); bytes = made.bytes; notes.push(...made.notes); }
  else if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw new Error(`${f.name}: a .pdf, .docx, .xlsx or .pptx file is needed`);
  else bytes = (await (await import('../app/cli')).opened(f, s => notes.push(s))).bytes;
  return renderer.withDoc(bytes, async (e, doc) => {
    const total = doc.pages.length, list = asked ? [...new Set(parsePages(asked, total))] : Array.from({ length: total }, (_, i) => i), pictures: PagePicture[] = []; let full = 0;
    if (!list.length) throw new Error(`there is no such page: it has ${total}`);
    for (const i of list) {
      if (pictures.length >= most) return { pages: total, pictures, next: i + 1, notes };
      const { width, height } = doc.pages[i].size, px = await renderer.pixels(e, doc, i, Math.min(4, SIDE / Math.max(width, height)));
      const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.82)); if (!blob) throw new Error(`page ${i + 1} could not be drawn`);
      if (pictures.length && full + blob.size > room) return { pages: total, pictures, next: i + 1, notes };
      full += blob.size; pictures.push({ page: i + 1, w: px.width, h: px.height, jpeg: new Uint8Array(await blob.arrayBuffer()) });
    }
    return { pages: total, pictures, notes };
  });
}
