import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { kindOf } from '../src/office/origin';

// Ctrl+S on a Word, PowerPoint or Excel file saves it back in place (office/origin.ts). The desktop app writes in place
// only the types src-tauri/src/files.rs lists in SAVES_IN_PLACE: a kind missing there failed at the first Ctrl+S.
const rust = readFileSync('src-tauri/src/files.rs', 'utf8');
const inPlace = new Set([...(/SAVES_IN_PLACE: &\[&str\] = &\[([^\]]*)\]/.exec(rust)?.[1] ?? '').matchAll(/"([a-z]+)"/g)].map(m => m[1]));

describe('Saving back in place', () => {
  it('every Office kind saved back in the page is saved in place by the desktop app', () => {
    for (const name of ['a.docx', 'a.pptx', 'a.xlsx']) {
      const k = kindOf(name);
      expect(k, name).toBeTruthy();
      expect(inPlace.has(k!), `${k} is missing from SAVES_IN_PLACE in src-tauri/src/files.rs`).toBe(true);
    }
    expect(inPlace.has('pdf')).toBe(true);
  });
});
