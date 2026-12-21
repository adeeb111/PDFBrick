// @vitest-environment happy-dom
// What something was made from (core/madefrom.ts): versions taken when it is made, and which sources changed since.
import { describe, it, expect, vi } from 'vitest';

const now = vi.hoisted(() => ({ files: new Map<string, number>(), docRev: 1 }));
vi.mock('../src/search/folders', () => ({ indexed: async () => [...now.files.entries()].map(([path, modified]) => ({ path, modified })) }));
vi.mock('../src/app/state', () => ({ controller: { list: () => [{ id: 'd1', name: 'Budget.pdf', cursor: 0, revisions: [{ id: now.docRev }] }] } }));
vi.mock('../src/project/project', () => ({ currentProject: () => ({ books: [{ id: 'b1', name: 'Costs', book: [{ cells: { A1: String(now.docRev) } }] }] }) }));

const M = await import('../src/core/madefrom');
const notes = new Map<string, number>([['p1', 100]]);
const noteLookup = async (k: string) => (k.startsWith('note:') ? (notes.has(k.slice(5)) ? String(notes.get(k.slice(5))) : null) : undefined);

describe('made from', () => {
  it('takes each source at its version now, and says which changed or went since', async () => {
    now.files.set('C:\\a\\Lease.pdf', 10); now.files.set('C:\\a\\Quote.pdf', 20); now.docRev = 1;
    const m = await M.madeNow([{ key: 'file:C:\\a\\Lease.pdf', name: 'Lease.pdf' }, { key: 'file:C:\\a\\Quote.pdf', name: 'Quote.pdf' }, { key: 'doc:d1', name: 'Budget.pdf' }, { key: 'book:b1', name: 'Costs' }, { key: 'note:p1', name: 'Plan' }, { key: 'file:C:\\nowhere.pdf', name: 'x' }], noteLookup);
    expect(m.from.map(o => o.name)).toEqual(['Lease.pdf', 'Quote.pdf', 'Budget.pdf', 'Costs', 'Plan']);
    expect(await M.staleness(m, noteLookup)).toEqual({ changed: [], gone: [] });
    now.files.set('C:\\a\\Lease.pdf', 11); now.files.delete('C:\\a\\Quote.pdf'); now.docRev = 2; notes.set('p1', 101);
    const s = await M.staleness(m, noteLookup);
    expect(s.changed.map(o => o.name)).toEqual(['Lease.pdf', 'Budget.pdf', 'Costs', 'Plan']);
    expect(s.gone.map(o => o.name)).toEqual(['Quote.pdf']);
    const ok = await M.checkedNow(m, noteLookup);
    expect((await M.staleness(ok, noteLookup)).changed).toEqual([]);
  });
  it('leaves alone kinds it does not know, and a record read back is checked', () => {
    expect(M.cleanMadeFrom({ at: 5, from: [{ key: 'file:x', name: 'x', ver: '1' }, { key: 1 }, 'nope'] })).toEqual({ at: 5, from: [{ key: 'file:x', name: 'x', ver: '1' }] });
    expect(M.cleanMadeFrom('x')).toBeNull();
    expect(M.fingerprint('a')).not.toBe(M.fingerprint('b'));
  });
});

describe('a notebook page keeps its answers\' sources', () => {
  it('in .bricknote files, and drops what is not shaped right', async () => {
    const { newNotebook, cleanNotebook } = await import('../src/notes/store');
    const nb = newNotebook('Lab', 'Notes');
    nb.sections[0].pages[0].made = [{ q: 'When does the lease end?', at: 1, from: [{ key: 'file:C:\\a\\Lease.pdf', name: 'Lease.pdf', ver: '10' }] }];
    const back = cleanNotebook(JSON.parse(JSON.stringify(nb)))!;
    expect(back.sections[0].pages[0].made).toEqual(nb.sections[0].pages[0].made);
    const bad = cleanNotebook({ sections: [{ name: 'A', pages: [{ html: '<p>x</p>', made: [{ q: 'x', from: 'no' }, 5] }] }] })!;
    expect(bad.sections[0].pages[0].made).toBeUndefined();
  });
});
