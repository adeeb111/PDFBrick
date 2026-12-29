// The rights a PDF's own lock leaves to someone who opens it without its owner's password (core/rights.ts).
import { PDFDict, PDFName, PDFNumber } from 'pdf-lib';
import { readingOf } from './reading';
import { t } from '../i18n/i18n';
import { FULL, refused, rightsFromP, type Rights, type What } from './rights';

/** FULL for a file with no lock, one that cannot be read, or a lock that is not a password's (its rules cannot be read). */
export async function pdfRights(bytes: Uint8Array): Promise<Rights> {
  try {
    const { context } = await readingOf(bytes), lock = context.lookup(context.trailerInfo.Encrypt);
    if (!(lock instanceof PDFDict)) return { ...FULL };
    const num = (k: string) => { const v = lock.lookup(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : undefined; };
    const name = lock.lookup(PDFName.of('Filter')), p = num('P');
    if (!(name instanceof PDFName) || name.decodeText() !== 'Standard' || p === undefined) return { ...FULL };
    /* (some programs write it as a number without a sign) */
    /* (bit 2 means everything only in a certificate's lock; here it is reserved and says nothing) */
    return rightsFromP(p & ~2, num('R'));
  } catch { return { ...FULL }; }
}

/** Why a file that is not open may not be used so, or ''. */
export async function refusedOf(bytes: Uint8Array, ...whats: What[]): Promise<string> {
  /* (one a rights server protects shows only its cover page here; what is inside opens in a tab) */
  if (await readingOf(bytes).then(d => d.catalog.has(PDFName.of('PDFBrickRights')), () => false)) return t('This document is protected by a rights server. Open it first.');
  const r = await pdfRights(bytes), no = whats.find(w => !r[w]);
  return no ? refused(no, r) : '';
}
