// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { LEARN } from '../src/tools/learn';
import { lead } from '../src/ui/rows';

describe('Learn pages', () => {
  it('every step icon has a picture (T6-8)', () => {
    const empty = Object.entries(LEARN).flatMap(([id, l]) => l.steps.filter(([icon]) => !/<path|<circle|<rect|<line|<poly|<ellipse/.test(lead(icon))).map(([icon]) => `${id}:${icon}`));
    expect(empty).toEqual([]);
  });
});
