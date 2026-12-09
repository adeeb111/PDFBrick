// The indexed files Ask reads: Your files ▸ Folders, without the folders switched off in Ask's settings. Shared by Ask's
// panel and by the learner that reads them while the app is open.
import type { Doc } from './find';

export async function indexDocs(): Promise<Doc[]> {
  if (!('__TAURI_INTERNALS__' in window)) return [];
  const [{ indexed }, { askSettings }] = await Promise.all([import('../search/folders'), import('./ask-settings')]);
  /* (folders switched off in Ask's settings are not read here; the search box still has them) */
  const skip = new Set(askSettings().skip);
  return (await indexed()).filter(e => !skip.has(e.folder)).map(e => ({ path: e.path, name: e.name, modified: e.modified, units: e.units }));
}
