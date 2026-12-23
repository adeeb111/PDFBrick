// @vitest-environment happy-dom
// Document lineage (library/lineage.ts): versions of one document, the sender's other documents, and what changed.
import { describe, it, expect, beforeEach } from 'vitest';
import { lineageOf, changes, stemName, markVersion, relinkPath, alike, type LDoc } from '../src/library/lineage';

const contract = (salary: string, extra = '') => `Employment Agreement between Example Company and the Employee.
Position: Network Engineer, Technical Support. Start date: 2024-01-15.
Base salary: ${salary} per year, paid every two weeks.
Vacation: 15 days per year. Probation: 3 months.
The employee works from the Ottawa office.${extra}`;
const d = (path: string, name: string, cat: string, date: string, text: string, party = 'Example Company'): LDoc => ({ path, name, cat, party, date, modified: Date.parse(date), text });
const docs = [
  d('C:\\e\\Contract_v1.pdf', 'Contract_v1.pdf', 'contract', '2024-01-02', contract('$95,000')),
  d('C:\\e\\Contract revised.pdf', 'Contract revised.pdf', 'contract', '2024-01-09', contract('$98,000')),
  d('C:\\e\\scan001.pdf', 'scan001.pdf', 'contract', '2024-01-12', contract('$98,000', ' Signed by both parties.')),
  d('C:\\e\\Salary letter.pdf', 'Salary letter.pdf', 'letter', '2025-04-01', 'Your base salary is now $104,000 from April 1, 2025.'),
  d('C:\\e\\T4 2025.pdf', 'T4 2025.pdf', 'tax', '2026-02-20', 'Statement of remuneration paid. Employment income 104,000.00'),
  d('C:\\e\\Lease.pdf', 'Lease.pdf', 'contract', '2024-03-01', 'Residential lease. Rent $2,150 per month.', 'Harbour Properties'),
];

describe('lineage', () => {
  beforeEach(() => localStorage.clear());
  it('finds the versions of a document by name and by shared text, oldest first', () => {
    const l = lineageOf(docs[2], docs);
    expect(l.versions.map(v => v.name)).toEqual(['Contract_v1.pdf', 'Contract revised.pdf', 'scan001.pdf']);
    expect(l.family.map(v => v.name)).toEqual(['T4 2025.pdf', 'Salary letter.pdf']);
  });
  it('keeps another sender and another kind out of the versions', () => {
    expect(lineageOf(docs[0], docs).versions.some(v => v.name === 'Lease.pdf')).toBe(false);
    expect(lineageOf(docs[5], docs).versions.map(v => v.name)).toEqual(['Lease.pdf']);
  });
  it('a version linked or unlinked by hand stays so, and follows a rename', () => {
    markVersion(docs[0].path, docs[3].path, true);
    expect(lineageOf(docs[0], docs).versions.map(v => v.name)).toContain('Salary letter.pdf');
    markVersion(docs[0].path, docs[2].path, false);
    expect(lineageOf(docs[0], docs).versions.map(v => v.name)).not.toContain('scan001.pdf');
    relinkPath(docs[3].path, 'C:\\e\\2025-04-01_Salary.pdf');
    const moved = docs.map(x => (x === docs[3] ? { ...x, path: 'C:\\e\\2025-04-01_Salary.pdf' } : x));
    expect(lineageOf(moved[0], moved).versions.map(v => v.path)).toContain('C:\\e\\2025-04-01_Salary.pdf');
  });
  it('names lose their version words', () => {
    expect(stemName('Contract_v2_signed_FINAL (1).pdf')).toBe('contract');
    expect(stemName('2026-01-04 Lease - revised.docx')).toBe('lease');
    expect(alike(contract('$1'), contract('$2'))).toBeGreaterThan(0.8);
  });
});

describe('what changed', () => {
  it('shows a changed line with the number that moved, and lines added', () => {
    const c = changes(docs[0].text, docs[2].text);
    const pay = c.find(x => x.kind === 'changed')!;
    expect(pay.from).toContain('$95,000'); expect(pay.to).toContain('$98,000');
    expect(pay.nums).toEqual([['$95,000', '$98,000']]);
    expect(c.find(x => x.kind === 'added')?.to).toBe('Signed by both parties.');
    expect(c).toHaveLength(2);
  });
  it('says nothing changed when only spacing or line breaks did', () => {
    expect(changes('Rent is $2,150.  Paid monthly.', 'Rent is $2,150.\nPaid monthly.')).toEqual([]);
  });
  it('a line taken out is said as taken out', () => {
    expect(changes('A clause one here. Probation: 3 months.', 'A clause one here.')).toEqual([{ kind: 'removed', from: 'Probation: 3 months.' }]);
  });
  it('puts changes with numbers first when there are many', () => {
    const was = Array.from({ length: 80 }, (_, i) => `Clause ${'abcdefghij'[i % 10]}${i} says words here.`).join('\n') + '\nFee is $10.';
    const now = Array.from({ length: 80 }, (_, i) => `Other ${i} line entirely different text.`).join('\n') + '\nFee is $12.';
    const c = changes(was, now, 10);
    expect(c).toHaveLength(10);
    expect(c[0].nums?.[0]).toEqual(['$10', '$12']);
  });
});

describe('lineage when the sender is misread', () => {
  it('still finds versions by their text, and keeps two same-named files from two companies apart', () => {
    const a = { path: 'a', name: 'Contract_v1.pdf', cat: 'contract', party: 'Dated 2024-01-02', date: '2024-01-02', modified: 1, text: 'Employment Agreement. Base salary: $95,000 per year. Vacation: 15 days.' };
    const b = { ...a, path: 'b', name: 'Contract signed.pdf', party: 'Dated 2024-01-12', date: '2024-01-12', text: 'Employment Agreement. Base salary: $98,000 per year. Vacation: 15 days. Signed.' };
    expect(lineageOf(a, [a, b]).versions.map(v => v.path)).toEqual(['a', 'b']);
    const r = { path: 'r', name: 'invoice.pdf', cat: 'invoice', party: 'Northline', modified: 1, text: 'Northline wireless bill for December, account 123, total 89.99' };
    const zeta = { path: 'x', name: 'invoice.pdf', cat: 'invoice', party: 'Zeta', modified: 2, text: 'Zeta internet statement, total 120.00, due January' };
    expect(lineageOf(r, [r, zeta]).versions.map(v => v.path)).toEqual(['r']);
  });
});

describe('senders and numbers as files give them', () => {
  it('a sender read with the next line is the same sender', async () => {
    const { partyMatch } = await import('../src/library/lineage');
    expect(partyMatch('Example Company Inc.', 'Example Company Inc. Employment Agreement')).toBe(true);
    expect(partyMatch('Example', 'Examplesoft Tyres')).toBe(false);
    expect(partyMatch('Zeta', 'Northline')).toBe(false);
  });
  it('a date moves as a whole date, after the money', () => {
    const c = changes('Date: 2024-01-09\nSalary: $95,000 per year', 'Date: 2024-01-12\nSalary: $98,000 per year');
    expect(c.map(x => x.nums)).toEqual([[['$95,000', '$98,000']], [['2024-01-09', '2024-01-12']]]);
  });
});
