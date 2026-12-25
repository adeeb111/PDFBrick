// @vitest-environment happy-dom
// The phone app after the 1.1 redesign: its own layout with a tab bar (Home, Tools, Files, More).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('phone layout', () => {
  const src = readFileSync('src/mobile/shell.ts', 'utf8');
  it('has a bottom tab bar, and what can be made on the home screen itself', () => {
    expect(src).toMatch(/class="mb-tabs"/);
    expect(src).toMatch(/class="mb-new"/);
    expect(src).toMatch(/class="mb-bigs"/);
    expect(src).toMatch(/tabBtn\('tab-files'/);
  });
  it('the website has no brick red left on what you press', () => {
    for (const f of ['site/assets/page.css', 'site/get.html']) expect(readFileSync(f, 'utf8')).not.toMatch(/--brick: #A6321F/i);
  });
});
