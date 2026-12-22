// @vitest-environment happy-dom
/* A notebook file opened while Ask this notebook is showing: the panel shows that notebook's sources, not the last one's. */
import { it, expect } from 'vitest';
import { openNotes, importNotebook, useBackend, closeNotes } from '../src/notes/notebook';
import { memoryBackend, newNotebook, packNotebook } from '../src/notes/store';

it('the Ask panel follows an imported notebook', async () => {
  useBackend(memoryBackend());
  const other = newNotebook('Other', 'Notes');
  other.sources = [{ id: 'ns1', name: 'Quote.pdf', kind: 'link', path: 'C:\\Docs\\Quote.pdf', size: 1, at: 1 }];
  const bytes = await packNotebook(other, async () => null);
  await openNotes();
  document.querySelector<HTMLElement>('.nb-askbtn')!.click();
  await expect.poll(() => document.querySelector('.nb-srcs')?.textContent).toBeTruthy();
  expect(document.querySelector('.nb-srcs')!.textContent).not.toContain('Quote.pdf');
  await importNotebook('Other.bricknote', bytes);
  await expect.poll(() => document.querySelector('.nb-srcs')!.textContent).toContain('Quote.pdf');
  closeNotes();
});
