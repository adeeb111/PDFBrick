// @vitest-environment happy-dom
// Round-3 decisions: Workflow Studio's ask bar lets the same models write a flow as the chat's Ask does (H1-27).
import { it, expect, vi } from 'vitest';

const seen: { model?: boolean }[] = [];
let chosen: { name: string; model: string; leaves: boolean } | null = null;
vi.mock('../src/agent/agent', () => ({
  hint: () => '',
  chosenModel: async () => chosen,
  propose: async (_text: string, _ctx: unknown, o: { model?: boolean }) => { seen.push(o); return { from: o.model ? 'model' : 'rules', heard: [], fixed: [], notes: [], questions: [], steps: [], name: '', followUp: false }; },
}));
const { askBar } = await import('../src/agent/ask-ui');

const run = async () => {
  const el = askBar({ pick: async () => [], adopt: () => {}, last: () => undefined });
  el.querySelector<HTMLInputElement>('[data-ask]')!.value = 'compress and add page numbers';
  el.querySelector<HTMLButtonElement>('[data-askgo]')!.click();
  await new Promise(r => setTimeout(r, 20));
  return el.querySelector('.askfrom')?.textContent ?? '';
};

it('a connected model chosen in Settings writes the flow, as in the chat, and is named', async () => {
  chosen = { name: 'Claude', model: 'claude-x', leaves: true };
  expect(await run()).toBe('Written by Claude, checked brick by brick');
  expect(seen.at(-1)?.model).toBe(true);
});
it('a model on this PC still writes it', async () => {
  chosen = { name: 'Ollama', model: 'llama', leaves: false };
  expect(await run()).toBe('Written by the model on this PC, checked brick by brick');
  expect(seen.at(-1)?.model).toBe(true);
});
it('no model chosen: the rules read it', async () => {
  chosen = null;
  expect(await run()).toBe('Read by PDFBrick on this computer');
  expect(seen.at(-1)?.model).toBe(false);
});
