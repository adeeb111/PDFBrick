// Which kind of lock a PDF has, from its bytes alone (no PDF library: the folder index asks it of every locked file).
const latin1 = new TextDecoder('latin1');
/** The entry that names the lock stands at the start or the end of a file; the lock itself can be anywhere. */
const ENDS = 4 * 1024 * 1024, STEP = 16 * 1024 * 1024, OVER = 64 * 1024;

/** The kind of lock, from the bytes alone: for a file the reader cannot read, or finds no pages or lock in. */
export function lockInBytes(b: Uint8Array): string | undefined {
  const ends = b.length <= 2 * ENDS ? latin1.decode(b) : `${latin1.decode(b.subarray(0, ENDS))}\n${latin1.decode(b.subarray(b.length - ENDS))}`;
  const entry = /\/Encrypt\s*(?:(\d+)\s+(\d+)\s+R|<<([\s\S]{0,4096}))/.exec(ends);
  if (!entry) return undefined;
  const kind = (s: string) => /\/Filter\s*\/([^\s/<>[\]()]+)/.exec(s)?.[1];
  if (entry[3] !== undefined) return kind(entry[3]);
  const object = new RegExp(`(?:^|[^\\d])${entry[1]}\\s+${entry[2]}\\s+obj\\b([\\s\\S]*?)endobj`);
  for (let at = 0; at < b.length; at += STEP) {
    const found = object.exec(latin1.decode(b.subarray(at, at + STEP + OVER)));
    if (found) return kind(found[1]);
  }
  return undefined;
}
