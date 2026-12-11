// @vitest-environment happy-dom
// Story: one database connection, Letter paper outside the US, blank lines in the photo book, the video's cut line
// (backlog round 3).
import { describe, it, expect, vi } from 'vitest';

const measure = { font: '', measureText: (s: string) => ({ width: s.length * 6 }) };

describe('photo book and video text', () => {
  it('a blank line between paragraphs stays in the photo book (T120-1)', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(measure as never);
    const { lines } = await import('../src/story/book');
    expect(lines('Para one\n\nPara two', 12, 499)).toEqual(['Para one', '', 'Para two']);
  });
  it("the video's last kept line fits its width with the … (T120-2)", async () => {
    const { wrap } = await import('../src/story/render');
    const out = wrap(measure as never, 'aaaaaaaaaa\nbbbbbbbbbb\ncccccccccc', 60, 2);
    expect(out.length).toBe(2);
    expect(out[1].endsWith('…')).toBe(true);
    expect(measure.measureText(out[1]).width).toBeLessThanOrEqual(60);
  });
});

describe('Story model', () => {
  it('Canada gets Letter paper (T1-13)', async () => {
    const { newStory } = await import('../src/story/model');
    const lang = vi.spyOn(navigator, 'language', 'get');
    lang.mockReturnValue('en-CA'); expect(newStory().paper).toBe('letter');
    lang.mockReturnValue('fr-FR'); expect(newStory().paper).toBe('a4');
    lang.mockRestore();
  });
  it('opens one database connection for the session (H9-20)', async () => {
    let opens = 0;
    const d = { transaction: () => { throw new Error('no store here'); }, close() {} };
    vi.stubGlobal('indexedDB', { open: () => { opens++; const r: { onsuccess?: () => void; result?: unknown } = { result: d }; queueMicrotask(() => r.onsuccess?.()); return r; } });
    const { loadStory } = await import('../src/story/model');
    await loadStory(); await loadStory(); await loadStory();
    expect(opens).toBe(1);
    vi.unstubAllGlobals();
  });
});

describe('Story editor', () => {
  it('dragging below the last scene marks the end of the list (T122-2)', async () => {
    const { dropMark } = await import('../src/story/model');
    expect(dropMark(0, 4, 5)).toEqual({ i: 4, after: true });
    expect(dropMark(0, 3, 5)).toEqual({ i: 4, after: false });
    expect(dropMark(4, 4, 5)).toBeNull();
    expect(dropMark(3, 1, 5)).toEqual({ i: 1, after: false });
  });
  it('seconds outside 1 to 30 are not kept (T122-3)', async () => {
    const { readSeconds } = await import('../src/story/model');
    expect(readSeconds('99')).toBeNull();
    expect(readSeconds('0')).toBeNull();
    expect(readSeconds('7.4')).toBe(7);
    expect(readSeconds('30')).toBe(30);
  });
});
