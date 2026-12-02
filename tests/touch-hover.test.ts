// Phones keep :hover after a tap, so a hover look (a grey background) stays on what was tapped. Every hover look is
// inside @media (hover: hover), and the tap flash is off, in the app's and the website's styles.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/** Top-level rules (not inside an at-rule) whose selector has :hover. */
function looseHover(css: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0, inAt = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '{') {
      if (depth === 0) { const head = css.slice(start, i).trim(); if (head.startsWith('@')) inAt = 1; else if (/:hover/.test(head)) out.push(head); }
      depth++;
    } else if (c === '}') { depth--; if (depth === 0) { inAt = 0; start = i + 1; } }
    else if (c === ';' && depth === 0) start = i + 1;
  }
  void inAt;
  return out;
}
const styleOf = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const FILES: [string, string][] = [
  ['src/styles.css', readFileSync('src/styles.css', 'utf8')],
  ['src/ui/workspaces.css', readFileSync('src/ui/workspaces.css', 'utf8')],
  ['src/mobile/mobile.css', readFileSync('src/mobile/mobile.css', 'utf8')],
  ...['site/index.html', 'site/get.html', 'site/privacy.html'].map(f => [f, styleOf(readFileSync(f, 'utf8'))] as [string, string]),
];

describe('touch screens: no hover look left on what was tapped', () => {
  for (const [f, css] of FILES) it(`${f}: every :hover is inside @media (hover: hover)`, () => { expect(looseHover(css)).toEqual([]); });
  it('the tap flash is off in the app and on every site page', () => {
    for (const f of ['src/styles.css', 'site/index.html', 'site/get.html', 'site/privacy.html']) expect(readFileSync(f, 'utf8')).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
  });
});
