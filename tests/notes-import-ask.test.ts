// @vitest-environment happy-dom
/* A notebook file opened while Ask this notebook is showing: the panel shows that notebook's sources, not the last one's. */
import { it, expect, vi, beforeAll } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
/* (the kit's worker is not here: its work is done in the test itself) */
vi.mock('../src/core/kit', async () => ({ kit: (await import('../kit/src/client')).makeKit() }));
import { muteAsk, setAiSwitch } from '../src/ai/switch';
import { openNotes, importNotebook, useBackend, closeNotes } from '../src/notes/notebook';
import { memoryBackend, newNotebook, packNotebook } from '../src/notes/store';

beforeAll(async () => { muteAsk(false); await setAiSwitch('ask'); await Promise.all([import('../src/agent/chat-ui'), import('../src/notes/askpanel')]); }, 30_000);
it('the Ask panel follows an imported notebook', async () => {
  useBackend(memoryBackend());
  const other = newNotebook('Other', 'Notes');
  other.sources = [{ id: 'ns1', name: 'Quote.pdf', kind: 'link', path: 'C:\\Docs\\Quote.pdf', size: 1, at: 1 }];
  const bytes = await packNotebook(other, async () => null);
  await openNotes();
  document.querySelector<HTMLElement>('.nb-askbtn')!.click();
  /* (Ask itself, as beside a PDF, with the notebook's sources in a bar at its top) */
  const bar = () => document.querySelector('.askpanel [data-bookbar]')?.textContent ?? '';
  await expect.poll(bar).toContain('Sources');
  expect(document.querySelector('.askpanel [data-model]')).not.toBeNull();
  expect(bar()).not.toContain('Quote.pdf');
  await importNotebook('Other.bricknote', bytes);
  await expect.poll(() => bar()).toContain('Quote.pdf');
  closeNotes();
  await expect.poll(() => document.querySelector('.askpanel.open')).toBeNull();
});

it('Ask gets the notebook\'s pages, the page shown as the open file, and puts an answer into the page', async () => {
  const b = memoryBackend(), nb = newNotebook('Trips', 'Notes'), [p] = nb.sections[0].pages;
  p.title = 'Lease'; p.html = '<p>The lease ends on 30 June 2027.</p>';
  nb.sources = [{ id: 'ns9', name: 'Quote.txt', kind: 'attach', fileId: 'nf9', size: 3, at: 1 }];
  await b.putFile('nf9', new Uint8Array([49, 50, 51])); await b.putBook(nb); useBackend(b);
  await openNotes(nb.id);
  document.querySelector<HTMLElement>('.nb-askbtn')!.click();
  await expect.poll(() => document.querySelector('.askpanel.open [data-bookbar]')?.textContent ?? '').toContain('Quote.txt');
  const { bookForAsk } = await import('../src/notes/askpanel'), { readCited } = await import('../src/notes/notebook');
  const { docs } = await bookForAsk.docs();
  expect(docs.find(d => d.path === `note:${p.id}`)).toMatchObject({ name: 'Lease', front: true });
  expect(await bookForAsk.here()!.text(0)).toContain('30 June 2027');
  expect([...await readCited('src:ns9/Quote.txt')]).toEqual([49, 50, 51]);
  await expect(readCited('src:other/x.pdf')).rejects.toThrow();
  const put = vi.fn(() => true); Object.assign(document, { execCommand: put });
  await bookForAsk.save('When does it end?', '30 June 2027', [{ path: `note:${p.id}`, name: 'Lease', where: 'Notes' }]);
  expect(String((put.mock.calls[0] as unknown[])[2])).toMatch(/When does it end\?[\s\S]*30 June 2027[\s\S]*Lease/);
  closeNotes();
});
