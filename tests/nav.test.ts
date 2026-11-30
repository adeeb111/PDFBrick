// @vitest-environment happy-dom
// Back and forward like Windows Explorer: screens visited come back in order, and Back first closes a full-screen view.
import { describe, it, expect } from 'vitest';
import { wireNav, goBack, goForward, backCrumb, canGoBack } from '../src/app/nav';
import type { Workspace } from '../src/app/state';

describe('back and forward', () => {
  let ws: Workspace = 'home';
  const fns: ((p: Set<string>) => void)[] = [];
  const refresh = () => fns.forEach(f => f(new Set(['workspace'])));
  const go = (w: Workspace) => { ws = w; refresh(); };
  wireNav(go, () => ws, fn => fns.push(fn));

  it('goes back and forward through the screens visited', () => {
    go('tools'); go('inspect');
    goBack(); expect(ws).toBe('tools');
    goBack(); expect(ws).toBe('home');
    expect(canGoBack()).toBe(false);
    goForward(); expect(ws).toBe('tools');
    go('settings'); goForward(); expect(ws).toBe('settings');   /* a new visit clears forward */
  });
  it('Back closes a full-screen view first, with its own close button', () => {
    const el = document.createElement('div'); el.className = 'sheetapp';
    el.innerHTML = `<header>${backCrumb('Sheets')}</header><button data-c="close">Close</button>`;
    el.querySelector('[data-c="close"]')!.addEventListener('click', () => el.remove());
    document.body.append(el);
    expect(el.querySelector('.crumbs')!.textContent).toBe('PDFBrick›Sheets');
    const before = ws;
    (el.querySelector('[data-nav="back"]') as HTMLElement).click();
    expect(document.querySelector('.sheetapp')).toBeNull();
    expect(ws).toBe(before);
  });
});
