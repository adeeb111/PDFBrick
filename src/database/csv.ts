/* A table as a CSV file: names first, then each record. Text a spreadsheet would run as a formula (=1+1, +x, -x, @x)
   is guarded with a leading ' as spreadsheet apps expect (csvSafe), and a number in a field with a currency or unit
   keeps it (96.1 EUR, 5%), so the file reads back as it was. */
import { csvSafe } from '../office/delimited';
import { type Table, type Base, rawText, toText } from './model';

const quote = (s: string) => (/[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function csvOf(t: Table, base?: Base): string {
  const head = t.fields.map(f => f.name);
  const rows = t.rows.map(r => t.fields.map(f => {
    const v = r.v[f.id];
    return typeof v === 'number' && f.type !== 'check' ? (f.unit ? rawText(f, v, base) : String(v)) : toText(f, v, base);
  }));
  return [head, ...rows].map(r => r.map(c => quote(csvSafe(c))).join(',')).join('\r\n');
}
