// Locked PDFs on open. Tax forms and many official files are encrypted with an owner password only: anyone may open
// them, but changing or printing is limited. Readers open them anyway; PDFBrick opens an unlocked working copy (its
// editing tools need the plain file), and a file that needs a password to open asks for it.
import { tryForms } from '../secure/password';
import { readingOf } from '../core/reading';
import { renderer } from './state';
import { askForm } from './form';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** Unlocked copies of files that needed a password to open, and that password: Save puts it back, and no crash copy is kept of these (it would be the file
 *  without its password, readable by anyone using this PC). */
export const passwordOf = new WeakMap<Uint8Array, string>();
/** Unlocked copies of files opened with the password that changes their permissions: nothing is held back in them. */
export const ownerOpened = new WeakSet<Uint8Array>();

/** An encrypted PDF without its locks, as a copy: undefined when it is not encrypted (or cannot be read at all; that
 *  error comes later), null when `pw` (none: no password) does not open it. The one way in for the window, the command
 *  line, the AI door and the Terminal. */
async function unlockedCopy(bytes: Uint8Array, pw?: string): Promise<Uint8Array> {
  return renderer.withDoc(bytes, async (e, doc) => {
    const owner = await e.isOwnerUnlocked(doc).toPromise();
    await e.removeEncryption(doc).toPromise();
    const out = new Uint8Array(await e.saveAsCopy(doc).toPromise());
    if (owner) ownerOpened.add(out);
    return out;
  }, pw);
}
export async function withoutLocks(bytes: Uint8Array): Promise<Uint8Array | null | undefined> {
  try { if (!(await readingOf(bytes)).isEncrypted) return undefined; } catch { return undefined; }
  try { return await unlockedCopy(bytes); }
  catch (e) {
    /* (3: not a file it can read. No password would open that; what is wrong is said by the opening itself) */
    if ((e as { reason?: { code?: number } })?.reason?.code === 3) return undefined;
    return null;
  }
}
/** What is said of a file that opens without a password but is locked against changes. */
export const lockedSaid = (name: string) => t('{name} is locked against some changes by its author. PDFBrick opened a working copy; saving makes a new file and leaves the original as it is.', { name });

/** For an encrypted PDF: its unlocked bytes (asking for the password when it needs one to open), null when the person
 *  gave up, or undefined when the file is not encrypted (or is not a PDF pdf-lib can read at all; that error comes later). */
export async function unlockForOpen(f: { name: string; bytes: Uint8Array }): Promise<Uint8Array | null | undefined> {
  const out = await withoutLocks(f.bytes);
  if (out) toast(lockedSaid(f.name));
  if (out !== null) return out;
  const open = async (pw?: string) => { const out = await unlockedCopy(f.bytes, pw); if (pw) passwordOf.set(out, pw); return out; };
  for (let tries = 0; tries < 3; tries++) {
    const v = await askForm(t('{name} needs a password', { name: f.name }), [{ k: 'text', id: 'pw', label: tries ? 'That password did not open it. Try again' : 'Password to open it', value: '', password: true, required: true }], 'Open');
    if (!v) return null;
    try { const out = await tryForms(String(v.pw), open); toast(t('{name} opened. What you save keeps this password. To take it off, use Remove password.', { name: f.name })); return out; } catch { /* wrong password */ }
  }
  toast(t('{name} was not opened: the password did not open it.', { name: f.name }), 'bad');
  return null;
}

