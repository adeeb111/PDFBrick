/* A damaged page whose page box cannot be read (a bit flipped in its MediaBox) no longer stops Preflight's print
   check or PDF Detective: the page is said to be of another size, or passed over, and the rest is checked. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { preflight } from '../src/inspect/preflight';
import { investigate } from '../src/inspect/detective';

const file = () => new Uint8Array(readFileSync('tests/fixtures/damaged/13-bitflipped.pdf'));
const none = { toPromise: async () => [] };
const renderer = { withDoc: async (_b: unknown, fn: (e: unknown, d: unknown) => unknown) => fn({ getDocumentJavaScriptActions: () => none, getAttachments: () => none }, {}) } as never;

describe('Inspect on a page with no readable page box', () => {
  it('Preflight for print still runs', async () => {
    const r = await preflight(file(), 'print');
    expect(r.checks.length).toBeGreaterThan(0);
  });
  it('PDF Detective still runs', async () => {
    const r = await investigate(file(), renderer);
    expect(r.find(s => s.id === 'overview')).toBeTruthy();
  });
});
