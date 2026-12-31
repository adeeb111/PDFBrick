// @vitest-environment happy-dom
// Round-3 decisions: a model on this PC is waited for as long as the app waits for it, and a late one is said so (H1-11).
import { describe, it, expect } from 'vitest';
import { MODEL_WAIT, waited } from '../src/agent/chat';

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
});
