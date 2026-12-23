// Ask reads the files open in the app's other tabs: with an invoice open in a tab behind the lease, "What is the total
// on the Maple Plumbing invoice?" is answered from the invoice, not with "Not in your files" (tester 2026-12-14). The
// tab in front is Ask's open file and is not handed over twice; a closed tab is let go.
import { describe, expect, it } from 'vitest';
import { allTabDocs, tabDocs, tabOf, type Tab } from '../src/agent/open-tabs';
import { createEngine } from '../src/mindbot/engine';
import { remoteFrom, askFrom } from '../src/mindbot/remote';
import type { Sources } from '../src/agent/chat';

/* (the tester's invoice, as its PDF's text) */
const INVOICE = 'INVOICE 7731\nMaple Plumbing Ltd.\nBilled to: Quillon Garden Club\nDate: 2026-10-03\nReplace kitchen faucet ........ 310.00\nLabour 2 hours ................ 172.50\nTotal due: 482.50 CAD\nPay by 2026-11-03';
const LEASE = 'Apartment Lease Summary\nMonthly rent: 1,650.00\nPets: one cat allowed';
const bytes = (s: string) => new TextEncoder().encode(s);
const tabs: Tab[] = [{ id: 'lease', name: 'lease.pdf', rev: 1, bytes: bytes(LEASE) }, { id: 'inv', name: 'invoice.pdf', rev: 1, bytes: bytes(INVOICE) }];
const words = async (t: Tab) => [{ where: 'Page 1', page: 1, text: new TextDecoder().decode(t.bytes) }];

describe('Ask and the other open tabs', () => {
  it('hands over the tabs behind, not the one in front', async () => {
    const got = await tabDocs(tabs, 'lease', words);
    expect(got.map(d => d.name)).toEqual(['invoice.pdf']);
    expect(tabOf(got[0].path)).toBe('inv');
    /* at the start screen no tab is in front: every tab is handed over */
    expect((await tabDocs(tabs, null, words)).map(d => d.name)).toEqual(['lease.pdf', 'invoice.pdf']);
  });

  it('reads a tab once for each version, and lets a closed one go', async () => {
    let reads = 0;
    const counted = async (t: Tab) => { reads++; return words(t); };
    const v2 = tabs.map(t => ({ ...t, rev: 2 }));
    await tabDocs(v2, 'lease', counted);
    await tabDocs(v2, 'lease', counted);
    expect(reads).toBe(1);
    await tabDocs([v2[0]], 'lease', counted);
    await tabDocs(v2, 'lease', counted);
    expect(reads).toBe(2);
  });

  it('a long book open alone is not read whole before an answer, and one behind is not waited for', async () => {
    let reads = 0;
    expect(await allTabDocs([tabs[0]], 'lease', async t => { reads++; return words(t); })).toEqual([]);
    expect(reads).toBe(0);
    const v3 = tabs.map(t => ({ ...t, rev: 3 }));
    let done = () => {};
    const slow = (t: Tab) => (reads++, t.id === 'inv' ? words(t) : new Promise<Awaited<ReturnType<typeof words>>>(r => { done = () => void words(t).then(r); }));
    expect((await tabDocs(v3, null, slow, 50)).map(d => d.name)).toEqual(['invoice.pdf']);
    done();
    expect((await tabDocs(v3, null, slow, 50)).map(d => d.name)).toEqual(['lease.pdf', 'invoice.pdf']);
    expect(reads).toBe(2);
  });

  it('a question about the invoice in the tab behind is answered from it', async () => {
    const src: Sources = { docs: async () => tabDocs(tabs, 'lease', words), attached: [], model: false };
    const e = createEngine(remoteFrom(src));
    const { reply } = await e.respond(askFrom('What is the total on the Maple Plumbing invoice?', src));
    const r = JSON.stringify(reply);
    expect(r).toContain('482.50');
    expect(r).toContain('tab:inv');
  });
});
