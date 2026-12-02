// Icons that point along the line (back, forward, undo, redo, previous and next page) turn round in Arabic, all by
// the one rule, and none is turned round by hand (that would point it the wrong way once the rule applies too).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { icons } from '../src/ui/icons';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('direction icons', () => {
  it('back, forward, undo and redo carry the class that turns them round', () => {
    for (const k of ['back', 'forward', 'undo', 'redo'] as const) expect(icons[k], k).toContain('dirarrow');
    expect(src('src/styles.css')).toMatch(/\[dir="rtl"\] \.dirarrow/);
    expect(src('src/mobile/mobile.css')).toMatch(/\[dir="rtl"\] :is\([^)]*\.dirarrow/);
  });

  it('every undo and redo drawing, and the page arrows, are marked', () => {
    const undo = '<path d="M9 14 4 9l5-5"/>', redo = '<path d="m15 14 5-5-5-5"/>';
    for (const f of ['src/office/sheet.ts', 'src/workspaces/edit.ts', 'src/mobile/shell.ts', 'src/mobile/pageedit.ts', 'src/ui/icons.ts']) {
      const s = src(f);
      for (const line of s.split('\n')) if (line.includes(undo) || line.includes(redo)) expect(line, f).toMatch(/dirarrow|icd\(|pd\(/);
    }
    expect(src('src/workspaces/draw.ts')).not.toContain('scaleX(-1)');
    expect(src('src/workspaces/edit.ts')).toMatch(/data-nav="1"[^>]*>\$\{icd\(/);
  });
});
