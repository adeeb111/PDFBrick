// @vitest-environment happy-dom
// Backlog round 3 (agentC): the numbers that link documents (ontology.ts idsOf and refsOf) and the due date
// (dueOf): more labels, a number with no "No.", short codes, numbers never kept, a wider window and dates with no year.
import { describe, it, expect } from 'vitest';
import { factsOf, linked } from '../src/agent/ontology';
import type { Doc } from '../src/agent/find';

let n = 0;
const doc = (text: string, modified?: number): Doc => ({ path: `C:/i/${++n}/f.pdf`, name: 'f.pdf', modified, units: [{ where: 'Page 1', page: 1, text }] });
const ids = (text: string) => factsOf(doc(text)).ids;
const links = (a: string, b: string) => [...linked([doc(a), doc(b)]).keys()];
const due = (text: string, modified?: number) => { const t = factsOf(doc(text, modified)).due; return t === undefined ? undefined : new Date(t).toDateString(); };

describe('T61-10: a number with no "No." after a strong label', () => {
  it('reads "PO 12345", "Order 12345" and "Contract 98765"', () => {
    expect(ids('PO 12345')).toContain('12345');
    expect(ids('Order 12345')).toContain('12345');
    expect(ids('Contract 98765')).toContain('98765');
  });
  it('does not read a year or a quantity in a sentence', () => {
    expect(ids('Invoice 2026 summary')).toEqual([]);
    expect(ids('Please order 250 boxes.')).toEqual([]);
  });
});

describe('T74-22, T75-11, T76-17, T77-8, T79-9, T80-6, T81-8, T82-7, T83-7, T84-11: more labels', () => {
  it("reads each document's own number", () => {
    for (const label of ['Receipt', 'Quote', 'Claim', 'Delivery', 'Shipment', 'Ticket', 'Booking', 'Memo', 'Voucher', 'License', 'Licence', 'Permit', 'Application', 'Job', 'Serial',
      'Certificate', 'Warranty', 'Waybill', 'Consignment', 'Tracking', 'Estimate', 'Proposal', 'Agreement', 'Lease', 'Loan', 'Transaction', 'Payment', 'Cheque', 'Confirmation',
      'Reservation', 'Statement', 'Bill of lading', 'Credit note', 'Debit note', 'Docket', 'Manifest', 'Quotation', 'Authorisation', 'Approval', 'Requisition', 'Declaration',
      'Payslip', 'Coupon', 'Goods received note', 'Dispatch note', 'Packing list', 'Delivery note', 'Mortgage', 'Warrant', 'Bond', 'Promissory note', 'Letter of credit', 'Notice',
      'Deed', 'Title', 'Patent', 'Trademark', 'Power of attorney', 'Probate', 'Judgment', 'Summons', 'Guarantee', 'Circular', 'Letter', 'Facture', 'Commande', 'Service', 'Repair',
      'Work order', 'Folio', 'Transfer', 'Deposit', 'Withdrawal', 'Form', 'Report', 'Diploma', 'Affidavit', 'Subpoena', 'Petition', 'Exhibit', 'Schedule', 'Amendment', 'Revision', 'Entry'])
      expect(ids(`${label} No. X-123`), label).toContain('X-123');
  });
  it('links files that share a customer, project, batch or member number, without making them copies', () => {
    for (const label of ['Customer', 'Client', 'Supplier', 'Vendor', 'Employee', 'Student', 'Member', 'Project', 'Task', 'Grant', 'File', 'Batch', 'Lot', 'Part', 'Product', 'Asset',
      'Vehicle', 'Flight', 'Container', 'Parcel', 'Company', 'Charity', 'Membership', 'Subscription', 'Registration', 'Enrolment', 'Case'])
      expect(links(`Invoice. ${label} No. Q-778.`, `Letter. ${label} No. Q-778.`), label).toContain('q 778');
    expect(ids('Customer No. Q-778')).toEqual([]);
  });
});

describe('T78-15: short codes', () => {
  it('reads AWB, RMA, GRN, SO, WO, CN, DN and BL numbers in capitals', () => {
    for (const code of ['AWB', 'RMA', 'GRN', 'SO', 'WO', 'CN', 'DN', 'BL']) expect(ids(`${code} No. 55123`), code).toContain('55123');
    expect(ids('AWB 1234567')).toContain('1234567');
    expect(ids('I said so no 12345 times')).toEqual([]);
  });
});

describe('numbers that are the person\'s own are never kept', () => {
  it('leaves out identity, tax, bank and card numbers and secrets', () => {
    for (const s of ['Passport No. X1234567', 'Driving licence No. SMITH901', 'Tax reference No. 12345678', 'Card No. 4111111111', 'Bank account No. 12345678', 'PIN No. 4321', 'Security code No. 123'])
      expect(ids(s), s).toEqual([]);
  });
});

describe('T84-14, T57-4, T60-12: due dates', () => {
  it('reads a due date after each label', () => {
    for (const label of ['Deadline:', 'Pay by:', 'Payment date:', 'Payable by:', 'Maturity date:', 'Settlement date:', 'Date due:', 'Must be paid by', 'Payment deadline:', 'Payable before',
      'Due before', 'Renewal date:', 'Closing date:', 'Payable on:', 'Payable date:'])
      expect(due(`Invoice.\n${label} March 4, 2026`), label).toBe(new Date(2026, 2, 4).toDateString());
  });
  it('reads a date up to 40 characters after its label', () => {
    expect(due('Due date (see terms overleaf): March 4, 2026')).toBe(new Date(2026, 2, 4).toDateString());
  });
  it('reads a due date with no year in the year of the document', () => {
    expect(due('Invoice date: January 10, 2026.\nDue date: March 4')).toBe(new Date(2026, 2, 4).toDateString());
    expect(due('Invoice date: December 10, 2025.\nPayment due 15 January')).toBe(new Date(2026, 0, 15).toDateString());
    expect(due('Renewal date: March 4', new Date(2026, 0, 2).getTime())).toBe(new Date(2026, 2, 4).toDateString());
  });
  it('still reads nothing when a label has no date', () => {
    expect(due('Payment due upon receipt. Total: $500.00')).toBeUndefined();
  });
});
