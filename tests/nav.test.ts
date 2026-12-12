// @vitest-environment happy-dom
// Back and forward like Windows Explorer: screens visited come back in order, and Back first closes a full-screen view.
import { describe, it, expect } from 'vitest';
import { wireNav, goBack, goForward, backCrumb, canGoBack, type Place } from '../src/app/nav';

describe('back and forward', () => {
  let ws: Place = 'home';
  const fns: ((p: Set<string>) => void)[] = [];
  const refresh = () => fns.forEach(f => f(new Set(['workspace'])));
  const go = (w: Place) => { ws = w; refresh(); };
  wireNav(go, () => ws, fn => fns.push(fn));

  it('goes back and forward through the screens visited', () => {
    go('tools'); go('inspect');
    goBack(); expect(ws).toBe('tools');
    goBack(); expect(ws).toBe('home');
    expect(canGoBack()).toBe(false);
    goForward(); expect(ws).toBe('tools');
    go('settings'); goForward(); expect(ws).toBe('settings');   /* a new visit clears forward */
  });
  it('the start screen is a step of its own, and the arrows name places as the tabs do (PT-380, PT-381)', () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="ribbon"><button data-nav="back"></button><button data-nav="forward"></button></div>');
    go('home'); go('start'); go('tools');
    const b = document.querySelector<HTMLElement>('.ribbon [data-nav="back"]')!;
    expect(b.title).toBe('Back to Start screen (Alt+Left)');
    expect(b.getAttribute('aria-label')).toBe(b.title);
    goBack(); expect(ws).toBe('start');
    expect(b.title).toBe('Back to File (Alt+Left)');
    goBack(); expect(ws).toBe('home');
  });
  it('Back closes a full-screen view first, with its own close button', () => {
    const el = document.createElement('div'); el.className = 'sheetapp';
    el.innerHTML = `<header>${backCrumb('Sheets')}</header><button data-c="close">Close</button>`;
    el.querySelector('[data-c="close"]')!.addEventListener('click', () => el.remove());
    document.body.append(el);
    expect(el.querySelector('.crumbs')!.textContent).toBe('PDFBrickSheets');
    /* the separator is a drawn chevron that turns round in Arabic */
    expect(el.querySelector('.crumbs .crumb-sep.dirarrow')).not.toBeNull();
    const before = ws;
    (el.querySelector('[data-nav="back"]') as HTMLElement).click();
    expect(document.querySelector('.sheetapp')).toBeNull();
    expect(ws).toBe(before);
  });
  it('the mouse\'s back button during a presentation does not change the screen behind it', () => {
    go('home'); go('draw');
    const el = document.createElement('div'); el.className = 'present'; document.body.append(el);
    expect(canGoBack()).toBe(true);
    dispatchEvent(new MouseEvent('mouseup', { button: 3 }));
    expect(ws).toBe('draw');
    el.remove();
    dispatchEvent(new MouseEvent('mouseup', { button: 3 }));
    expect(ws).toBe('home');
  });
});
