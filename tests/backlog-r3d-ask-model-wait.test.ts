// @vitest-environment happy-dom
// Round-3 decisions: a model on this PC is waited for as long as the app waits for it, and a late one is said so (H1-11).
import { describe, it, expect } from 'vitest';
import { respond, MODEL_WAIT, waited } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';

const doc = (path: string, text: string): Doc => ({ path, name: path.split('/').pop()!, units: [{ where: 'Page 1', page: 1, text }] });

describe('the wait for a model (H1-11)', () => {
  it('is 180 s, the same as the app gives a model on this PC', () => {
    expect(MODEL_WAIT).toBe(180_000);
  });
  it('a model that never answers is given up on after the wait, and says it was late', async () => {
    let late = false;
    const ask = waited({ docs: async () => [], attached: [], model: true, wait: 10, ask: () => new Promise<string | null>(() => {}) }, () => { late = true; });
    expect(await ask!('s', 'u', {})).toBeNull();
    expect(late).toBe(true);
  });
  it('the reply says the model took too long, not that its version did not check out', async () => {
    const why: string[] = [];
    const r = await respond('what is the refund policy?', { docs: async () => [doc('C:/f/policy.txt', 'Refund policy: refunds within 14 days of purchase.')], attached: [], model: true, wait: 10, why, ask: () => new Promise<string | null>(() => {}) });
    expect(r.kind).toBe('answer');
    expect(why.join('\n')).toContain('The model took too long to answer');
  });
});
