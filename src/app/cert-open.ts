// Opening a PDF that was locked for certain people's certificates: the person chooses their own certificate file and types
// its password, as Acrobat asks. Both are used here once and kept nowhere.
import { ask, askForm } from './form';
import { toast } from './dom';
import { rightsFromP, FULL, type Rights } from '../core/rights';
import type { KeptLock } from '../core/kept-lock';
import { CertUnlockError, openWithCertificate } from '../secure/cert-unlock';
import { t, tn } from '../i18n/i18n';

type Pick = (accept: string, multiple: boolean) => Promise<{ name: string; bytes: Uint8Array }[]>;

/** The plain document and what its author allows, or null when it was not opened (said here). `quiet`: the caller says what came of it. */
export async function openCertLocked(name: string, bytes: Uint8Array, pick: Pick, quiet = false): Promise<{ bytes: Uint8Array; rights: Rights; lock: KeptLock | null } | null> {
  if (!await ask(t('{name} is locked for certain people\'s certificates.\n\nChoose your certificate file (.p12 or .pfx) to open it. It stays on this device.', { name }), t('Choose a file'))) return null;
  let [file] = await pick('.p12,.pfx,application/x-pkcs12', false); if (!file) return null;
  for (let said = ''; ;) {
    const v = await askForm(file.name, [{ k: 'text', id: 'pw', label: 'Password of the certificate file', value: '', password: true }], 'Open', said || undefined, { also: t('Choose another file') });
    if (!v) return null;
    if (v.also) { const [other] = await pick('.p12,.pfx,application/x-pkcs12', false); if (other) { file = other; said = ''; } continue; }
    try {
      const o = await openWithCertificate(bytes, file.bytes, String(v.pw));
      if (!quiet) toast(o.lock ? t('{name} opened with your certificate. What you save stays locked for the same people.', { name }) : t('{name} opened with your certificate. Saving makes a new file without the lock; the original keeps it.', { name }));
      if (o.cut) toast(tn(o.cut, '{name}: {n} part of the file was cut short, so some of what it held is missing here. The file may be damaged.', '{name}: {n} parts of the file were cut short, so some of what they held is missing here. The file may be damaged.', { name }), 'bad');
      return { bytes: o.bytes, lock: o.lock, rights: o.permissions === null ? { ...FULL, source: 'pdf' } : rightsFromP(o.permissions) };
    } catch (e) {
      if (e instanceof CertUnlockError && ['certificate-file', 'not-recipient'].includes(e.code)) { said = `${e.message}.`; continue; }
      toast(t('{name} could not be opened: {reason}', { name, reason: e instanceof CertUnlockError ? `${e.message}.` : t('the file was changed or is damaged.') }), 'bad');
      return null;
    }
  }
}
