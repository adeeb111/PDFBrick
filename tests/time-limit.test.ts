import { describe, it, expect, vi } from 'vitest';
import { within, orElse, TimeLimit } from '../src/core/time-limit';

describe('time limits (nothing waits for ever)', () => {
  it('gives the answer when it comes in time', async () => {
    const late = vi.fn();
    await expect(within(Promise.resolve(7), 1000, 'x', late)).resolves.toBe(7);
    expect(late).not.toHaveBeenCalled();
  });
  it('a wait that never ends fails with TimeLimit, and what was left running is told to stop', async () => {
    vi.useFakeTimers();
    try {
      const late = vi.fn();
      const p = within(new Promise<never>(() => {}), 5000, 'Drawing a page', late);
      const seen = p.catch(e => e);
      await vi.advanceTimersByTimeAsync(5001);
      const e = await seen;
      expect(e).toBeInstanceOf(TimeLimit);
      expect(String(e.message)).toContain('5 s');
      expect(late).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
  it('a failure passes through as it is', async () => {
    await expect(within(Promise.reject(new Error('bad file')), 1000, 'x', 'dropped')).rejects.toThrow('bad file');
  });
  it('orElse gives the fallback when the look takes too long', async () => {
    vi.useFakeTimers();
    try {
      const p = orElse(new Promise<string>(() => {}), 2000, undefined);
      await vi.advanceTimersByTimeAsync(2001);
      await expect(p).resolves.toBeUndefined();
    } finally { vi.useRealTimers(); }
  });
  it('a stopper that throws does not hide the time limit', async () => {
    vi.useFakeTimers();
    try {
      const p = within(new Promise<never>(() => {}), 10, 'x', () => { throw new Error('already gone'); }).catch(e => e);
      await vi.advanceTimersByTimeAsync(11);
      expect(await p).toBeInstanceOf(TimeLimit);
    } finally { vi.useRealTimers(); }
  });
});
