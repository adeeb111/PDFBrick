// Which kind of lock a PDF has, from its bytes alone (no PDF library: the folder index asks it of every locked file).
const latin1 = new TextDecoder('latin1');
/** The entry that names the lock stands at the start or the end of a file; the lock itself can be anywhere. */
const ENDS = 4 * 1024 * 1024, STEP = 16 * 1024 * 1024, OVER = 64 * 1024;

const kindOf = (lock?: string) => lock && /\/Filter\s*\/([^\s/<>[\]()]+)/.exec(lock)?.[1];
/** The kind of lock, from the bytes alone: for a file the reader cannot read, or finds no pages or lock in. */
export const lockInBytes = (b: Uint8Array): string | undefined => kindOf(lockText(b)) || undefined;
/** What a password's lock allows (its /P) and which kind it is (/R), or null: no such lock, or it does not say. */
export function limitsInBytes(b: Uint8Array): { p: number; r?: number } | null {
  /* (its strings, the keys, can hold any letters: they are left out) */
  const lock = lockText(b)?.replace(/\((?:\\[\s\S]|[^\\()])*\)/g, '()'); if (kindOf(lock) !== 'Standard') return null;
  const num = (name: string) => { const m = new RegExp(`/${name}\\s+([-+]?\\d+)`).exec(lock!); return m ? Number(m[1]) : undefined; }, p = num('P');
  return p === undefined ? null : { p, r: num('R') };
}
/** The lock's own entries, as they stand in the file. */
function lockText(b: Uint8Array): string | undefined {
  const ends = b.length <= 2 * ENDS ? latin1.decode(b) : `${latin1.decode(b.subarray(0, ENDS))}\n${latin1.decode(b.subarray(b.length - ENDS))}`;
  const entry = /\/Encrypt\s*(?:(\d+)\s+(\d+)\s+R|<<([\s\S]{0,4096}))/.exec(ends);
  if (!entry) return undefined;
  if (entry[3] !== undefined) return entry[3];
  const object = new RegExp(`(?:^|[^\\d])${entry[1]}\\s+${entry[2]}\\s+obj\\b([\\s\\S]*?)endobj`);
  for (let at = 0; at < b.length; at += STEP) {
    const found = object.exec(latin1.decode(b.subarray(at, at + STEP + OVER)));
    if (found) return found[1];
  }
  return undefined;
}
