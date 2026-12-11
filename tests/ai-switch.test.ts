// @vitest-environment happy-dom
// The AI switch: Off stops Ask, its learning and the Writing Assistant; AI apps (MCP) stops Ask too; Ask turns it on.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const toast = vi.fn();
vi.mock('../src/app/dom', () => ({ toast }));
const S = await import('../src/ai/switch');
/* these test the switch with Ask in it, so Ask is brought back from muted (tests/ask-muted.test.ts tests the muted state) */
S.muteAsk(false);
const C = await import('../src/agent/chat-ui');

beforeEach(async () => { toast.mockReset(); await S.setAiSwitch('ask'); document.querySelectorAll('aside').forEach(a => a.remove()); });

it('starts on Ask, and the page knows which position it is in', () => {
  expect(S.aiSwitch()).toBe('ask');
  expect(document.documentElement.dataset.ai).toBe('ask');
});

it('Off: Ask does not open, a line says where to turn it on, and the choice is kept', async () => {
  await S.setAiSwitch('off');
  expect(S.askOn()).toBe(false);
  expect(document.documentElement.dataset.ai).toBe('off');
  C.openChat(); C.toggleChat();
  await new Promise(r => setTimeout(r, 20));
  expect(document.querySelector('aside')).toBeNull();
  expect(toast).toHaveBeenCalledWith('AI is off. Turn it on in Settings, Intelligence.');
  expect(localStorage.getItem('pdfbrick.ai.switch')).toBe('off');
});

it('AI apps (MCP): Ask is off too, and says why', async () => {
  const seen: string[] = [];
  addEventListener('pdfbrick:ai-switch', e => seen.push((e as CustomEvent).detail));
  await S.setAiSwitch('mcp');
  C.openChat();
  await new Promise(r => setTimeout(r, 20));
  expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Ask is off while AI apps \(MCP\) are on/));
  expect(seen).toContain('mcp');
  expect(S.SWITCH_SAID.mcp).toMatch(/Ask and its learning are off/);
});
