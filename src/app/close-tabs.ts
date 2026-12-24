// "Close the other tabs" and "Close all tabs", on right-click: one after another as their own × does, so each with
// unsaved work asks for itself. The first one kept open (Cancel) ends it.
import { controller } from './state';
import { sheetTabs } from './sheet-tabs';

const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const asking = () => !!document.querySelector('.dialog-wrap, dialog[open]');
export const tabCount = () => controller.list().length + sheetTabs().length;

export async function closeTabs(keep?: string): Promise<void> {
  for (const x of sheetTabs()) {
    if (x.id === keep) continue;
    document.querySelector<HTMLElement>(`.filetabs [data-close-sheet="${x.id}"]`)?.click();
    /* its own question may be up: as long as that takes; without one, a moment to save and go */
    for (let still = 0; x.el.isConnected && still < 40; still = asking() ? 0 : still + 1) await pause(50);
    if (x.el.isConnected) return;
  }
  const { closeDoc } = await import('./actions');
  for (const d of [...controller.list()]) {
    if (d.id === keep) continue;
    await closeDoc(d.id);
    if (controller.list().some(q => q.id === d.id)) return;
  }
}
