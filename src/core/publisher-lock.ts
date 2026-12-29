// A PDF is locked with a password (the "Standard" lock, which unlock.ts opens) or by something else: a publisher's DRM, or
// certificates given to certain people. Those open only in the program the publisher chose. The file is whole, but the
// reader can stumble over it, and it was then called damaged.
import { PDFDict, PDFName } from 'pdf-lib';
import { checkPdf } from './damage';
import { readingOf } from './reading';
import { lockInBytes } from './lock-kind';

/** The protection systems named to the person, by the mark each leaves in the file. */
const SYSTEMS: [RegExp, string][] = [[/^FOPN/i, 'FileOpen'], [/^Adobe\.APS$/, 'Adobe Rights Management'], [/^EBX_HANDLER$/, 'Adobe Digital Editions'], [/^MicrosoftIRM/, 'Microsoft Rights Management']];
/** A lock no password opens: given to certificate holders, or a publisher's DRM (`system`: its name, when known). */
export type PublisherLock = { by: 'certificate' } | { by: 'drm'; system?: string };

/** The lock on a PDF that no password opens; null for a plain, password-locked or really damaged one. */
export async function publisherLock(bytes: Uint8Array): Promise<PublisherLock | null> {
  let kind: string | undefined;
  try {
    const d = await readingOf(bytes), lock = d.context.lookup(d.context.trailerInfo.Encrypt), name = lock instanceof PDFDict ? lock.lookup(PDFName.of('Filter')) : undefined;
    if (name instanceof PDFName) kind = name.decodeText();
    /* (newer Microsoft protection: an ordinary page outside, and the document inside it as an encrypted file) */
    else if (!d.isEncrypted && d.context.enumerateIndirectObjects().length < 500 && d.context.enumerateIndirectObjects().some(([, o]) => { const ep = o instanceof PDFDict ? o.lookup(PDFName.of('EP')) : undefined, sub = ep instanceof PDFDict ? ep.lookup(PDFName.of('Subtype')) : undefined; return sub instanceof PDFName && /^MicrosoftIRM/.test(sub.decodeText()); })) kind = 'MicrosoftIRMServices';
    else if (!d.isEncrypted && await checkPdf(bytes) === 'ok') return null;
  } catch { /* looked for in the bytes, below */ }
  kind ??= lockInBytes(bytes);
  if (kind === undefined || kind === 'Standard') return null;
  return kind === 'Adobe.PubSec' ? { by: 'certificate' } : { by: 'drm', system: SYSTEMS.find(([mark]) => mark.test(kind))?.[1] };
}
