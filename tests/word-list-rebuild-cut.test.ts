// A word list rebuild (compact) the app closed half way through: at the next start it is made again whole, so every
// file is found and none is counted twice (its batches already written are not kept beside the new ones).
import { describe, it, expect, vi } from 'vitest';
import { idbSeed } from './fake-idb';

const entry = (path: string, text: string) => ({ path, name: path.split('/').pop()!, folder: 'F', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] });

describe('a rebuild cut short', () => {
  it('is made again whole at the next start', async () => {
    let S = await import('../src/search/store');
    const { terms } = await import('../src/search/terms');
    const rent = terms('rent')[0];
    await S.save(entry('F/rent.txt', 'The monthly rent is due'));
    await S.save(entry('F/lease.txt', 'rent of the lease'));
    await S.save(entry('F/garden.txt', 'Tomatoes and basil'));
    await S.flushWords();
    expect((await S.counts([rent])).get(rent)).toBe(2);
    /* the app closes while compact is writing the list again: the batches stay, marked as a rebuild under way */
    const { idbRows } = await import('./fake-idb');
    const m = idbRows('pdfbrick-index', 'meta').get('m') as Record<string, unknown>;
    idbSeed('pdfbrick-index', 'meta', 'm', { ...m, below: 1, rebuild: true }, undefined, 3);
    vi.resetModules();
    S = await import('../src/search/store');
    expect((await S.counts([rent])).get(rent)).toBe(2);
    expect((await S.filesWith([[terms('basil')[0]]])).map(h => h.l.path)).toEqual(['F/garden.txt']);
    expect((idbRows('pdfbrick-index', 'meta').get('m') as { rebuild?: boolean }).rebuild).toBe(false);
  });
});
