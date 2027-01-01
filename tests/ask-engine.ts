// Ask as the app answers it, for tests: MindBot through PDFBrick's own host, bridge and reads (src/mindbot), in the same
// thread instead of its worker.
import type { Reply, Sources } from '../src/agent/chat';
import type { Remote } from '../src/mindbot/bridge';
import { createEngine } from '../src/mindbot/engine';
import { toldBy } from '../src/mindbot/own-words';
import { keepTold } from '../src/agent/told';
import { ownCommand } from '../src/agent/ask-command';
import { setLanguage } from '../src/agent/lang';
import { askFrom, remoteFrom } from '../src/mindbot/remote';

const usable = () => { try { localStorage.setItem('mb.probe', '1'); localStorage.removeItem('mb.probe'); return true; } catch { return false; } };
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), keys: (p: string) => [...m.keys()].filter(k => k.startsWith(p)) }; };

/* one MindBot for a test file, as the app keeps one; each question's reads come from that question's sources */
let now: Remote | undefined, engine: ReturnType<typeof createEngine> | undefined;
const remote = new Proxy({} as Remote, { get: (_, k: keyof Remote) => (...a: unknown[]) => (now![k] as (...x: unknown[]) => unknown)(...a) });

/** A new MindBot from the next message on (what PDFBrick knows besides your files is read once by each). */
export const fresh = () => { engine = undefined; };

/** What the app keeps of it on a day, as it does each minute while something is set for a date or a time. */
export const dayComes = async (day: Date) => { keepTold(await toldBy(engine!.bot, day)); return engine!.bot.dueReminders(day); };

/** Ask's reply to a message. */
export async function respond(text: string, src: Sources): Promise<Reply> {
  /* (where the test has no localStorage, MindBot keeps things in memory, as the app's worker keeps them in its own store:
     without one it says it cannot read what it keeps) */
  const ran = await ownCommand(text, src);
  if (ran) return ran;
  engine ??= createEngine(remote, usable() ? {} : { store: memory() });
  now = remoteFrom(src);
  const { reply, why } = await engine.respond(askFrom(text, src), src as never);
  src.why?.push(...why);
  /* (as the app does after a reply: mindbot/client.ts) */
  if (reply.language !== undefined) setLanguage(reply.language);
  if (usable() && reply.kind === 'say') keepTold(await toldBy(engine.bot));
  return reply as never;
}
