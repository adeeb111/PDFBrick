// @vitest-environment happy-dom
// The reading view's layout (one page at a time, two side by side) comes on with the reading view, and says so once:
// it used to wait for the next change of the file, so the first highlight made the page jump.
import { describe, it, expect, vi } from 'vitest';
let on = false;
vi.mock('../src/reader/aids', () => ({ stopAll: () => undefined }));
const { state } = await import('../src/app/state');
const R = await import('../src/app/reader');

describe('the reading view', () => {
  it('tells the pages once when it comes on and once when it goes', () => {
    let told = 0; addEventListener('pb-reading', () => { told++; on = document.documentElement.hasAttribute('data-reading'); });
    const was = R.isReading(); R.apply(); R.apply(); const first = told;
    expect(first).toBe(was ? 1 : 0); expect(document.documentElement.hasAttribute('data-reading')).toBe(was);
    document.documentElement.toggleAttribute('data-reading', !was); R.apply(); R.apply();
    expect(told).toBe(first + 1); expect(on).toBe(was); expect(state).toBeTruthy();
  });
});
