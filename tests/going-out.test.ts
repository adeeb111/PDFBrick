// @vitest-environment happy-dom
/* Saving is not a way round what a PDF's author does not allow: the limits are in the file that is written, a rights
   server's document leaves protected, and any other goes out byte for byte. */
import { it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
vi.mock('../src/app/state', () => ({ renderer: nodeRenderer() }));
vi.mock('../src/app/rights-window', () => ({ forSaving: async () => new Uint8Array([7]) }));
import { goingOut, plainAllowed } from '../src/app/going-out';
import { FULL, rightsFromP, setRights, type What } from '../src/core/rights';
import { pdfRights } from '../src/core/pdf-rights';

const plain = async () => { const d = await PDFDocument.create(); d.addPage([200, 300]); return d.save(); };
it('writes the same limits into the file', async () => {
  const pdf = await plain(), all: What[] = ['print', 'copy', 'edit', 'annotate', 'fill', 'assemble'];
  for (const yes of [['print', 'fill'], [], ['copy', 'assemble'], ['annotate', 'fill']] as What[][]) {
    setRights('d', { ...FULL, source: 'pdf', ...Object.fromEntries(all.map(w => [w, yes.includes(w)])) }); expect(plainAllowed('d')).toBe(false);
    const out = await goingOut('d', pdf), r = await pdfRights(out); expect(all.filter(w => r[w])).toEqual(yes);
    /* (it still opens without a password) */
    expect(await (nodeRenderer() as { withDoc<T>(b: Uint8Array, f: (e: never, d: { pages: unknown[] }) => Promise<T>): Promise<T> }).withDoc(out, async (_e, d) => d.pages.length)).toBe(1);
  }
}, 60_000);
it('leaves a free file alone and never writes a server document plainly', async () => {
  const pdf = await plain(); expect(await goingOut('none', pdf)).toBe(pdf); setRights('full', rightsFromP(-1)); expect(await goingOut('full', pdf)).toBe(pdf); expect(plainAllowed('full')).toBe(true);
  setRights('s', { ...FULL, source: 'server' }); expect(await goingOut('s', pdf)).toEqual(new Uint8Array([7])); expect(plainAllowed('s')).toBe(false);
}, 60_000);
