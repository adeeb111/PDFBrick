// @vitest-environment happy-dom
// Round-3 backlog, formats group: a diagram, ODT or picture that fails to open is said plainly, never with the
// engine's own words (T72-1, T73-2, T110-2 and the relay T74-20, T75-24, T76-40 name).
import { describe, it, expect, vi } from 'vitest';

const toasts: string[] = [];
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (s: string) => { toasts.push(s); } }));
vi.mock('../src/formats/diagrams', async orig => ({
  ...(await orig<object>()),
  readSvgShapes: () => { throw new RangeError('Maximum call stack size exceeded'); },
  readExcalidraw: () => { throw new TypeError("Cannot read properties of null (reading 'isDeleted')"); },
}));

describe('openMore failures', () => {
  it('a stack overflow is "nested too deeply"', async () => {
    const { openMore } = await import('../src/formats/open-more');
    expect(await openMore({ name: 'deep.svg', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>') })).toBe(false);
    expect(toasts.at(-1)).toMatch(/nested too deeply/);
    expect(toasts.at(-1)).not.toMatch(/Maximum call stack/);
  });
  it('a slip inside a damaged file is "damaged or cut short"', async () => {
    const { openMore } = await import('../src/formats/open-more');
    expect(await openMore({ name: 'x.excalidraw', bytes: new TextEncoder().encode('{}') })).toBe(false);
    expect(toasts.at(-1)).toMatch(/damaged or cut short/);
  });
});
