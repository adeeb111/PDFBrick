// Words taken out of a file for good also leave the app's own stores on this computer: the file's words in the search
// index of your folders and what Ask learned from it (both read again from the file as it is the next time), and the
// lines you typed to Ask that quote them.
import { skeleton, type Wanted } from './find-elsewhere';

export async function forgetRedacted(path: string | undefined, words: Wanted[]) {
  const said = words.filter(w => typeof w !== 'string' || skeleton(w).length >= 3);
  if (said.length) {
    const hit = (s: string) => said.some(w => (typeof w === 'string' ? skeleton(s).includes(skeleton(w)) : new RegExp(w.source, w.flags.replace('g', '')).test(s)));
    (await import('../agent/thread')).forgetSaid(hit);
  }
  if (!path) return;
  await (await import('../search/folders')).forgetIndexedFile(path).catch(() => undefined);
  await (await import('../agent/knowledge')).forgetFileKnow(path).catch(() => undefined);
}
