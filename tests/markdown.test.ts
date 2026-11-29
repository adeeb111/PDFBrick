// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { markdownToHtml } from '../src/office/markdown';

describe('Markdown to Write', () => {
  it('maps headings, code fences, quotes and pictures', async () => {
    const h = await markdownToHtml('# Lab notes\n\nUse `show router bgp summary`.\n\n```json\n{"a":1}\n```\n\n> Check the MTU.\n\n![topology](t.png)\n\n| A | B |\n|---|---|\n| 1 | 2 |');
    expect(h).toContain('data-style="h1"');
    expect(h).toContain('data-code="json"');
    expect(h).toContain('data-style="quote"');
    expect(h).toContain('[topology]');
    expect(h).not.toContain('<img');
    expect(h).toContain('<table');
    expect(h).not.toContain('<code');
  });
});
