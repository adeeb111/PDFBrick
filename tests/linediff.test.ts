import { describe, it, expect } from 'vitest';
import { lineRows, tally } from '../src/inspect/linediff';
import { diffWords } from '../src/inspect/diff';

describe('line compare', () => {
  const base = ['router bgp 65000', ' neighbor 10.0.0.1', '  peer-as 65001', ' exit', 'exit'];
  it('pairs a changed line and finds the words that differ', () => {
    const rows = lineRows(base, ['router bgp 65000', ' neighbor 10.0.0.1', '  peer-as 65002', ' exit', 'exit']);
    expect(tally(rows)).toEqual({ added: 0, removed: 0, changed: 1, same: 4 });
    const chg = rows.find(r => r.k === 'chg')!;
    expect(chg.k === 'chg' && chg.words.filter(w => w.k !== 'same').map(w => w.s)).toEqual(['65001', '65002']);
  });
  it('shows added and removed lines with their line numbers', () => {
    const rows = lineRows(base, ['router bgp 65000', ' neighbor 10.0.0.1', '  peer-as 65001', '  description core', ' exit']);
    expect(tally(rows)).toEqual({ added: 1, removed: 1, changed: 0, same: 4 });
    const rows2 = lineRows(base, [...base.slice(0, 3), '  description core', ...base.slice(3)]);
    expect(rows2.find(r => r.k === 'add')).toEqual({ k: 'add', b: { n: 4, text: '  description core' } });
  });
  it('can ignore spacing and case', () => {
    expect(tally(lineRows(['A  b'], ['a b'], { ignoreSpace: true, ignoreCase: true })).same).toBe(1);
    expect(tally(lineRows(['A  b'], ['a b'])).changed).toBe(1);
  });
  it('still merges word changes for Smart compare', () => {
    expect(diffWords(['a', 'b', 'c'], ['a', 'x', 'y', 'c'])).toEqual([{ k: 'same', s: 'a' }, { k: 'del', s: 'b' }, { k: 'add', s: 'x y' }, { k: 'same', s: 'c' }]);
  });
});

describe('long files with changes spread through them', () => {
  it('are matched line for line, not reported as all removed and added', () => {
    const a = Array.from({ length: 50_000 }, (_, i) => `line ${i}`);
    const b = a.slice();
    for (let i = 100; i < 50_000; i += 5000) b[i] = `changed ${i}`;
    b.splice(30_000, 0, 'inserted');
    const t = tally(lineRows(a, b));
    expect(t.changed).toBe(10);
    expect(t.added).toBe(1);
    expect(t.removed).toBe(0);
    expect(t.same).toBe(50_000 - 10);
  });
});
