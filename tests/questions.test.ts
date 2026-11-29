import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { QUESTIONS } from '../src/tools/questions';
import { ABOUT } from '../src/tools/about';

// the registry imports app state, so its ids are read as text (as scripts/formats.ts does)
const TOOLS = [...fs.readFileSync('src/tools/registry.ts', 'utf8').matchAll(/t\(\{ id: '([^']+)'/g)].map(m => ({ id: m[1] }));

describe('Tools by question', () => {
  it('every tool answers at least one question, and every answer is a real tool', () => {
    const ids = TOOLS.map(t => t.id), used = new Set(QUESTIONS.flatMap(q => q.tools));
    expect(ids.filter(id => !used.has(id))).toEqual([]);
    expect([...used].filter(id => !ids.includes(id))).toEqual([]);
  });
  it('every tool has a description for its ?', () => {
    expect(TOOLS.filter(t => !ABOUT[t.id]).map(t => t.id)).toEqual([]);
  });
});
