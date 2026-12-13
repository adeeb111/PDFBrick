// For vitest.mindbot.config.ts: Ask's respond (src/agent/chat.ts) is answered by MindBot through PDFBrick's host, so
// the existing Ask tests can be run against both engines (npm run test:mindbot). Everything else of chat.ts stays.
import { vi } from 'vitest';
import type { Sources } from '../../src/agent/chat';
import type { Remote } from '../../src/mindbot/bridge';

const usable = () => { try { localStorage.setItem('mb.probe', '1'); localStorage.removeItem('mb.probe'); return true; } catch { return false; } };
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), keys: (p: string) => [...m.keys()].filter(k => k.startsWith(p)) }; };

vi.mock('../../src/agent/chat', async orig => {
  const real = await orig<typeof import('../../src/agent/chat')>();
  const [{ createEngine }, { remoteFrom, askFrom }] = await Promise.all([import('../../src/mindbot/engine'), import('../../src/mindbot/remote')]);
  /* one MindBot for a test file, as the app keeps one; each question's reads come from that question's sources */
  let now: Remote | undefined;
  const remote = new Proxy({} as Remote, { get: (_, k: keyof Remote) => (...a: unknown[]) => (now![k] as (...x: unknown[]) => unknown)(...a) });
  let engine: ReturnType<typeof createEngine> | undefined;
  return {
    ...real,
    respond: async (text: string, src: Sources) => {
      /* (where the test has no localStorage, MindBot keeps things in memory, as the app's worker keeps them in its own
         store: without one it says it cannot read what it keeps) */
      engine ??= createEngine(remote, usable() ? {} : { store: memory() });
      now = remoteFrom(src);
      const { reply, why } = await engine.respond(askFrom(text, src), Object.assign({}, src, { wholeFiles: process.env.MINDBOT_WHOLE === '1' }) as never);
      src.why?.push(...why);
      return reply as never;
    },
  };
});
