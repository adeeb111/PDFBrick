// @vitest-environment happy-dom
/* The AI connection (src/ai/client.ts): nothing is asked in Strict offline mode; each provider gets its own request
   shape and address, through the desktop app (which adds the key); answers are read back from each shape. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: Record<string, unknown>[] = [];
let reply = '';
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, args: Record<string, unknown>) => { calls.push({ cmd, ...args }); return reply; } }));
vi.mock('../src/app/state', () => ({ state: { prefs: {} } }));
const C = await import('../src/ai/client');
const base = { aiMode: 'offline', aiProvider: 'anthropic', aiModel: '', aiLocalModel: '', aiLocalUrl: '', aiCustomUrl: '' } as const;

describe('AI client', () => {
  beforeEach(() => { calls.length = 0; (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });
  it('Strict offline sends nothing', async () => {
    await expect(C.complete('s', 'u', { ...base } as never)).rejects.toBeInstanceOf(C.AiOff);
    expect(calls).toEqual([]);
  });
  it('Anthropic: messages, the usual model, its text back', async () => {
    reply = JSON.stringify({ content: [{ type: 'text', text: 'Hi' }] });
    expect(await C.complete('sys', 'hello', { ...base, aiMode: 'connected' } as never)).toBe('Hi');
    expect(calls[0]).toMatchObject({ cmd: 'ai_request', provider: 'anthropic', url: 'https://api.anthropic.com/v1/messages' });
    expect(JSON.parse(calls[0].body as string)).toMatchObject({ model: 'claude-sonnet-5-5', system: 'sys', messages: [{ role: 'user', content: 'hello' }] });
  });
  it('Gemini and OpenAI shapes', async () => {
    reply = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'G' }] } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'connected', aiProvider: 'gemini', aiModel: 'gemini-x' } as never)).toBe('G');
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
    reply = JSON.stringify({ choices: [{ message: { content: 'O' } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'connected', aiProvider: 'openai', aiModel: 'm' } as never)).toBe('O');
    expect(calls[1].url).toBe('https://api.openai.com/v1/chat/completions');
  });
  it('a local model: the usual Ollama address, its thinking left out', async () => {
    reply = JSON.stringify({ choices: [{ message: { content: '<think>hmm</think>\nDone' } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'local', aiLocalModel: 'llama3.1:8b' } as never)).toBe('Done');
    expect(calls[0]).toMatchObject({ provider: 'local', url: 'http://localhost:11434/v1/chat/completions' });
    expect(C.target({ ...base, aiMode: 'local' } as never)!.leaves).toBe(false);
  });
  it('models are listed with a GET', async () => {
    reply = JSON.stringify({ data: [{ id: 'b' }, { id: 'a' }] });
    expect(await C.listModels({ ...base, aiMode: 'connected', aiProvider: 'openai' } as never)).toEqual(['a', 'b']);
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://api.openai.com/v1/models' });
  });
  it('the web version has no AI', async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    await expect(C.complete('s', 'u', { ...base, aiMode: 'connected' } as never)).rejects.toBeInstanceOf(C.AiOff);
    expect(calls).toEqual([]);
  });
});
