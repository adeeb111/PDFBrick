// Round-3 backlog: Your files (files.ts): copies, thumbnails, the web preview, the totals table.
import { describe, it, expect, vi } from 'vitest';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false }));
vi.mock('../src/ui/hint', () => ({ hintBtn: () => '' }));
const { dupKey, keepThumbs, totalsRows } = await import('../src/library/files');
const { webPreview } = await import('../src/library/web-preview');

describe('Your files', () => {
  it('two files alike in their first 200,000 letters but not after are not copies (H9-6)', () => {
    const start = 'x'.repeat(200_000);
    const a = { name: 'a.pdf', units: [{ where: 'Page 1', text: start }, { where: 'Page 2', text: 'total 100' }] };
    const b = { name: 'b.pdf', units: [{ where: 'Page 1', text: start }, { where: 'Page 2', text: 'total 999' }] };
    expect(dupKey(a)).not.toBe(dupKey(b));
    expect(dupKey(a)).toBe(dupKey({ ...a, name: 'copy of a.pdf' }));
  });
  it('a thumbnail let go frees its picture (T8-2)', () => {
    const revoke = vi.fn(); vi.stubGlobal('URL', { ...URL, revokeObjectURL: revoke });
    const m = new Map([['a', 'blob:1'], ['b', 'blob:2'], ['c', 'blob:3']]);
    keepThumbs(m, 2);
    expect([...m.keys()]).toEqual(['b', 'c']);
    expect(revoke).toHaveBeenCalledWith('blob:1');
    vi.unstubAllGlobals(); vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  });
  it('the web preview loads no other page by itself (T9-1)', () => {
    const page = '<html><head><META HTTP-EQUIV="refresh" content="0;url=https://example.invalid/x"><meta http-equiv=refresh content="1"></head><body><p>Hi</p><script>alert(1)</script></body></html>';
    const out = webPreview(page);
    expect(out).not.toMatch(/refresh/i);
    expect(out).not.toMatch(/script/i);
    expect(out).toContain('<p>Hi</p>');
    expect(webPreview('<meta charset="utf-8">')).toBe('<meta charset="utf-8">');
  });
  it('the totals table says when files are left out (T9-7)', () => {
    const f = (amount?: number, dup?: number) => ({ s: { cat: 'invoice' as const, facts: { amount } }, dup });
    expect(totalsRows([f(1), f(2), f(3)], 2)).toMatchObject({ cut: true });
    expect(totalsRows([f(1), f(2), f(undefined), f(5, 1), f(5, 1)], 3)).toMatchObject({ cut: false });
    expect(totalsRows([f(1), f(2), f(undefined), f(5, 1), f(5, 1)], 3).rows.length).toBe(3);
  });
});
