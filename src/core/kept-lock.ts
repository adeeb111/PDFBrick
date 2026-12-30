// The lock an open document came with, so that saving puts it back: PDFBrick works on an unlocked copy. Kept in memory only,
// while the document is open.
export type KeptLock = { /** the password it was opened with */ password: string }
  | { /** the envelopes of the people it is locked for, and what is inside them (secure/cert-unlock.ts) */ envelopes: Uint8Array[]; seed: Uint8Array };

const kept = new Map<string, KeptLock>();
export const keepLock = (docId: string, lock: KeptLock) => { kept.set(docId, lock); };
export const lockOf = (docId: string): KeptLock | undefined => kept.get(docId);
export const forgetLock = (docId: string) => { kept.delete(docId); };
