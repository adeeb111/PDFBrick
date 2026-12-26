// The file that is open in PDFBrick, as the kind it is: a Word file for a document, PowerPoint for slides, else a PDF.
import { controller, shownName, state } from '../app/state';
import { flowFrame } from '../office/flow';
import { drawings } from '../draw/store';

export const isOpen = () => !!state.activeDoc;
export async function openFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const id = state.activeDoc; if (!id) return null;
  const base = shownName(controller.get(id)).replace(/\.[a-z0-9]{1,5}$/i, ''), pages = drawings.allPages(id);
  if (flowFrame(pages.get(0))) return { name: `${base}.docx`, bytes: await (await import('../office/saveas')).wordBytes(id) };
  if ((await (await import('../app/actions')).officeKindOf(id)) === 'pptx') return { name: `${base}.pptx`, bytes: (await (await import('../office/saveas')).pptBytes(id)).bytes };
  const bytes = await (await import('../app/sign')).shareBytes(id); return bytes && { name: `${base}.pdf`, bytes };
}
