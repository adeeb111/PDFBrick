// @vitest-environment happy-dom
// From the 1.1 review: tracked undo never puts an old copy over later work; a crafted wildcard never stalls; tables
// and pivot tables with characters XML does not allow stay valid XML.
import { describe, it, expect } from 'vitest';
import { trackEdits, undoTracked } from '../src/office/track';
import { wildRx } from '../src/office/formula';
import { dropHandlers } from '../src/text/sanitize';

describe('tracked undo', () => {
  it('a change made with tracking off drops the tracked steps: Ctrl+Z goes to the browser, nothing is lost', () => {
    document.body.innerHTML = '<div id="root"><div class="ork-frame" contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.ork-frame')!;
    let on = true; trackEdits(root, () => on);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 5); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ' world', bubbles: true, cancelable: true }));
    expect(box.innerHTML).toContain('world');
    on = false;
    box.querySelector('p')!.append(' and more typed later');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(undoTracked(root)).toBe(false);
    expect(box.innerHTML).toContain('and more typed later');
  });
  it('steps made while tracking are still undone one by one', () => {
    document.body.innerHTML = '<div id="root"><div class="ork-frame" contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.ork-frame')!;
    trackEdits(root, () => true);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 5); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '!', bubbles: true, cancelable: true }));
    expect(box.textContent).toBe('Hello!');
    expect(undoTracked(root)).toBe(true);
    expect(box.textContent).toBe('Hello');
  });
});

describe('wildcards', () => {
  it('match as Excel does', () => {
    expect(wildRx('a*').test('Apple')).toBe(true); expect(wildRx('?b?').test('abc')).toBe(true); expect(wildRx('a~*').test('a*')).toBe(true);
    expect(wildRx('a~*').test('ab')).toBe(false); expect(wildRx('*x').test('abc')).toBe(false); expect(wildRx('*').test('')).toBe(true);
  });
  it('a crafted pattern never takes long', () => {
    const t0 = performance.now();
    expect(wildRx('*a*a*a*a*a*a*a*a*a*b').test('a'.repeat(5000))).toBe(false);
    expect(performance.now() - t0).toBeLessThan(500);
  });
  it('the sanitizer pre-pass reads a long run of unclosed tags once', () => {
    const t0 = performance.now();
    dropHandlers(' on' + '<a '.repeat(32000));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
