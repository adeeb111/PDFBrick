// @vitest-environment happy-dom
// Ask can be muted (it was, until MindBot joined it; the MindBot pilot brings it back): when muted the switch never reads Ask, Settings offers only Off (and AI apps in the app),
// Ask does not open from any entry point and says nothing, and a choice kept on Ask comes back when it is unmuted.
import { it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
const toast = vi.fn();
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast }));
localStorage.setItem('pdfbrick.ai.switch', 'ask');
const S = await import('../src/ai/switch');
const C = await import('../src/agent/chat-ui');
S.muteAsk(true);

it('muted: a switch kept on Ask reads as Off, and the page hides Ask', () => {
  expect(S.askMuted()).toBe(true);
  expect(S.aiSwitch()).toBe('off');
  expect(S.askOn()).toBe(false);
  expect(document.documentElement.dataset.ai).toBe('off');
});

it('Ask cannot be switched on, and does not open or say anything', async () => {
  await S.setAiSwitch('ask');
  expect(S.aiSwitch()).toBe('off');
  C.openChat(); C.toggleChat();
  await new Promise(r => setTimeout(r, 20));
  expect(document.querySelector('aside')).toBeNull();
  expect(toast).not.toHaveBeenCalled();
});

it('loading keeps Ask underneath, so unmuting brings it back', async () => {
  localStorage.setItem('pdfbrick.ai.switch', 'ask');
  await S.loadAiSwitch();
  expect(S.aiSwitch()).toBe('off');
  expect(localStorage.getItem('pdfbrick.ai.switch')).toBe('ask');
  S.muteAsk(false);
  expect(S.aiSwitch()).toBe('ask');
  S.muteAsk(true);
  expect(S.aiSwitch()).toBe('off');
});

it('Settings offers no Ask position while muted', async () => {
  const { intelligenceHtml } = await import('../src/ai/settings-ui');
  const html = intelligenceHtml();
  expect(html).not.toContain('data-aiswitch="ask"');
  expect(html).toContain('data-aiswitch="off"');
});
