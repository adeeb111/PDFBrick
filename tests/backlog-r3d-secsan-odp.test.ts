// @vitest-environment happy-dom
// Backlog round 3, decided (secsan group): an OpenDocument presentation opens from Open (made into a PDF by Office or
// LibreOffice, as Word or PowerPoint to PDF does), and an OpenDocument zip is never a comic book (T44-1).
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';

const converted: string[] = [], opened: string[] = [], toasts: string[] = [];
vi.mock('../src/office/own-pdf', () => ({ toPdf: async (name: string) => { converted.push(name); return { bytes: new Uint8Array([37, 80, 68, 70]), engine: 'office' }; } }));
vi.mock('../src/app/actions', () => ({ openFiles: async (fs: { name: string }[]) => { opened.push(...fs.map(f => f.name)); return ['id1']; } }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (s: string) => { toasts.push(s); } }));

/** An OpenDocument zip as LibreOffice writes one: the mimetype part first, stored. */
const odf = (type: string, parts: Record<string, Uint8Array>) => zipSync({ mimetype: [strToU8(`application/vnd.oasis.opendocument.${type}`), { level: 0 }], ...parts });
const pics = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`Pictures/${i}.png`, new Uint8Array([137, 80, 78, 71, i])]));

describe('OpenDocument presentations from Open (T44-1)', () => {
  it('the registry knows .odp, and its contents are not taken for a comic book', async () => {
    const R = await import('../src/formats/registry');
    expect(R.formatOf('Deck.ODP')?.id).toBe('odp');
    /* a photo-heavy presentation, even without its content part listed */
    const deck = odf('presentation', pics(25));
    expect(R.zipKind(deck)).toBeUndefined();
    expect(R.looksLike(R.formatOf('a.odp')!, deck)).toBe(true);
    expect(R.sniff(deck)).toBeUndefined();
    /* a plain zip of pictures is still a comic book */
    expect(R.zipKind(zipSync(pics(25)))).toBe('cbz');
  });

  it('Open hands it to the Office converter and opens the PDF', async () => {
    const M = await import('../src/formats/open-more');
    const f = { name: 'Deck.odp', bytes: odf('presentation', { 'content.xml': strToU8('<x/>') }) };
    expect(M.isMore(f.name, f.bytes)).toBe(true);
    const ok = await M.openMore(f);
    expect(toasts).toEqual([]);
    expect(ok).toBe(true);
    expect(converted).toEqual(['Deck.odp']);
    expect(opened).toEqual(['Deck.pdf']);
  });
});
