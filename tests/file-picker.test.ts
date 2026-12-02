// @vitest-environment happy-dom
// The browser's file picker on phones: Safari on iPhone opens it only straight from a tap. When the tap was used up
// (the app loaded code first), a fresh tap on "Choose a file" opens it instead of nothing happening.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { chooseFiles } from '../src/app/dom';

const setActivation = (isActive: boolean) => Object.defineProperty(navigator, 'userActivation', { value: { isActive }, configurable: true });
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('file picker', () => {
  it('opens at once while the tap is live, from an input in the page, and gives the chosen file', async () => {
    setActivation(true);
    const clicks = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      expect(document.body.contains(this)).toBe(true);
      Object.defineProperty(this, 'files', { value: [new File(['%PDF'], 'a.pdf')] });
      this.dispatchEvent(new Event('change'));
    });
    const files = await chooseFiles('.pdf', false);
    expect(clicks).toHaveBeenCalledOnce();
    expect(files.map(f => f.name)).toEqual(['a.pdf']);
    expect(document.querySelector('input[type=file]')).toBeNull();
  });

  it('asks for a fresh tap when the first was used up', async () => {
    setActivation(false);
    const clicks = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [new File(['x'], 'b.pdf')] });
      this.dispatchEvent(new Event('change'));
    });
    const p = chooseFiles('.pdf', true);
    expect(clicks).not.toHaveBeenCalled();
    const go = document.querySelector<HTMLButtonElement>('[data-go]')!;
    expect(go.textContent).toBe('Choose files');
    go.click();
    expect((await p).map(f => f.name)).toEqual(['b.pdf']);
    expect(document.querySelector('.dialog-wrap')).toBeNull();
  });

  it('one picker at a time: a second live ask answers the first with no files', async () => {
    setActivation(true);
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const first = chooseFiles('.pdf', false);
    const second = chooseFiles('.pdf', false);
    expect(await first).toEqual([]);
    expect(document.querySelectorAll('input[type=file]').length).toBe(1);
    document.querySelector<HTMLInputElement>('input[type=file]')!.dispatchEvent(new Event('cancel'));
    expect(await second).toEqual([]);
  });

  it('a live ask replaces a "Choose a file" still on screen', async () => {
    setActivation(false);
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const first = chooseFiles('.pdf', false);
    setActivation(true);
    void chooseFiles('.pdf', false);
    expect(await first).toEqual([]);
    expect(document.querySelector('.dialog-wrap')).toBeNull();
  });

  it('Cancel gives no files', async () => {
    setActivation(false);
    const p = chooseFiles('.pdf', false);
    document.querySelector<HTMLButtonElement>('[data-x]')!.click();
    expect(await p).toEqual([]);
  });
});
