// @vitest-environment happy-dom
// Round-3 backlog: the Ask panel (src/agent/chat-ui.ts) for screen readers and keyboards, and which workbook it asks.
import { it, expect, vi, describe, afterAll } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: vi.fn() }));
const S = await import('../src/ai/switch');
/* these test Ask itself, so Ask is brought back from muted */
S.muteAsk(false);
const C = await import('../src/agent/chat-ui');
const { booksInOrder, readBook } = await import('../src/agent/book-ask');

const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
/* (the panel loads its talk and MindBot's client in the background: done before the file ends, or they load after) */
afterAll(async () => { await import('../src/agent/talk'); await import('../src/mindbot/client'); await wait(200); });
const book = (name: string, text: string, path = `C:/f/${name}`) => ({ name, path, sheets: readBook(name, new TextEncoder().encode(text)) });

describe('the panel', () => {
  it('the log is not a live region; the newest reply is said once in a status (H7-4)', async () => {
    await S.setAiSwitch('ask'); C.openChat(); await wait();
    const panel = document.querySelector('aside')!;
    expect(panel.querySelector('.chatlog')!.hasAttribute('aria-live')).toBe(false);
    expect(panel.querySelector('[data-said]')!.getAttribute('role')).toBe('status');
  });
  it('the model menu moves with the arrow keys, Home and End (H7-3)', async () => {
    const panel = document.querySelector('aside')!, menu = panel.querySelector<HTMLElement>('[data-menu]')!;
    menu.innerHTML = '<button role="menuitemradio">A</button><button role="menuitemradio">B</button><button role="menuitem">C</button>';
    const items = [...menu.querySelectorAll<HTMLElement>('button')];
    items[0].focus();
    const key = (k: string) => menu.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    key('ArrowDown'); expect(document.activeElement).toBe(items[1]);
    key('End'); expect(document.activeElement).toBe(items[2]);
    key('ArrowDown'); expect(document.activeElement).toBe(items[0]);
    key('ArrowUp'); expect(document.activeElement).toBe(items[2]);
    key('Home'); expect(document.activeElement).toBe(items[0]);
  });
});

describe('which workbook is asked (H1-4)', () => {
  const open = book('q3.csv', 'Region,Sales\nNorth,10\n', 'C:/f/q3.csv');
  it('a workbook named by a word that is not a heading of the open one comes first', () => {
    const budget = book('budget.csv', 'Item,Cost\nRent,5\n');
    expect(booksInOrder(open, [{ book: budget, whole: false, words: ['budget'] }]).map(b => b.name)).toEqual(['budget.csv', 'q3.csv']);
  });
  it('a name that is only a heading of the open one does not take its place', () => {
    const sales = book('sales.csv', 'Region,Sales\nSouth,5\n');
    expect(booksInOrder(open, [{ book: sales, whole: false, words: ['sale'] }]).map(b => b.name)).toEqual(['q3.csv', 'sales.csv']);
  });
});

describe('the history sent to a model (H1-21)', () => {
  it('does not hold the question being asked', () => {
    const h = C.historyOf([{ id: '1', who: 'me', at: 1, text: 'what is the rent?' }, { id: '2', who: 'pb', at: 2, reply: { kind: 'say', text: 'It is $900.' } }, { id: '3', who: 'me', at: 3, text: 'and the deposit?' }], () => false);
    expect(h).toBe('Person: what is the rent?\nPDFBrick: It is $900.');
  });
});
