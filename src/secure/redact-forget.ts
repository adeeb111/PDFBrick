// Words taken out of a file for good also leave the app's own stores on this computer: the file's words in the search
// index of your folders and what Ask learned from it (both read again from the file as it is the next time), and the
// lines you typed to Ask that quote them. A store that could not be cleared is named in the check shown after, never passed over.
import { skeleton, type Wanted } from './find-elsewhere';

/** A store of the app's own that still has the words: the search index of your folders, or Ask's notes. */
export type Store = 'index' | 'ask';

/** Each store has this long (a database held by another window can wait for ever). */
const LIMIT = 10_000;
const within = <T>(work: () => Promise<T>, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('timed out')), ms); })]).finally(() => clearTimeout(timer));
};

/** Clears the removed words from the app's own stores. Gives the stores that could not be cleared (none: all were);
 *  never throws, so what was taken out of the file stands whatever they do. */
export async function forgetRedacted(path: string | undefined, words: Wanted[], ms = LIMIT): Promise<Store[]> {
  const failed = new Set<Store>();
  const said = words.filter(w => typeof w !== 'string' || skeleton(w).length >= 3);
  if (said.length) {
    const hit = (s: string) => said.some(w => (typeof w === 'string' ? skeleton(s).includes(skeleton(w)) : new RegExp(w.source, w.flags.replace('g', '')).test(s)));
    try { if (!(await import('../agent/thread')).forgetSaid(hit)) failed.add('ask'); } catch { failed.add('ask'); }
  }
  if (!path) return [...failed];
  await within(async () => (await import('../search/folders')).forgetIndexedFile(path), ms).catch(() => failed.add('index'));
  await within(async () => (await import('../agent/knowledge')).forgetFileKnow(path), ms).catch(() => failed.add('ask'));
  return (['index', 'ask'] as Store[]).filter(s => failed.has(s));
}
