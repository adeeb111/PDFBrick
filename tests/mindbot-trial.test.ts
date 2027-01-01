// @vitest-environment happy-dom
// The MindBot trial (src/mindbot): a redacted file leaves no trace in MindBot once forgotten, MindBot reads only what
// Ask may read, and the bridge from its worker answers reads only.
import { describe, expect, it, vi } from 'vitest';
import type { KeptStore } from 'mindbot';
import type { Sources } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';
import { createEngine } from '../src/mindbot/engine';
import { askFrom, remoteFrom } from '../src/mindbot/remote';
import { forgetAndCheck } from '../src/mindbot/store';
import { READS, type Remote } from '../src/mindbot/bridge';

/** MindBot's store in memory, as the worker's IndexedDB store keeps it (every key, its value). */
function memStore(): KeptStore & { entries(): [string, string][]; flush(): Promise<void> } {
  const m = new Map<string, string>();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k), keys: p => [...m.keys()].filter(k => k.startsWith(p)), entries: () => [...m.entries()], flush: async () => undefined };
}

const SECRET = 'Nightjar', AMOUNT = '48,250';
const contract = (redacted: boolean): Doc => ({ path: 'C:/Work/contract.pdf', name: 'contract.pdf', modified: redacted ? 2 : 1, units: [
  { where: 'Page 1', page: 1, text: redacted ? 'Project ████████ budget: ██████. The supplier is Acme Ltd.' : `Project ${SECRET} budget: $${AMOUNT}. The supplier is Acme Ltd.` },
  { where: 'Page 2', page: 2, text: redacted ? 'Contact: ████████ lead, room 4.' : `Contact: ${SECRET} lead, room 4.` }] });
const lease: Doc = { path: 'C:/Work/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'Page 1', page: 1, text: 'The monthly rent is $1,450.' }] };

describe('a redacted file in MindBot', () => {
  it('is forgotten from every store, and nothing of it is found after, in what it keeps or in its answers', async () => {
    const store = memStore();
    let files: Doc[] = [contract(false), lease];
    const src = (): Sources => ({ docs: async () => files, attached: [], model: false });
    let now = remoteFrom(src());
    const remote = new Proxy({} as Remote, { get: (_, k: keyof Remote) => (...a: unknown[]) => (now[k] as (...x: unknown[]) => unknown)(...a) });
    const e = createEngine(remote, { store });
    const ask = async (q: string) => { now = remoteFrom(src()); return JSON.stringify((await e.respond(askFrom(q, src()))).reply); };

    /* MindBot reads the file and answers from it: what it keeps now has the file in it */
    expect(await ask(`what is the project ${SECRET} budget?`)).toContain(AMOUNT);
    await ask('who is the supplier?');
    await ask(`remember that the ${SECRET} review is on Friday`);

    /* (the amount is only in the file: what MindBot read from it, kept as file facts. The name was also typed in the
       questions, which stay yours: forgetting a file does not take back what you said) */
    expect(store.entries().some(([k, v]) => /facts/.test(k) && v.includes(AMOUNT))).toBe(true);

    /* words are taken out in an open document: the file is held, so Ask's files no longer have it (redact-hold.ts),
       and MindBot forgets it */
    files = [lease];
    const held = await forgetAndCheck(e.bot, store, contract(false).path, [AMOUNT]);
    expect(held.left).toEqual([]);
    expect(held.forgot.failed).toEqual([]);
    expect(held.pending).toBe(0);

    /* the version without the words is saved and read again by the index: forgotten again, checked, then read */
    files = [contract(true), lease];
    const saved = await forgetAndCheck(e.bot, store, contract(false).path, [AMOUNT]);
    expect(saved.left).toEqual([]);
    expect(saved.named).toEqual([]);
    await e.bot.relearn(contract(false).path);

    /* nothing of the old version comes back: not in an answer, not in what it keeps, not in its memory screen */
    for (const q of [`what is the project ${SECRET} budget?`, 'what is the budget?', 'how much is the project budget?']) expect(await ask(q)).not.toContain(AMOUNT);
    expect(store.entries().filter(([, v]) => v.includes(AMOUNT))).toEqual([]);
    expect(JSON.stringify(await e.bot.mind())).not.toContain(AMOUNT);
    expect(e.bot.status().sources.pending).toBe(0);
  }, 60_000);
});

describe('what MindBot may read', () => {
  it('only files Ask reads, or the file open now', async () => {
    const r = remoteFrom({ docs: async () => [lease], attached: [], model: false, read: async () => new Uint8Array([1]) });
    await expect(r.read('C:/Work/lease.txt')).resolves.toEqual(new Uint8Array([1]));
    await expect(r.read('C:/Private/diary.txt')).rejects.toThrow('not one Ask reads');
    await expect(r.read('open:book.pdf')).resolves.toBeTruthy();
  });

  it('a question hands over only the files that may answer it, not every file', async () => {
    const many: Doc[] = Array.from({ length: 40 }, (_, i) => ({ path: `C:/W/f${i}.txt`, name: `f${i}.txt`, modified: 1, units: [{ where: 'Page 1', page: 1, text: `Note ${i} about gardening and tomatoes.` }] }));
    const r = remoteFrom({ docs: async () => [...many, lease], attached: [], model: false });
    const got = await r.around('what is the monthly rent?', 8);
    expect(got.docs.length).toBeLessThanOrEqual(8);
    expect(got.docs.map(d => d.path)).toContain('C:/Work/lease.txt');
  });

  it('Find in the open file is not run again for MindBot: it gets the hits Ask found', async () => {
    const findHere = vi.fn(async () => [{ k: 0, page: 1, before: '', match: 'x', after: '' }]);
    const r = remoteFrom({ docs: async () => [], attached: [], model: false, findHere }, { hits: new Map([['rent', []]]) });
    await r.findHere('rent'); await r.findHere('other');
    expect(findHere).not.toHaveBeenCalled();
  });

  it('nothing of MindBot\'s is written to the languages folder: the app\'s own lines are', async () => {
    const languages = vi.fn(async () => ({ dir: 'D', files: [] as [string, string][] })), L = await import('../src/agent/lang');
    const r = remoteFrom({ docs: async () => [], attached: [], model: false, languages });
    await (r.languages as (x?: string) => Promise<unknown>)('words of the worker');
    expect(languages).toHaveBeenCalledWith(L.template());
  });

  it('the bridge answers reads only', () => {
    expect([...READS].sort()).toEqual(['all', 'around', 'askApp', 'askBooks', 'books', 'docs', 'facts', 'findHere', 'hereOutline', 'hereText', 'hiddenPages', 'languages', 'packs', 'pdfText', 'propose', 'read', 'size', 'tools', 'understand']);
    for (const name of READS) expect(name).not.toMatch(/write|save|delete|trash|redact|export|shell|run|forget|remove|go\b|check/i);
  });
});
