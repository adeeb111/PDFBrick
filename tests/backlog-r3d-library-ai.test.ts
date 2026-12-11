// @vitest-environment happy-dom
/* Round 3, phase 2 (library): a model too small for the question is said plainly (H1-32). */
import { describe, it, expect, vi, beforeEach } from 'vitest';

let fail: unknown = null;
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => { if (fail !== null) throw fail; return '{"content":[{"type":"text","text":"ok"}]}'; } }));
vi.mock('../src/app/state', () => ({ state: { prefs: {} } }));
const C = await import('../src/ai/client');
const local = { aiMode: 'local', aiProvider: 'anthropic', aiModel: '', aiLocalModel: 'tiny', aiLocalUrl: '', aiCustomUrl: '' } as never;

describe('H1-32: a model too small for the question', () => {
  beforeEach(() => { fail = null; (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });
  it('turns each provider\'s context-length error into one plain message', async () => {
    for (const said of [
      "The model answered 400: {\"error\":{\"message\":\"This model's maximum context length is 8192 tokens.\",\"code\":\"context_length_exceeded\"}}",
      'The model answered 400: {"error":{"type":"invalid_request_error","message":"prompt is too long: 210000 tokens > 200000 maximum"}}',
      'The model answered 400: The input token count (40000) exceeds the maximum number of tokens allowed (32768).',
      'The model answered 400: the request exceeds the available context size, try increasing it',
    ]) {
      fail = said;
      await expect(C.complete('s', 'u', local), said).rejects.toBe('This model is too small for this question. Choose a larger model, or ask about less text.');
    }
  });
  it('leaves every other error as it was', async () => {
    fail = 'The key was refused. Check it in Settings ▸ Intelligence.';
    await expect(C.complete('s', 'u', local)).rejects.toBe(fail);
    fail = 'The text is too long to send.';
    await expect(C.complete('s', 'u', local)).rejects.toBe(fail);
    expect(C.tooSmall(new Error('context_length_exceeded'))).toBeInstanceOf(Error);
  });
});
