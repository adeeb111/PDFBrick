// An awk program run off the window's thread: a long awk (a big file, a loop) held the window for up to a minute,
// which Windows shows as "Not responding" after five seconds. The Terminal stops this worker when the line is stopped
// (Ctrl+C) or runs out of its time; see builtins.ts awk.
import { runAwk } from './awk';

self.onmessage = (e: MessageEvent<{ prog: string; ins: { name: string; text: string }[]; fs?: string; vars: Record<string, string>; steps: number }>) => {
  const { prog, ins, fs, vars } = e.data;
  let steps = e.data.steps;
  const tick = () => { if (--steps < 0) throw new Error('stopped: it ran too many steps (a loop that never ends?)'); };
  try {
    const r = runAwk(prog, ins, { fs, vars, tick });
    postMessage({ out: r.out, err: r.err, files: [...r.files], adds: [...r.adds], code: r.code });
  } catch (err) { postMessage({ error: String((err as Error)?.message ?? err) }); }
};
