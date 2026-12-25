// On a phone the copies of the work (core/recovery.ts) are its files: there is no disk to save to while typing, so a
// copy stays after a save or a close and is what Recent on the phone's home screen opens again.
import { recovery, type RecoveryMeta } from '../core/recovery';
import { controller } from './state';

const KEPT = 'kept:';
export const isKept = (key: string) => key.startsWith(KEPT);
export const newKept = () => `${KEPT}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** The phone screens are on (mobile/shell.ts mountMobile), so copies are kept as the phone's files. */
export const onPhone = () => typeof document !== 'undefined' && !!document.body?.classList?.contains('mobile');

/** Which copy an open document is: the same one for as long as it is open, and the one it was opened from. */
const keys = new Map<string, string>();
export const keptKey = (docId: string) => { let k = keys.get(docId); if (!k) keys.set(docId, k = newKept()); return k; };
export const joinKept = (docId: string, key: string) => { keys.set(docId, key); };
export const openedAs = (key: string) => controller.list().find(d => keys.get(d.id) === key)?.id;
export const keptOf = (docId: string) => keys.get(docId);

/** Files only opened and never changed: the newest are kept, the older ones make room. Changed work is never let go. */
const OPENED = 20;
export async function makeRoom() {
  const plain = (await recovery.list()).filter(m => m.plain && !openedAs(m.key)).sort((a, b) => b.at - a.at);
  for (const m of plain.slice(OPENED)) await recovery.remove(m.key);
}

const heard = new Set<(ok: boolean) => void>();
/** Told when a copy was written or taken away; false when one could not be written. */
export const onKept = (fn: (ok: boolean) => void) => { heard.add(fn); return () => { heard.delete(fn); }; };
export const keptChanged = (ok = true) => { for (const f of [...heard]) f(ok); };
/** What Recent shows, newest first. */
export const keptList = async (): Promise<RecoveryMeta[]> => (await recovery.list()).sort((a, b) => b.at - a.at);
export async function removeKept(key: string) { await recovery.remove(key); keptChanged(); }
