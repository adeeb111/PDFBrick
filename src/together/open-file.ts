// The files open in PDFBrick, each as the kind it is: a Word file for a document, PowerPoint for slides, Excel for a
// workbook, else a PDF.
import { controller, shownName, state } from '../app/state';
import { sheetTabs } from '../app/sheet-tabs';
import { flowFrame } from '../office/flow';
import { drawings } from '../draw/store';

const kindOf = async (id: string) => (flowFrame(drawings.allPages(id).get(0)) ? 'docx' : (await (await import('../app/actions')).officeKindOf(id)) === 'pptx' ? 'pptx' : 'pdf');
const named = (id: string, kind: string) => `${shownName(controller.get(id)).replace(/\.[a-z0-9]{1,5}$/i, '')}.${kind}`;

/** The open files by name, the last one looked at first. */
export async function openList(): Promise<{ id: string; name: string }[]> {
  const docs = controller.list().map(d => d.id).sort((a, b) => Number(b === state.activeDoc) - Number(a === state.activeDoc)), out: { id: string; name: string }[] = [];
  for (const id of docs) out.push({ id, name: named(id, await kindOf(id)) });
  for (const x of sheetTabs()) if (x.file) out.push({ id: x.id, name: `${x.name().replace(/\.(xlsx|xlsm|csv|tsv)$/i, '')}.xlsx` });
  return out;
}
export async function openFile(id = state.activeDoc): Promise<{ name: string; bytes: Uint8Array } | null> {
  if (!id) return null;
  const sheet = sheetTabs().find(x => x.id === id); if (sheet) return sheet.file?.() ?? null;
  const kind = await kindOf(id), name = named(id, kind);
  if (kind === 'docx') return { name, bytes: await (await import('../office/saveas')).wordBytes(id) };
  if (kind === 'pptx') return { name, bytes: (await (await import('../office/saveas')).pptBytes(id)).bytes };
  const bytes = await (await import('../app/sign')).shareBytes(id); return bytes && { name, bytes };
}
