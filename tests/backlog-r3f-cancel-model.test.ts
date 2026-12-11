// @vitest-environment happy-dom
// Round-3 follow-up: a request to a model that is no longer wanted is stopped in the desktop app (ai_cancel), by its
// own number, when the wait runs out, when the person stops it, and when a newer request takes its place (H1-11b).
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { cmd: string; args: Record<string, unknown> };
const calls: Call[] = [];
/* each ai_ask waits until the test answers it */
const pending = new Map<number, (v: unknown) => void>();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (cmd: string, args: Record<string, unknown>) => {
    calls.push({ cmd, args });
    if (cmd === 'ai_ask') return new Promise(res => pending.set(args.id as number, res));
    return Promise.resolve(undefined);
  },
}));
vi.mock('../src/app/state', () => ({ state: { prefs: {} } }));
const C = await import('../src/ai/client');
const { waited } = await import('../src/agent/chat');

const local = { aiMode: 'local', aiProvider: 'anthropic', aiModel: '', aiLocalModel: 'llama3.1:8b', aiLocalUrl: '', aiCustomUrl: '' } as never;
const asks = () => calls.filter(c => c.cmd === 'ai_ask').map(c => c.args.id as number);
const cancels = () => calls.filter(c => c.cmd === 'ai_cancel').map(c => c.args.id as number);
const tick = () => new Promise(r => setTimeout(r, 0));
const answer = (text: string) => JSON.stringify({ choices: [{ message: { content: text } }] });

describe('stopping a request to a model (H1-11b)', () => {
  beforeEach(() => { calls.length = 0; pending.clear(); (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });

  it('each request has its own number', async () => {
    const one = C.complete('s', 'u', local), two = C.complete('s', 'u', local);
    await tick();
    const [a, b] = asks();
    expect(typeof a).toBe('number');
    expect(a).not.toBe(b);
    pending.get(a)!(answer('A')); pending.get(b)!(answer('B'));
    expect([await one, await two]).toEqual(['A', 'B']);
    expect(cancels()).toEqual([]);
  });

  it('Stop: the desktop app is told to stop that request, and there is no answer', async () => {
    const stop = new AbortController();
    const other = C.complete('s', 'u', local);
    const r = C.complete('s', 'u', local, undefined, undefined, { stop: stop.signal });
    await tick();
    const [keep, mine] = asks();
    stop.abort();
    expect(await r).toBeNull();
    await tick();
    expect(cancels()).toEqual([mine]);
    /* the other request is left alone, and an answer arriving late changes nothing */
    pending.get(mine)!(answer('late'));
    pending.get(keep)!(answer('kept'));
    expect(await other).toBe('kept');
    expect(cancels()).toEqual([mine]);
  });

  it('stopped before it began: nothing is sent', async () => {
    const stop = new AbortController(); stop.abort();
    expect(await C.complete('s', 'u', local, undefined, undefined, { stop: stop.signal })).toBeNull();
    expect(asks()).toEqual([]);
  });

  it('a request that has answered is not stopped afterwards', async () => {
    const stop = new AbortController();
    const r = C.complete('s', 'u', local, undefined, undefined, { stop: stop.signal });
    await tick();
    pending.get(asks()[0])!(answer('done'));
    expect(await r).toBe('done');
    stop.abort();
    await tick();
    expect(cancels()).toEqual([]);
  });

  it('a newer request in the same place stops the older one', async () => {
    const first = C.complete('s', 'u', local, undefined, undefined, { lane: 'test' });
    await tick();
    const second = C.complete('s', 'u', local, undefined, undefined, { lane: 'test' });
    await tick();
    const [a, b] = asks();
    expect(await first).toBeNull();
    await tick();
    expect(cancels()).toEqual([a]);
    pending.get(b)!(answer('new'));
    expect(await second).toBe('new');
    /* a request elsewhere is not one in its place */
    const third = C.complete('s', 'u', local, undefined, undefined, { lane: 'collect' });
    await tick();
    pending.get(asks()[2])!(answer('own'));
    expect(await third).toBe('own');
    expect(cancels()).toEqual([a]);
  });

  it('the wait running out stops the request, and still says it was late', async () => {
    let late = false;
    const ask = waited({ docs: async () => [], attached: [], model: true, wait: 20, ask: (s, u, schema, stop) => C.complete(s, u, local, undefined, schema, { stop }) }, () => { late = true; });
    expect(await ask!('s', 'u', {})).toBeNull();
    expect(late).toBe(true);
    await tick();
    expect(cancels()).toEqual(asks());
    expect(cancels()).toHaveLength(1);
  });

  it('an answer within the wait is not stopped, and not called late', async () => {
    let late = false;
    const ask = waited({ docs: async () => [], attached: [], model: true, wait: 30, ask: (s, u, schema, stop) => C.complete(s, u, local, undefined, schema, { stop }) }, () => { late = true; });
    const r = ask!('s', 'u', {});
    await tick();
    pending.get(asks()[0])!(answer('quick'));
    expect(await r).toBe('quick');
    await new Promise(res => setTimeout(res, 50));
    expect(late).toBe(false);
    expect(cancels()).toEqual([]);
  });
});
