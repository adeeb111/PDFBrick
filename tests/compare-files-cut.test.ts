// @vitest-environment happy-dom
// Compare: Find and Only changes show at most 5,000 lines. When more match, a note says so, and F7 steps only through
// the changes on screen (it once counted every change and stopped moving past the 5,000th line) (T10-3).
import { it, expect } from 'vitest';
(globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} terminate() {} };
import { lineRows } from '../src/inspect/linediff';

const rowsOf = (n: number) => {
  /* every other line differs, so each change is a run of its own */
  const a = Array.from({ length: n }, (_, i) => `line ${i}`);
  const b = a.map((x, i) => (i % 2 ? `${x} changed` : x));
  return lineRows(a, b, { ignoreSpace: false, ignoreCase: false });
};
const shownRows = (html: string) => [...html.matchAll(/data-r="(\d+)"/g)].map(m => Number(m[1]));

it('Only changes past the limit: a note, and F7 steps only through what is shown', async () => {
  const { lineTable, SHOWN_MAX } = await import('../src/workspaces/compare-files');
  const rows = rowsOf(2 * SHOWN_MAX + 400);
  const { html, steps } = lineTable(rows, '', true);
  const on = new Set(shownRows(html));
  expect(on.size).toBe(SHOWN_MAX);
  expect(html).toContain('class="hint lcut"');
  expect(html).toMatch(/5,000 of 5,200/);
  expect(steps.length).toBe(SHOWN_MAX);
  for (const s of steps) expect(on.has(s)).toBe(true);
});

it('under the limit, no note; Find keeps only changes it shows as steps', async () => {
  const { lineTable } = await import('../src/workspaces/compare-files');
  const rows = rowsOf(40);
  const all = lineTable(rows, '', false);
  expect(all.html).not.toContain('lcut');
  expect(all.steps.length).toBe(20);
  /* "line 1" is in lines 1, 10-19: of them only 1, 11, 13, 15, 17 and 19 are changes */
  const f = lineTable(rows, 'line 1', false);
  expect(f.html).not.toContain('lcut');
  expect(f.steps).toEqual([1, 11, 13, 15, 17, 19]);
  for (const s of f.steps) expect(shownRows(f.html)).toContain(s);
});
