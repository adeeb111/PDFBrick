// Locked PDFs on open. Tax forms and many official files are encrypted with an owner password only: anyone may open
// them, but changing or printing is limited. Readers open them anyway; PDFBrick opens an unlocked working copy (its
// editing tools need the plain file), and a file that needs a password to open asks for it.
import { tryForms } from '../secure/password';
import { renderer } from './state';
import { askForm } from './form';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** Unlocked copies of files that needed a password to open: no crash copy is kept of these (it would be the file
 *  without its password, readable by anyone using this PC). */
export const passwordOpened = new WeakSet<Uint8Array>();

/** For an encrypted PDF: its unlocked bytes (asking for the password when it needs one to open), null when the person
 *  gave up, or undefined when the file is not encrypted (or is not a PDF pdf-lib can read at all; that error comes later). */
export async function unlockForOpen(f: { name: string; bytes: Uint8Array }): Promise<Uint8Array | null | undefined> {
  const { PDFDocument } = await import('pdf-lib');
  try { if (!(await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false })).isEncrypted) return undefined; } catch { return undefined; }
  const open = (pw?: string) => renderer.withDoc(f.bytes, async (e, doc) => {
    await e.removeEncryption(doc).toPromise();
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  }, pw);
  try {
    const out = await open();
    toast(t('{name} is locked against some changes by its author. PDFBrick opened a working copy; saving makes a new file and leaves the original as it is.', { name: f.name }));
    return out;
  } catch (e) {
    /* (3: not a file it can read. No password would open that; what is wrong is said by the opening itself) */
    if ((e as { reason?: { code?: number } })?.reason?.code === 3) return undefined;
    /* it needs a password to open */
  }
  for (let tries = 0; tries < 3; tries++) {
    const v = await askForm(t('{name} needs a password', { name: f.name }), [{ k: 'text', id: 'pw', label: tries ? 'That password did not open it. Try again' : 'Password to open it', value: '', password: true, required: true }], 'Open');
    if (!v) return null;
    try { const out = await tryForms(String(v.pw), open); passwordOpened.add(out); toast(t('{name} opened. Saving makes a new file without the password; the original keeps it.', { name: f.name })); return out; } catch { /* wrong password */ }
  }
  toast(t('{name} was not opened: the password did not open it.', { name: f.name }), 'bad');
  return null;
}

