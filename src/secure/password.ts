// Passwords and Unicode. The same word can be typed as different code points: "ä" as one letter (Windows) or as "a"
// and a joining dot (macOS keyboards, some pasted text). PDF 2.0 asks AES-256 passwords to be normalised (SASLprep,
// which folds with NFKC), so PDFBrick writes them that way, and on opening it tries the password as typed and then in
// each normal form, so files made by any app with any keyboard still open.

/** The password as a new file is locked with: NFKC, as PDF 2.0 asks. */
export const lockForm = (pw: string): string => pw.normalize('NFKC');

/** Every spelling of a typed password worth trying when opening, as typed first, none twice. */
export function openForms(pw: string): string[] {
  return [...new Set([pw, pw.normalize('NFKC'), pw.normalize('NFC'), pw.normalize('NFD')])];
}

/** Runs open with each spelling of the password in turn; the first that opens wins, else the first one's error. */
export async function tryForms<T>(pw: string, open: (pw: string) => Promise<T>): Promise<T> {
  let first: unknown;
  for (const p of openForms(pw)) {
    try { return await open(p); } catch (e) { first ??= e; }
  }
  throw first;
}
