/* One rule for a number written with one dot or comma before three digits ("1.234", "1,234"), shared by Your files and
   the Vault (money.ts) and by Ask (agent/ontology.ts), so one file's total is the same on every surface (round 3,
   T57-5): the mark this PC writes decimals with is the decimal point, and the other one groups thousands. "1.234" is
   1234 on a German or French PC and 1.234 on an English one; a leading 0 ("0.125") is always a decimal. */

let mark: '.' | ',' | undefined;
/** The mark this PC writes decimals with. */
export function decimalMark(): '.' | ',' {
  if (!mark) mark = new Intl.NumberFormat(undefined).formatToParts(1.5).find(p => p.type === 'decimal')?.value === ',' ? ',' : '.';
  return mark;
}
/** Set the mark (tests), or forget it so the PC's is read again. */
export function setDecimalMark(m?: '.' | ',') { mark = m; }

/** What "1.234" or "1,234" is worth (one to three digits, one mark, three digits); undefined for any other shape. */
export function oneGroup(t: string): number | undefined {
  const m = /^(\d{1,3})([.,])(\d{3})$/.exec(t);
  if (!m) return undefined;
  return m[1].startsWith('0') || m[2] === decimalMark() ? Number(`${m[1]}.${m[3]}`) : Number(m[1] + m[3]);
}
