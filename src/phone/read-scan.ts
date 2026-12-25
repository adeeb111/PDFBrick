// After a scan is saved on a phone: its text is read in the background (offline, tools/optimize/ocr.ts) and put into the
// PDF as an invisible layer, so it can be searched and copied, and what it says about itself is offered as a name.
import { controller, renderer } from '../app/state';
import { SURE } from '../text/ocr-turn';
import { linesOf, scanFacts, type ScanFacts, type Word } from '../scan/facts';

export interface Reading { state: 'reading' | 'ready'; facts: ScanFacts; text: string; /** the card was closed, or its name used */ done?: boolean }
const read = new Map<string, Reading>(), heard = new Set<(docId: string) => void>();
export const readingOf = (docId: string) => read.get(docId);
export const onReading = (fn: (docId: string) => void) => { heard.add(fn); };
const tell = (id: string) => { for (const f of heard) f(id); };
export const closeReading = (docId: string) => { const r = read.get(docId); if (r) r.done = true; tell(docId); };
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let chain: Promise<unknown> = Promise.resolve();
/** The page is shown first: the reader and the page view share one engine. */
const AFTER = 1500;
/** Reads these documents one after another; each says when it is done. */
export function readScans(ids: string[]) {
  chain = chain.then(() => new Promise(r => setTimeout(r, AFTER)));
  for (const id of ids) { read.set(id, { state: 'reading', facts: {}, text: '' }); tell(id); chain = chain.then(() => one(id)).catch(() => { read.delete(id); tell(id); }); }
}
const sureness = (w: { s: string; c?: number }[]) => { let n = 0, sum = 0; for (const x of w) { n += x.s.length; sum += x.s.length * (x.c ?? 0); } return n ? sum / n : 0; };
const there = (id: string) => controller.list().some(d => d.id === id);
async function one(id: string) {
  const { recognise, addTextLayer } = await import('../tools/optimize/ocr'), { ownLangs } = await import('../tools/optimize/ocr-langs');
  /* (changed while it was read, a page turned or taken out: read again as it is now) */
  for (let go = 0; go < 3; go++) {
    if (!there(id)) { read.delete(id); return; }
    const rev = controller.current(id), all = rev.pageCount;
    /* (the scan is already one straight page: read whole. One that reads badly may lie on its side or be a photo, and is
       read again the slow way) */
    const found = await recognise(renderer, rev.bytes, ownLangs(), null, true, undefined, 40);
    const bad = Array.from({ length: all }, (_, i) => i).filter(i => { const w = found.get(i); return w && sureness(w) < SURE; });
    if (bad.length && there(id)) for (const [i, w] of await recognise(renderer, rev.bytes, ownLangs(), bad, true, undefined, 40, undefined, true)) if (sureness(w) > sureness(found.get(i) ?? [])) found.set(i, w);
    if (!there(id)) { read.delete(id); return; }
    if (controller.current(id).id !== rev.id || controller.isBusy(id)) { await new Promise(r => setTimeout(r, 600)); continue; }
    const pages = [...found].sort((a, b) => a[0] - b[0]).map(([, w]) => w as Word[]), first = !controller.canUndo(id);
    if (!pages.some(p => p.length)) { read.delete(id); tell(id); return; }
    await controller.apply(id, { kind: 'ocr', label: 'Read the text', run: (bytes, stop) => addTextLayer(bytes, found, stop) });
    /* (nothing on the page changed, so there is nothing to undo) */
    if (first && there(id)) controller.forgetOthers(id);
    const lines = pages.map(linesOf);
    read.set(id, { state: 'ready', facts: scanFacts(lines[0].length ? lines[0] : lines.flat(), localDay()), text: lines.map(p => p.map(l => l.text).join('\n')).join('\n\n') });
    tell(id); return;
  }
  read.delete(id); tell(id);
}
