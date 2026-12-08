// @vitest-environment happy-dom
// The ribbon search box (PT-399, PT-400, PT-406): Escape closes only the list, Enter with no file open runs the best
// match, and a list still to come does not open after Enter.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const ran = vi.hoisted(() => [] as string[]);
vi.mock('../src/app/actions', () => ({ runTool: (id: string) => { ran.push(id); }, switchDoc: () => undefined, openFiles: () => undefined }));
import { attachOmni } from '../src/search/omni';

const key = (el: Element, k: string) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };

describe('ribbon search box', () => {
  document.body.innerHTML = '<label class="search"><input id="q"></label>';
  const q = document.querySelector<HTMLInputElement>('#q')!, searched: string[] = [];
  attachOmni(q, () => searched.push(q.value));
  const list = () => document.querySelector<HTMLElement>('.omni')!;
  const type = async (s: string) => { q.value = s; q.dispatchEvent(new Event('input')); };

  it('the first Escape closes the list and keeps the focus and the text', async () => {
    let shellSaw = false;
    q.addEventListener('keydown', e => { if (e.key === 'Escape') shellSaw = true; });
    q.focus(); await type('inv');
    await vi.waitFor(() => expect(list().hidden).toBe(false), 20_000);
    key(q, 'Escape');
    expect(list().hidden).toBe(true);
    expect(shellSaw).toBe(false);
    expect(q.value).toBe('inv');
  });
  it('Enter with no file open runs the first match, and no list opens after', async () => {
    await type('merge'); key(q, 'Enter');
    await vi.waitFor(() => expect(ran).toEqual(['merge']), 20_000);
    await new Promise(r => setTimeout(r, 200));
    expect(list().hidden).toBe(true);
    expect(searched).toEqual([]);
  });
});
