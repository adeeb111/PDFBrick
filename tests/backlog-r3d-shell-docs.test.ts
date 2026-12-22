// @vitest-environment happy-dom
// Round-3 backlog, phase 2: the how-to, the product facts and Known limits say what the app does (H1-31, H6-1, H6-2,
// H6-6).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { limitsFor } from '../src/onboard/limits';

const howTo = readFileSync('HOW-TO-USE.md', 'utf8').replace(/\s+/g, ' ');
/* the window-only tools, read from the source so the test needs no workers */
const INTERACTIVE = new Set([...readFileSync('src/terminal/unattended.ts', 'utf8').match(/INTERACTIVE = new Set\(\[([^\]]*)\]/)![1].matchAll(/'([^']+)'/g)].map(m => m[1]));
const facts = JSON.parse(readFileSync('geo/products/pdfbrick.json', 'utf8')) as { privacy: string };

describe('the how-to and the facts', () => {
  it('say when the Windows app goes online, with no claim that it never does (H1-31)', () => {
    for (const text of [howTo, facts.privacy]) {
      expect(text).not.toMatch(/no network calls/);
      expect(text).toContain('goes online only when you ask it to');
    }
    expect(howTo).toMatch(/Check for updates\*\*, Research \(Find papers\), and an AI connection you set up/);
    expect(facts.privacy).toMatch(/Crossref and OpenAlex/);
  });

  it('give Undo its real reach (H6-1)', () => {
    expect(howTo).not.toContain('nothing is lost until you close the file');
    expect(howTo).toContain('through your last 30 changes (fewer for very large files)');
  });

  it('say that window tools are not commands, naming ones that really are window tools (H6-2)', () => {
    expect(howTo).not.toContain('Every tool is a command');
    expect(howTo).toContain('Most tools are commands');
    for (const id of ['annotate', 'sign', 'crop']) expect(INTERACTIVE.has(id)).toBe(true);
  });

  it('do not promise every Kindle book, and Known limits names the packing that is refused (H6-6)', () => {
    expect(howTo).toContain('Books (EPUB and most Kindle books)');
    expect(limitsFor('MOBI ebook').map(l => l.text).join(' ')).toContain('HUFF/CDIC');
    expect(readFileSync('TESTING.md', 'utf8')).toMatch(/MOBI ebooks:\*\*.*HUFF\/CDIC/);
  });
});
