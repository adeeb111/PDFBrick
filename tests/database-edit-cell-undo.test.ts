// Database Studio: a cell changed in the grid is one step for Undo, even when it is set to a new choice made there
// (the new choice and the cell were two changes, so Ctrl+Z took back only the cell); the importer reads SQLite's limits once.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/workspaces/database.ts', 'utf8');
const body = (name: string) => { const at = src.indexOf(`function ${name}(`); return src.slice(at, src.indexOf('\n}\n', at)); };

describe('Database grid cell editing', () => {
  it('makes one change, so one Undo takes it back', () => {
    const commit = body('editCell').slice(body('editCell').indexOf('const commit'));
    expect(commit.match(/\bchange\(/g)).toHaveLength(1);
    /* the new choice is added to the field in that same change */
    expect(commit).toMatch(/change\(b => \{[^\n]*ff\.options = /);
  });
  it('imports each module once where a file is brought in', () => {
    const lines = src.split('\n').filter(l => /await import\('\.\.\/database\/sqlite'\)/.test(l) && /MAX_ROWS/.test(l));
    expect(lines).toHaveLength(1);
  });
});
