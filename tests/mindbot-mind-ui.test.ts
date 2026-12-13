// @vitest-environment happy-dom
// The MindBot trial's views in Ask (src/mindbot/mind-ui.ts): its Memory (what you told it, the map, the journal with
// today first) and its Academy (the curriculum and "Study a little now"), drawn from a real MindBot, with forgetting
// a fact going back to MindBot.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { KeptStore, MindChange } from 'mindbot';
import type { MindView } from '../src/mindbot/bridge';
import { createEngine, type Engine } from '../src/mindbot/engine';
import { askFrom, remoteFrom } from '../src/mindbot/remote';
import type { Sources } from '../src/agent/chat';

const m = new Map<string, string>();
const store: KeptStore = { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k), keys: p => [...m.keys()].filter(k => k.startsWith(p)) };
let engine: Engine;
const view = async (): Promise<MindView> => {
  const b = engine.bot;
  const [mind, machine, curriculum] = await Promise.all([b.mind(), b.machine().catch(() => null), b.curriculum().catch(() => null)]);
  return JSON.parse(JSON.stringify({ mind, mode: b.mode(), memory: b.memory(), machine, curriculum, sources: b.sources() }));
};
const changes: MindChange[] = [];
let studied = 0;
vi.mock('../src/mindbot/client', () => ({
  mindView: async () => view(),
  changeMind: async (c: MindChange) => { changes.push(c); return engine.bot.change(c); },
  studyNow: async () => { studied++; return 1; },
}));

beforeAll(async () => {
  const src = (): Sources => ({ docs: async () => [], attached: [], model: false });
  engine = createEngine(remoteFrom(src()), { store });
  /* MindBot asks before it keeps what you tell it; a yes keeps it */
  for (const q of ['my sister is Mia', 'yes', 'remember my car is a blue Civic']) await engine.respond(askFrom(q, src()), src() as never);
});

describe("MindBot's views in Ask", () => {
  it('Memory shows what you told it, the map, and the journal with today first', async () => {
    const box = document.createElement('div'); document.body.append(box);
    await (await import('../src/mindbot/mind-ui')).fillMind(box, 'memory');
    const text = box.textContent ?? '';
    expect(text).toMatch(/Mia/);
    expect(text).toMatch(/Civic/);
    expect(text).toMatch(/Journal/);
    expect(box.querySelector('.asklbl')?.textContent).toBe('Today');
    expect(box.querySelector('[data-mbmap]')).not.toBeNull();
    expect(text).not.toMatch(/Study a little now/);
  });

  it('forgetting a fact ("my sister is Mia") asks once, then MindBot no longer keeps it', async () => {
    const box = document.createElement('div'); document.body.append(box);
    await (await import('../src/mindbot/mind-ui')).fillMind(box, 'memory');
    const li = [...box.querySelectorAll<HTMLElement>('li[data-id]')].find(l => /Mia/.test(l.textContent ?? ''))!;
    const b = li.querySelector<HTMLButtonElement>('[data-mbforget]')!;
    b.click(); await new Promise(r => setTimeout(r, 0));
    expect(b.textContent).toBe('Forget?');
    expect(changes).toHaveLength(0);
    b.click(); await new Promise(r => setTimeout(r, 50));
    expect(changes[0]).toEqual({ forgetFact: li.dataset.key });
    expect(JSON.stringify((await engine.bot.mind()).facts)).not.toMatch(/Mia/);
    expect(box.querySelector('li[data-id]')?.textContent ?? '').not.toMatch(/Mia/);
  });

  it('Academy shows the curriculum, and studies only when asked', async () => {
    const box = document.createElement('div'); document.body.append(box);
    await (await import('../src/mindbot/mind-ui')).fillMind(box, 'academy');
    expect(box.textContent).toMatch(/Lessons/);
    expect(studied).toBe(0);
    box.querySelector<HTMLButtonElement>('[data-mbstudy]')!.click(); await new Promise(r => setTimeout(r, 50));
    expect(studied).toBe(1);
  });
});
