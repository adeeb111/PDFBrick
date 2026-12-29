// What is said of a PDF its publisher protected (DRM). PDFBrick has no key to it, so it names the protection, says the
// file is not damaged, and offers Acrobat, where the publisher's add-on works, when Acrobat is on this PC.
import { toast } from './dom';
import { isTauri, fromDesktop } from './native';
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';

const call = async <T>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);

export const acrobatHere = () => (isTauri() ? call<boolean>('has_acrobat').catch(() => false) : Promise.resolve(false));
export const openInAcrobat = (path: string) => call('open_in_acrobat', { path }).catch(e => toast(fromDesktop(e), 'bad'));
/** Windows asks which program opens it. */
export const openWith = (path: string) => call('open_with', { path }).catch(e => toast(fromDesktop(e), 'bad'));

/** `path`: the file on this PC, when it was opened from there. */
export async function sayProtected(name: string, system?: string, path?: string) {
  const said = system
    ? t('{name} is protected with {system}, and PDFBrick has no key to it. It opens in a program with the {system} add-on. The file is not damaged.', { name, system })
    : t('{name} is protected by its publisher (DRM), and PDFBrick has no key to it. It opens in the program the publisher chose. The file is not damaged.', { name });
  const there = !!path && await acrobatHere(), other = !!path && isTauri() && !onLinux();
  toast(said, 'bad', there ? { label: t('Open in Acrobat'), run: () => void openInAcrobat(path!) } : other ? { label: t('Another app…'), run: () => void openWith(path!) } : undefined);
}
