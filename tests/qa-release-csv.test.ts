// Release check round 2 (GPT, 2026-12-14): a CSV that PDFBrick writes reads back with the same cells.
import { it, expect } from 'vitest';
import { toDelimited, readTable, csvSafe } from '../src/office/delimited';
const roundTrip = (rows:string[][]) => readTable(new TextEncoder().encode('\ufeff'+toDelimited(rows.map(r=>r.map(csvSafe)))), 'export.csv').rows;
it('control: standard quoted comma, line break, and Unicode survive a CSV round trip',()=>{
 const rows=[['Name','Memo'],['Zoë','first,\nsecond']];expect(roundTrip(rows)).toEqual(rows);
});
it('CSV export must preserve two columns when cells contain semicolon lists',()=>{
 const rows=[['Group;Team;Unit','Count'],['A;B;C','17'],['D;E;F','23']];expect(roundTrip(rows)).toEqual(rows);
});
it('CSV export must preserve two columns when a field contains a tab',()=>{
 const rows=[['Group\tUnit','Count'],['A\tC','17'],['D\tF','23']];expect(roundTrip(rows)).toEqual(rows);
});
it('CSV export must retain a literal apostrophe at the start of a cell',()=>{
 const rows=[['Memo','Count'],["'@north",'17']];expect(roundTrip(rows)).toEqual(rows);
});
it('CSV export must retain the last explicitly quoted empty record',()=>{
 const fromFile = readTable(new TextEncoder().encode('Name\r\nAnn\r\n""'),'example.csv').rows;
 expect(fromFile).toHaveLength(3);expect(roundTrip(fromFile)).toEqual(fromFile);
});
