// Round-3 backlog, Ask's times: what whenSaid reads in a question and what datesIn reads in a file.
import { describe, it, expect } from 'vitest';
import { whenSaid, datesIn } from '../src/agent/when';

/* Tuesday 8 December 2026, 3 pm */
const now = new Date(2026, 11, 8, 15, 0);
const day = (n: number) => new Date(n).toDateString();
const span = (q: string, at = now) => { const w = whenSaid(q, at); return w && [day(w.from), day(w.to), w.said]; };
const dates = (t: string, order: 'dmy' | 'mdy' = 'mdy') => datesIn(t, order).map(day);

describe('times said in a question', () => {
  it.each([
    /* T58-1: Sept and Mar */
    ['invoices in Sept 2026', ['Tue Sep 01 2026', 'Wed Sep 30 2026', 'in sept 2026']],
    ['invoices in Mar 2026', ['Sun Mar 01 2026', 'Tue Mar 31 2026', 'in mar 2026']],
    /* T59-2 */
    ['how much did we pay Acme in the last 2 years', ['Sun Dec 08 2024', 'Tue Dec 08 2026', 'the last 2 years']],
    /* T59-3 */
    ['invoices next month', ['Fri Jan 01 2027', 'Sun Jan 31 2027', 'next month']],
    ['contracts next year', ['Fri Jan 01 2027', 'Fri Dec 31 2027', 'next year']],
    /* T61-2 */
    ['invoices 2026', ['Thu Jan 01 2026', 'Thu Dec 31 2026', '2026']],
    /* T61-3, T77-4 */
    ['invoices from March 4, 2026', ['Wed Mar 04 2026', 'Wed Mar 04 2026', 'from march 4, 2026']],
    ['invoices from March 4', ['Wed Mar 04 2026', 'Wed Mar 04 2026', 'from march 4']],
    /* T61-4 */
    ['invoices dated 2026-03-04', ['Wed Mar 04 2026', 'Wed Mar 04 2026', '2026-03-04']],
    /* T61-15 */
    ['invoices tomorrow', ['Wed Dec 09 2026', 'Wed Dec 09 2026', 'tomorrow']],
    /* T62-2 */
    ['invoices since last Monday', ['Mon Dec 07 2026', 'Tue Dec 08 2026', 'since last monday']],
    /* T62-3 */
    ['invoices from 2 weeks ago', ['Sun Nov 22 2026', 'Sat Nov 28 2026', '2 weeks ago']],
    /* T62-4, T77-3 */
    ['invoices from Q1 2026', ['Thu Jan 01 2026', 'Tue Mar 31 2026', 'from q1 2026']],
    ['invoices this quarter', ['Thu Oct 01 2026', 'Thu Dec 31 2026', 'this quarter']],
    ['invoices from last quarter', ['Wed Jul 01 2026', 'Wed Sep 30 2026', 'last quarter']],
    ['sales in the first half of 2025', ['Wed Jan 01 2025', 'Mon Jun 30 2025', 'in the first half of 2025']],
    /* T62-5 */
    ['invoices from 2026-03', ['Sun Mar 01 2026', 'Tue Mar 31 2026', 'from 2026-03']],
    /* T63-5 */
    ['invoices from March last year', ['Sat Mar 01 2025', 'Mon Mar 31 2025', 'from march last year']],
    ['invoices from March this year', ['Sun Mar 01 2026', 'Tue Mar 31 2026', 'from march this year']],
    /* T63-6 */
    ['invoices since 2026', ['Thu Jan 01 2026', 'Tue Dec 08 2026', 'since 2026']],
    /* T64-6 */
    ['invoices in Feb. 2025', ['Sat Feb 01 2025', 'Fri Feb 28 2025', 'in feb. 2025']],
    /* T65-23 */
    ['invoices from 2025 to 2026', ['Wed Jan 01 2025', 'Thu Dec 31 2026', 'from 2025 to 2026']],
    ['invoices between 2025 and 2026', ['Wed Jan 01 2025', 'Thu Dec 31 2026', 'between 2025 and 2026']],
    /* T67-2, T82-10 */
    ['invoices before March 2026', ['Mon Jan 01 1900', 'Sat Feb 28 2026', 'before march 2026']],
    ['invoices after March 2026', ['Wed Apr 01 2026', 'Tue Dec 08 2026', 'after march 2026']],
    ['invoices until March 2026', ['Mon Jan 01 1900', 'Tue Mar 31 2026', 'until march 2026']],
    ['invoices after March', ['Wed Apr 01 2026', 'Tue Dec 08 2026', 'after march']],
    /* T68-15 */
    ['invoices from the previous 30 days', ['Sun Nov 08 2026', 'Tue Dec 08 2026', 'the previous 30 days']],
    /* T72-3, T74-5, T74-6 */
    ['invoices from 2025 march', ['Sat Mar 01 2025', 'Mon Mar 31 2025', 'from 2025 march']],
    ['invoices from March of 2025', ['Sat Mar 01 2025', 'Mon Mar 31 2025', 'from march of 2025']],
    ['invoices in the year 2025', ['Wed Jan 01 2025', 'Wed Dec 31 2025', 'in the year 2025']],
    /* T74-21 */
    ['invoices from the last two months', ['Thu Oct 08 2026', 'Tue Dec 08 2026', 'the last two months']],
    /* T79-12 */
    ['scans from the day before yesterday', ['Sun Dec 06 2026', 'Sun Dec 06 2026', 'the day before yesterday']],
    /* T79-13 */
    ['invoices from last weekend', ['Sat Dec 05 2026', 'Sun Dec 06 2026', 'last weekend']],
    ['invoices from the last fortnight', ['Tue Nov 24 2026', 'Tue Dec 08 2026', 'last fortnight']],
    /* T80-8, T81-10 */
    ['invoices since last week', ['Sun Nov 29 2026', 'Tue Dec 08 2026', 'since last week']],
    ['invoices since yesterday', ['Mon Dec 07 2026', 'Tue Dec 08 2026', 'since yesterday']],
    /* T80-9 */
    ['invoices from last night', ['Mon Dec 07 2026', 'Tue Dec 08 2026', 'last night']],
    ['scans from this morning', ['Tue Dec 08 2026', 'Tue Dec 08 2026', 'this morning']],
    /* T82-10 */
    ['invoices from 2026-03-04', ['Wed Mar 04 2026', 'Wed Mar 04 2026', 'from 2026-03-04']],
    ['invoices on Monday', ['Mon Dec 07 2026', 'Mon Dec 07 2026', 'on monday']],
    ['invoices before 2025', ['Mon Jan 01 1900', 'Tue Dec 31 2024', 'before 2025']],
    /* T83-10 */
    ['invoices next March', ['Mon Mar 01 2027', 'Wed Mar 31 2027', 'next march']],
    ['invoices next December', ['Wed Dec 01 2027', 'Fri Dec 31 2027', 'next december']],
    ['invoices by 2026', ['Mon Jan 01 1900', 'Thu Dec 31 2026', 'by 2026']],
    ['invoices until 2026', ['Mon Jan 01 1900', 'Thu Dec 31 2026', 'until 2026']],
    /* T84-3 */
    ['the day after tomorrow', ['Thu Dec 10 2026', 'Thu Dec 10 2026', 'the day after tomorrow']],
    ['due in two weeks', ['Tue Dec 08 2026', 'Tue Dec 22 2026', 'in two weeks']],
    ['scans from 3 days ago', ['Sat Dec 05 2026', 'Sat Dec 05 2026', '3 days ago']],
    ['invoices from a year ago', ['Wed Jan 01 2025', 'Wed Dec 31 2025', 'a year ago']],
    ['due a week today', ['Tue Dec 15 2026', 'Tue Dec 15 2026', 'a week today']],
  ])('%s', (q, want) => expect(span(q)).toEqual(want));

  it('takes a month off without running past its last day (T58-4)', () => {
    expect(span('the last 1 month', new Date(2026, 2, 31, 12))![0]).toBe('Sat Feb 28 2026');
    expect(span('the last 3 months', new Date(2026, 4, 31, 12))![0]).toBe('Sat Feb 28 2026');
  });
  it('a month in a company name is not a time (T58-5)', () => {
    expect(whenSaid('invoices from March & Co', now)).toBeNull();
    expect(whenSaid('how much did we pay August Systems', now)).toBeNull();
  });
  it('a slashed date in a question is a day (T83-10)', () => {
    const w = whenSaid('invoices from 03/04/2026', now)!;
    expect(w.said).toBe('from 03/04/2026');
    expect(w.to - w.from).toBe(864e5 - 1);
  });
  it('still leaves "may" the verb and stray numbers alone', () => {
    expect(whenSaid('you may combine them', now)).toBeNull();
    expect(whenSaid('what does the report say about 2030 targets', now)).toBeNull();
    expect(whenSaid('invoices over $2026 from acme', now)).toBeNull();
  });
});

describe('dates written in files', () => {
  it('numbers are read in this PC\'s order, as Your Files reads them (T55-3)', () => {
    expect(dates('03/04/2026', 'dmy')).toEqual(['Fri Apr 03 2026']);
    expect(dates('03/04/2026', 'mdy')).toEqual(['Wed Mar 04 2026']);
    expect(dates('25/04/2026', 'mdy')).toEqual(['Sat Apr 25 2026']);
  });
  it.each([
    /* T56-3, T78-7 */ ['03.04.2026', 'dmy', ['Fri Apr 03 2026']], ['due by 15.03.2026', 'dmy', ['Sun Mar 15 2026']],
    /* T73-5 */ ['03-04-2026', 'dmy', ['Fri Apr 03 2026']],
    /* T82-11 */ ['4-3-2026', 'dmy', ['Wed Mar 04 2026']],
  ] as const)('%s (%s)', (t, o, want) => expect(dates(t, o)).toEqual(want));
  it('a day that does not exist is no date (T56-4)', () => {
    expect(dates('February 30, 2026')).toEqual([]);
    expect(dates('02/31/2026')).toEqual([]);
    expect(dates('31/04/2026', 'dmy')).toEqual([]);
  });
  it.each([
    /* T57-3 */ ['15 mars 2026', 'Sun Mar 15 2026'], ['4 avril 2026', 'Sat Apr 04 2026'], ['15 ene 2026', 'Thu Jan 15 2026'], ['20 dic 2025', 'Sat Dec 20 2025'], ['1er mars 2026', 'Sun Mar 01 2026'],
    /* T58-1, T83-11 */ ['Sept 4, 2026', 'Fri Sep 04 2026'], ['Sept. 4, 2026', 'Fri Sep 04 2026'], ['4 Sept. 2026', 'Fri Sep 04 2026'],
    /* T58-2, T77-21, T74-4 */ ['2026-3-4', 'Wed Mar 04 2026'], ['2026-03-4', 'Wed Mar 04 2026'], ['2026/03/04', 'Wed Mar 04 2026'], ['2026.03.04', 'Wed Mar 04 2026'],
    /* T68-14 */ ['March fourth, 2026', 'Wed Mar 04 2026'],
    /* T79-14 */ ['4th of March 2026', 'Wed Mar 04 2026'], ['2026 March 4', 'Wed Mar 04 2026'], ['March the 4th, 2026', 'Wed Mar 04 2026'],
    /* T81-11 */ ['Dated 4-Mar-2026.', 'Wed Mar 04 2026'], ['Dated March-4-2026.', 'Wed Mar 04 2026'], ['Dated 2026-Mar-4.', 'Wed Mar 04 2026'], ["Dated Mar 4 '26.", 'Wed Mar 04 2026'], ['Dated 4-Mar-26.', 'Wed Mar 04 2026'],
    /* T82-11 */ ['the fourth of March, 2026', 'Wed Mar 04 2026'], ['March the fourth, 2026', 'Wed Mar 04 2026'], ['fourth March 2026', 'Wed Mar 04 2026'], ['2026, 4 March', 'Wed Mar 04 2026'], ['the twenty-first of March 2026', 'Sat Mar 21 2026'],
    /* T83-11 */ ['2026-03-04T10:30:00', 'Wed Mar 04 2026'], ['2026, March 4', 'Wed Mar 04 2026'],
    /* T85-1 */ ['Dated 04Mar2026.', 'Wed Mar 04 2026'], ['Dated 4Mar2026.', 'Wed Mar 04 2026'], ['Dated 2026Mar04.', 'Wed Mar 04 2026'], ['Dated 4Mar26.', 'Wed Mar 04 2026'],
  ])('%s', (t, want) => expect(dates(t)).toEqual([want]));
  it('does not read a count or a section number as a year', () => {
    expect(dates('On March 4, 12 boxes came')).toEqual([]);
    expect(dates('See section 4.3.26')).toEqual([]);
  });
});
