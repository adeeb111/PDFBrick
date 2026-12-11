// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';

let reply: unknown = '';
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => reply }));
vi.mock('../src/app/state', () => ({ state: { prefs: {} } }));
const C = await import('../src/ai/client');
const { writingOf } = await import('../src/ai/assistant');
const base = { aiMode: 'connected', aiProvider: 'openai', aiModel: 'm', aiLocalModel: '', aiLocalUrl: '', aiCustomUrl: '' } as const;

describe('round 3: reading what the model sent back', () => {
  beforeEach(() => { (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });
  it('content that is not text is a readable error, not a TypeError (H4-6)', async () => {
    for (const content of [42, true, { a: 1 }]) {
      reply = JSON.stringify({ choices: [{ message: { content } }] });
      await expect(C.complete('s', 'u', base as never)).rejects.toThrow('could not read');
    }
  });
  it('reasoning is taken out wherever it is (H1-29)', async () => {
    reply = JSON.stringify({ choices: [{ message: { content: 'Answer. <thinking>hmm</thinking> More.' } }] });
    expect(await C.complete('s', 'u', base as never)).toBe('Answer. More.');
    expect(C.withoutThinking('<think>a</think>\nB')).toBe('B');
    expect(C.withoutThinking('reasoning here</think>\n\nThe answer')).toBe('The answer');
    expect(C.withoutThinking('<think>still going')).toBe('');
  });
  it('a Gemini reply held back for safety says so (H1-29)', async () => {
    reply = JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] });
    await expect(C.complete('s', 'u', { ...base, aiProvider: 'gemini' } as never)).rejects.toThrow('safety');
    reply = JSON.stringify({ promptFeedback: { blockReason: 'OTHER' } });
    await expect(C.complete('s', 'u', { ...base, aiProvider: 'gemini' } as never)).rejects.toThrow('safety');
  });
  it('search models write text and can be picked (T102-2)', async () => {
    reply = ['gpt-4o-search-preview', 'gpt-4o', 'text-embedding-3'];
    expect(await C.listModels(base as never)).toEqual(['gpt-4o', 'gpt-4o-search-preview']);
  });
  it('translate into simplified or traditional Chinese, or Cantonese (T102-1)', () => {
    expect(writingOf('translate into simplified chinese')).toEqual({ action: 'translate', lang: 'Chinese (Simplified)' });
    expect(writingOf('translate to traditional chinese')).toEqual({ action: 'translate', lang: 'Chinese (Traditional)' });
    expect(writingOf('translate to cantonese')).toEqual({ action: 'translate', lang: 'Cantonese' });
    expect(writingOf('translate to chinese')).toEqual({ action: 'translate', lang: 'Chinese (Simplified)' });
  });
});
