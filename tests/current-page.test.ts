// @vitest-environment happy-dom
/* The current page in the reading view (src/workspaces/home.ts): a view that has just been left does not change it. */
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { state } from '../src/app/state';
import { trackNow } from '../src/workspaces/home';

describe('current page', () => {
  const view = (height: number) => {
    const v = document.createElement('div');
    v.innerHTML = [0, 1, 2].map(i => `<div class="page" data-i="${i}"></div>`).join('');
    Object.defineProperty(v, 'clientHeight', { value: height });
    [...v.children].forEach((p, i) => { Object.defineProperty(p, 'offsetTop', { value: height ? i * 800 : 0 }); Object.defineProperty(p, 'offsetHeight', { value: height ? 800 : 0 }); });
    return v;
  };
  it('follows the scroll, and stays when the view is gone', () => {
    state.workspace = 'home'; state.currentPage = 0;
    const v = view(600); document.body.append(v); v.scrollTop = 900;
    trackNow(v); expect(state.currentPage).toBe(1);
    v.remove(); v.scrollTop = 1700; trackNow(v); expect(state.currentPage).toBe(1);
    const hidden = view(0); document.body.append(hidden); trackNow(hidden); expect(state.currentPage).toBe(1);
    document.body.append(v); state.workspace = 'edit'; trackNow(v); expect(state.currentPage).toBe(1);
  });
});
