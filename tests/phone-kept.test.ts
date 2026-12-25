// @vitest-environment happy-dom
// On a phone the copies of the work are its files (app/kept.ts): one lasting name a document, and only files that were
// opened and never changed make room for newer ones.
import { describe, it, expect, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, { key: string; name: string; at: number; size: number; plain?: boolean }>());
const open = vi.hoisted(() => [] as { id: string }[]);
vi.mock('../src/core/recovery', () => ({ recovery: { list: async () => [...store.values()], remove: async (k: string) => { store.delete(k); } } }));
vi.mock('../src/app/state', () => ({ controller: { list: () => open }, renderer: {}, state: {} }));
import { keptKey, joinKept, openedAs, makeRoom, keptList, isKept } from '../src/app/kept';
import { webAddress } from '../src/mobile/writer';
import { toolWords } from '../src/mobile/alltools';
import { bullets } from '../src/text/word';

describe('files kept on a phone', () => {
  it('a document keeps one name, and one opened from Recent keeps the name it had', () => {
    open.push({ id: 'a' }, { id: 'b' });
    expect(isKept(keptKey('a'))).toBe(true);
    expect(keptKey('a')).toBe(keptKey('a'));
    joinKept('b', 'kept:old');
    expect(keptKey('b')).toBe('kept:old');
    expect(openedAs('kept:old')).toBe('b');
  });
  it('changed work never makes room; the oldest files only opened do', async () => {
    for (let i = 0; i < 30; i++) store.set(`p${i}`, { key: `p${i}`, name: 'x.pdf', at: i, size: 1, plain: true });
    store.set('work', { key: 'work', name: 'mine.pdf', at: -1, size: 1 });
    await makeRoom();
    const left = (await keptList()).map(m => m.key);
    expect(left).toContain('work'); expect(left).toContain('p29'); expect(left).not.toContain('p0'); expect(left).toHaveLength(21);
  });
});
describe('a link typed on a phone', () => {
  it('takes a bare address and refuses words', () => {
    expect(webAddress('example.com/a')).toBe('https://example.com/a');
    expect(webAddress('http://example.com')).toBe('http://example.com');
    expect(webAddress('me@example.com')).toBe('mailto:me@example.com');
    expect(webAddress('not one')).toBe(''); expect(webAddress('javascript:alert(1)')).toBe('');
  });
});
describe('a list made from a slide’s points', () => {
  it('keeps their size', () => {
    document.body.innerHTML = '<div class="ork-frame" contenteditable="true"><p style="font-size:22px">One</p></div>';
    const f = document.querySelector<HTMLElement>('.ork-frame')!, at = (n: Node) => { const r = document.createRange(); r.setStart(n, 0); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
    f.focus(); at(f.querySelector('p')!.firstChild!);
    document.execCommand = ((c: string) => { if (c === 'insertUnorderedList') { f.innerHTML = '<ul><li>One</li></ul>'; at(f.querySelector('li')!.firstChild!); } return true; }) as typeof document.execCommand;
    document.queryCommandState = () => false;
    bullets();
    expect(f.querySelector('li')!.style.fontSize).toBe('22px');
  });
});
describe('All tools on a phone', () => {
  it('names a tool by its own words, else by its tooltip without the shortcut', () => {
    expect(toolWords('', 'Bold (Ctrl+B)')).toEqual({ name: 'Bold', hint: '' });
    expect(toolWords('', 'Increase font size (Ctrl+])')).toEqual({ name: 'Increase font size', hint: '' });
    expect(toolWords('Equation', 'Equation…')).toEqual({ name: 'Equation', hint: '' });
    expect(toolWords('Design', 'Design: fonts and colours')).toEqual({ name: 'Design', hint: 'Fonts and colours' });
    expect(toolWords('', 'More font options: all caps')).toEqual({ name: 'More font options', hint: 'All caps' });
  });
});
