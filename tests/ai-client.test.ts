// @vitest-environment happy-dom
/* The AI connection (src/ai/client.ts): nothing is asked in Strict offline mode; the desktop app is given the model, the
   instruction and the text (it writes the request, shows it and adds the key: ai.rs); answers are read back from each
   provider's shape. And the window that shows what will go (src/ai/send-window.ts). */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: Record<string, unknown>[] = [];
let reply: unknown = '';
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
  it('Anthropic: the usual model, the text as it is, its answer back', async () => {
    reply = JSON.stringify({ content: [{ type: 'text', text: 'Hi' }] });
    expect(await C.complete('sys', 'hello', { ...base, aiMode: 'connected' } as never)).toBe('Hi');
    expect(calls).toEqual([{ cmd: 'ai_ask', provider: 'anthropic', address: '', model: 'claude-sonnet-5-5', system: 'sys', text: 'hello', schema: null, id: expect.any(Number) }]);
  });
  it('only what was typed in Ask says so, and the setting is the desktop app\'s', async () => {
    reply = JSON.stringify({ content: [{ type: 'text', text: 'Hi' }] });
    await C.complete('s', 'hello', { ...base, aiMode: 'connected' } as never, undefined, undefined, { chat: true });
    expect(calls[0]).toMatchObject({ cmd: 'ai_ask', chat: true });
    /* (kept asking: "Keep asking" was pressed in the window of Windows' own) */
    reply = true; expect(await C.setAskFirst(false)).toBe(true); expect(C.askFirst()).toBe(true);
    reply = false; expect(await C.setAskFirst(false)).toBe(false); expect(C.askFirst()).toBe(false);
    reply = null; expect(await C.loadAskFirst()).toBe(true);
  });
  it('says when the model stopped at its length limit', async () => {
    let cut = 0;
    const on = { ...base, aiMode: 'connected' } as never;
    reply = JSON.stringify({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Half' }] });
    expect(await C.complete('s', 'u', on, () => { cut++; })).toBe('Half');
    expect(cut).toBe(1);
    reply = JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'All' }] });
    await C.complete('s', 'u', on, () => { cut++; });
    expect(cut).toBe(1);
  });
  it('a cut-off answer that must have a shape is not used at all (PB-135)', async () => {
    const on = { ...base, aiMode: 'connected', aiProvider: 'openai', aiModel: 'gpt-x' } as never;
    reply = JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{"steps":[{"brick":"ocr"}' } }] });
    expect(await C.complete('s', 'u', on, undefined, { type: 'object' })).toBeNull();
    reply = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"steps":[]}' } }] });
    expect(await C.complete('s', 'u', on, undefined, { type: 'object' })).toBe('{"steps":[]}');
  });
  it('a model elsewhere on the network is not taken for one on this PC (PB-128)', () => {
    expect(C.target({ ...base, aiMode: 'local', aiLocalUrl: 'http://192.168.1.5:11434/v1' } as never)?.leaves).toBe(true);
    expect(C.target({ ...base, aiMode: 'local', aiLocalUrl: 'http://localhost:11434/v1' } as never)?.leaves).toBe(false);
  });
  it('Gemini and OpenAI answers', async () => {
    reply = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'G' }] } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'connected', aiProvider: 'gemini', aiModel: 'gemini-x' } as never)).toBe('G');
    reply = JSON.stringify({ choices: [{ message: { content: 'O' } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'connected', aiProvider: 'openai', aiModel: 'm' } as never)).toBe('O');
  });
  it('Cancel in the window gives no answer, not an empty one', async () => {
    reply = null;
    expect(await C.complete('s', 'u', { ...base, aiMode: 'connected' } as never)).toBeNull();
  });
  it('a local model: the usual Ollama address, its thinking left out', async () => {
    reply = JSON.stringify({ choices: [{ message: { content: '<think>hmm</think>\nDone' } }] });
    expect(await C.complete('s', 'u', { ...base, aiMode: 'local', aiLocalModel: 'llama3.1:8b' } as never)).toBe('Done');
    expect(calls[0]).toMatchObject({ provider: 'local', address: 'http://localhost:11434/v1' });
  });
  it('only a model on this PC keeps the text on it', () => {
    const leaves = (aiLocalUrl: string) => C.target({ ...base, aiMode: 'local', aiLocalUrl } as never)!.leaves;
    expect([leaves(''), leaves('http://127.0.0.1:1234/v1'), leaves('http://[::1]:1234/v1'), leaves('http://192.168.1.20:1234/v1')]).toEqual([false, false, false, true]);
  });
  it('models that write text are listed', async () => {
    reply = ['b', 'a', 'whisper-1', 'a'];
    expect(await C.listModels({ ...base, aiMode: 'connected', aiProvider: 'openai' } as never)).toEqual(['a', 'b']);
    expect(calls[0]).toMatchObject({ cmd: 'ai_models', provider: 'openai' });
  });
  it('the web version has no AI', async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    await expect(C.complete('s', 'u', { ...base, aiMode: 'connected' } as never)).rejects.toBeInstanceOf(C.AiOff);
    expect(calls).toEqual([]);
  });
});

describe('the window that shows what will go', () => {
  it('shows all of it as text, keeps the focus off Send, and answers', async () => {
    calls.length = 0;
    reply = { provider: 'custom', address: 'https://my.server.test/v1', model: 'm', system: 'Fix it.', text: 'one <b>two</b>' };
    await (await import('../src/ai/send-window')).mountSend();
    expect(document.querySelector('h1')!.textContent).toContain('https://my.server.test/v1');
    expect(document.querySelector('.aisend')!.textContent).toBe('Fix it.\n\none <b>two</b>');
    expect(document.activeElement).toBe(document.querySelector('.aisend'));
    document.querySelector<HTMLElement>('[data-send]')!.click();
    document.querySelector<HTMLElement>('[data-x]')!.click();
    await Promise.resolve();
    expect(calls.slice(1)).toEqual([{ cmd: 'ai_answer', send: true }, { cmd: 'ai_answer', send: false }]);
  });
});

describe('the Assistant\'s addresses', () => {
  it('are judged as the desktop app judges them', () => {
    for (const ok of ['http://localhost:11434/v1', 'http://127.0.0.1:1234', 'http://192.168.1.20:1234/v1/', 'http://[::1]:8080/v1', 'http://[fd00::1]/v1', 'http://172.20.0.4/v1']) expect(C.onNetwork(ok), ok).toBe(true);
    for (const no of ['http://10.999.1.1/v1', 'http://localhost:11434?x=1', 'http://127.0.0.1@evil.test/', 'http://172.32.0.1/', 'http://8.8.8.8/v1', 'http://[2001:db8::1]/v1', 'ftp://localhost/', 'localhost:11434']) expect(C.onNetwork(no), no).toBe(false);
    expect(C.addressProblem('custom', 'https://models.example.test/v1')).toBeNull();
    /* a name on the network: taken here, looked up by the desktop app (private addresses only), and shown first (H1-19) */
    for (const name of ['http://ollama.local:11434/v1', 'http://mynas:11434/v1', 'http://10.evil.test/v1']) {
      expect(C.addressProblem('local', name), name).toBeNull();
      expect(C.target({ ...base, aiMode: 'local', aiLocalUrl: name } as never)?.leaves, name).toBe(true);
    }
    expect(C.addressProblem('custom', 'https://models.example.test/v1?key=1')).not.toBeNull();
    expect(C.addressProblem('custom', '')).not.toBeNull();
  });
});
