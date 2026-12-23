import { describe, it, expect } from 'vitest';
import { classify, emptyLearned, factsOf, fixSender, forgetSender, renameLearned, learn, forgetCat, namedAt } from '../src/library/sort';

const f = (name: string, text = '', path = `C:/d/${name}`) => ({ path, name, text });
const bill = (n: number) => f(`bill-${n}.pdf`, `Dated 2026-0${n}-02\nNorthwind Power Ltd.\nAccount 88\nTotal due $1${n}0.00`);

describe('senders set by hand', () => {
  it('the rules read this layout wrong', () => {
    expect(factsOf(bill(1).text).party).toBe('Dated 2026-01-02');
  });
  it('a fix holds for the file and teaches the rest', () => {
    const l = fixSender(emptyLearned(), { path: bill(1).path, read: 'Dated' }, 'Northwind Power Ltd.');
    const one = classify(bill(1), l), two = classify(bill(2), l);
    expect(one.facts.party).toBe('Northwind Power Ltd.');
    expect(one.fromFixed).toBe(true);
    expect(two.facts.party).toBe('Northwind Power Ltd.');
    expect(two.fromFixed).toBe(true);
  });
  it('a file that names a known sender near its top is from it', () => {
    const l = fixSender(emptyLearned(), { path: 'C:/d/x.pdf' }, 'Contoso Mobile');
    expect(classify(f('m.pdf', 'Your monthly statement\nContoso Mobile Inc.\nTotal $40.00'), l).facts.party).toBe('Contoso Mobile');
    expect(classify(f('n.pdf', 'From: Fabrikam Ltd.\nTotal $40.00'), l).facts.party).toBe('Fabrikam Ltd.');
  });
  it('short names count only as written', () => {
    expect(namedAt('Acme Canada bill', 'Acme')).toBe(0);
    expect(namedAt('reach the acme twice', 'Acme')).toBe(-1);
    expect(namedAt('contoso mobile', 'Contoso Mobile')).toBe(0);
    expect(namedAt('Contosomobile', 'Contoso')).toBe(-1);
  });
  it('a sender the rules read right stays', () => {
    const l = fixSender(emptyLearned(), { path: 'C:/d/x.pdf' }, 'Fabrikam Ltd.');
    const s = classify(f('n.pdf', 'From: Fabrikam Ltd.\nContoso Mobile mentioned below'), fixSender(l, { path: 'C:/d/y.pdf' }, 'Contoso Mobile'));
    expect(s.facts.party).toBe('Fabrikam Ltd.');
  });
  it('no sender, forget, and rename', () => {
    let l = fixSender(emptyLearned(), { path: bill(1).path, read: 'Dated' }, '');
    expect(classify(bill(1), l).facts.party).toBeUndefined();
    expect(classify(bill(2), l).facts.party).toBeUndefined();
    l = fixSender(emptyLearned(), { path: bill(1).path }, 'Northwind Power Ltd.');
    l = renameLearned(l, bill(1).path, 'C:/d/Northwind.pdf');
    expect(classify({ ...bill(1), path: 'C:/d/Northwind.pdf' }, l).fromFixed).toBe(true);
    l = forgetSender(l, 'C:/d/Northwind.pdf');
    expect(l.from).toEqual({});
    expect(l.senders).toEqual(['Northwind Power Ltd.']);
  });
  it('going back to what was read also takes back what the fix taught, unless another file still has the name', () => {
    const read = factsOf(bill(1).text).party, who = 'Northwind Power Ltd.';
    const back = { read, who };
    let l = fixSender(emptyLearned(), { path: bill(1).path, read }, who);
    expect(classify(bill(2), l).facts.party).toBe(who);
    l = forgetSender(l, bill(1).path, back);
    expect(classify(bill(1), l).facts.party).toBe(read);
    expect(classify(bill(1), l).fromFixed).toBeUndefined();
    expect(classify(bill(2), l).facts.party).toBe('Dated 2026-02-02');
    l = fixSender(fixSender(l, { path: bill(1).path, read }, who), { path: bill(2).path, read }, who);
    l = forgetSender(l, bill(1).path, back);
    expect(classify(bill(1), l).facts.party).toBe(read);
    expect(classify(bill(2), l).facts.party).toBe(who);
  });
  it('category learning keeps the senders', () => {
    let l = fixSender(emptyLearned(), { path: 'C:/d/x.pdf' }, 'Contoso Mobile');
    l = learn(l, f('a.pdf', 'tax slip'), 'u_taxes');
    l = forgetCat(l, 'u_taxes');
    expect(l.senders).toEqual(['Contoso Mobile']);
  });
});
