// Packs a project away from the window (see packProject). The parts come in handed over, not copied.
import { packProject } from './manifest';

self.onmessage = (e: MessageEvent<Record<string, Uint8Array>>) => {
  try {
    const out = packProject(e.data);
    if ('zipped' in out) (self as unknown as Worker).postMessage(out, [out.zipped.buffer]);
    else (self as unknown as Worker).postMessage(out);
  } catch (err) { (self as unknown as Worker).postMessage({ error: err instanceof Error ? err.message : String(err) }); }
};
