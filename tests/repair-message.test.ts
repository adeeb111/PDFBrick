// Repair PDF's message counts pages in good grammar: "(1 page)", not "(1 pages)" (seen in the running app on a
// one-page file), in English and in the languages with a singular.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { tn, useTable } from '../src/i18n/i18n';
import fr from '../src/i18n/fr.json';
import es from '../src/i18n/es.json';

vi.mock('../src/app/form', () => ({ ask: async () => true }));
import { run } from '../src/tools/optimize/repair';

async function pdf(pages: number) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage(); return d.save(); }
async function said(pages: number) {
  const bytes = await pdf(pages), toasts: string[] = [];
  const ctx = {
    docId: 'd1', docName: () => 'scan.pdf', controller: { current: () => ({ bytes }) },
    renderer: { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({ saveAsCopy: () => ({ toPromise: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }) }, {}) },
    openAsNew: async () => {}, toast: (m: string) => toasts.push(m), download: () => {}, pickFiles: async () => [],
  };
  await run(ctx as never);
  return toasts;
}

describe('Repair PDF message', () => {
  afterEach(() => useTable('en', {}));
  it('says 1 page and 3 pages', async () => {
    expect(await said(1)).toEqual(['scan.pdf: repaired copy opened as a new tab (1 page).']);
    expect(await said(3)).toEqual(['scan.pdf: repaired copy opened as a new tab (3 pages).']);
  });
  it('has the singular in French and Spanish', () => {
    const k = ['{name}: repaired copy opened as a new tab ({n} page).', '{name}: repaired copy opened as a new tab ({n} pages).'] as const;
    useTable('fr', fr as never); expect(tn(1, ...k, { name: 'a.pdf' })).toContain('(1 page)'); expect(tn(2, ...k, { name: 'a.pdf' })).toContain('(2 pages)');
    useTable('es', es as never); expect(tn(1, ...k, { name: 'a.pdf' })).toContain('(1 página)');
  });
});
