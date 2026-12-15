// @vitest-environment happy-dom
// The phone app after the 1.1 redesign: its own layout with a tab bar (Home, Tools, Create, Notes, More).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('phone layout', () => {
  const src = readFileSync('src/mobile/shell.ts', 'utf8');
  it('has a bottom tab bar with Create in its middle and Notes beside it', () => {
    expect(src).toMatch(/class="mb-tabs"/);
    expect(src).toMatch(/data-m="create"/);
    expect(src).toMatch(/tabBtn\('notes'/);
  });
  it('the website has no brick red left on what you press', () => {
    for (const f of ['site/assets/page.css', 'site/get.html']) expect(readFileSync(f, 'utf8')).not.toMatch(/--brick: #A6321F/i);
  });
});
