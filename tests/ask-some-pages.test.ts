// @vitest-environment happy-dom
// A request about some pages of a file (agent/understand.ts): a brick changes every page and Keep pages throws the others
// away, so "rotate page 2" must never become "rotate all, keep page 2".
import { describe, it, expect, beforeEach } from 'vitest';
import { understand, SOME_PAGES, COVER_PAGE } from '../src/agent/understand';
import { propose, remember } from '../src/agent/agent';
import { createEngine } from '../src/mindbot/engine';
import { remoteFrom, askFrom } from '../src/mindbot/remote';

const seen = async (q: string, ctx = {}) => { const u = await understand(q, ctx); return { ids: u.steps.map(s => s.step), which: u.steps.find(s => s.step === 'pages')?.params.which, asks: u.questions.includes(SOME_PAGES) }; };
beforeEach(() => localStorage.clear());

describe('some pages to change, the others to stay', () => {
  it.each([
    'Rotate page 2', 'watermark page 1', 'rotate the first page', 'rotate only page 2', 'compress pages 1-3', 'stamp page 2 as paid', 'stamp the last page paid',
    'make page 2 searchable', 'make the first 3 pages searchable', 'remove the comments on page 3', 'flatten page 4', 'fit page 2 to A4', 'reverse pages 2 to 5',
    'add page numbers to pages 2-5', 'number pages 3 to 9', 'add a blank page after page 2', 'make the last page dark', 'add a password to page 2',
    'rotate the odd pages', 'rotate the last 3 pages', 'rotate this page', 'rotate the sideways pages', 'watermark the landscape pages', 'turn the second and third pages',
    'rotate all pages except page 2', 'rotate everything but the first page', 'rotate page 2, keep the rest', 'rotate page 2 and keep the other pages as they are',
    'keep page 2 as it is and rotate the rest', "rotate them but don't keep page 2", 'rotate page 2 and page 5', 'keep pages 1-3 and rotate page 2', 'compress them and rotate page 2',
    'get page 2 rotated', 'mark page 2 as approved', 'translate page 2', 'turn page 2 sideways', 'rotate them and delete page 3',
  ])('"%s" plans nothing and says why', async q => {
    expect(await seen(q)).toEqual({ ids: [], which: undefined, asks: true });
  });

  it('what is said of some pages belongs to its own step, not to one for the whole file', async () => {
    const turned = await understand('rotate only landscape pages and compress');
    expect(turned.steps.map(s => s.step).sort()).toEqual(['compress', 'rotate']);
    expect(turned.steps.find(s => s.step === 'rotate')!.params.which).toBe('landscape');
    expect((await seen('compress and stamp the first page approved')).ids.sort()).toEqual(['compress', 'stamp']);
    const read = await seen('make them searchable, few pages are scans');
    expect(read.ids).toContain('ocr'); expect(read.asks).toBe(false);
    const cover = await understand('add a cover page and compress');
    expect(cover.steps.map(s => s.step)).toEqual(['compress']);
    expect(cover.questions).toContain(COVER_PAGE);
    /* still not planned: the other step changes pages too, or the pages named are its own */
    for (const q of ['rotate the landscape pages and watermark them', 'compress the landscape pages and rotate them', 'compress the first page and stamp it paid', 'some pages are crooked, rotate them'])
      expect(await seen(q), q).toEqual({ ids: [], which: undefined, asks: true });
  });

  it('what does not change pages is still planned', async () => {
    expect(await seen('combine them into one pdf and rotate page 2')).toEqual({ ids: ['combine'], which: undefined, asks: true });
  });

  it('a follow-up leaves the last flow as it was', async () => {
    const last = [{ step: 'watermark', params: { text: 'DRAFT' } }];
    expect(await seen('also rotate page 2', { last })).toEqual({ ids: ['watermark'], which: undefined, asks: true });
    expect(await seen('remove the watermark from page 1', { last })).toEqual({ ids: ['watermark'], which: undefined, asks: true });
  });

  it('a flow kept from an older version for the same words is not offered again', async () => {
    remember('rotate page 2', [{ step: 'rotate', params: { by: 90, which: 'all' } }, { step: 'pages', params: { which: '2' } }]);
    const p = await propose('rotate page 2');
    expect(p.steps).toEqual([]);
    expect(p.questions).toContain(SOME_PAGES);
  });
});

describe('pages to keep, and every page', () => {
  it.each([
    ['keep only page 2', ['pages'], '2'], ['extract pages 2-4', ['pages'], '2-4'], ['only the first page', ['pages'], '1'], ['keep page 2 and page 5', ['pages'], '2,5'],
    ['keep pages 2, 4, and 6', ['pages'], '2,4,6'], ['keep the first and last page', ['pages'], '1,last'], ['combine the first page of each into one pdf', ['pages', 'combine'], '1'],
    ['keep page 2 and rotate it', ['pages', 'rotate'], '2'], ['rotate page 2 and keep only page 2', ['rotate', 'pages'], '2'], ['extract pages 2-4 and compress them', ['pages', 'compress'], '2-4'],
    ['keep page 2 and delete the rest', ['pages'], '2'], ['keep only the first 2 pages and add page numbers', ['pages', 'numbers'], '1-2'],
  ])('"%s"', async (q, ids, which) => {
    const u = await seen(q);
    expect({ ...u, ids: [...u.ids].sort() }).toEqual({ ids: [...ids].sort(), which, asks: false });
  });

  it.each([
    ['rotate the pages to the left', ['rotate']], ['fit every page to A4', ['paper']], ['add page numbers', ['numbers']], ['add page numbers like Page 1 of 10', ['numbers']],
    ['number the pages from page 1', ['numbers']], ['watermark saying "page 2"', ['watermark']], ['set the title to Page 2', ['metadata']], ['stamp the first page paid', ['stamp']],
    ['reverse the page order', ['reverse']], ['add a blank page at the end', ['blank']],
  ])('"%s" is for the whole file', async (q, ids) => {
    expect(await seen(q)).toEqual({ ids, which: undefined, asks: false });
  });

  it('Rotate knows the landscape pages by itself', async () => {
    const u = await understand('rotate the landscape pages');
    expect(u.steps).toMatchObject([{ step: 'rotate', params: { which: 'landscape' } }]);
  });
});

describe('what Ask says', () => {
  const src = { docs: async () => [{ path: 'C:/f/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'Page 1', page: 1, text: 'The rent on the lease is $1,450.' }] }], attached: [], model: false } as never;
  const said = async (q: string) => (await createEngine(remoteFrom(src)).respond(askFrom(q, src))).reply as { kind: string; text?: string; steps?: { step: string }[] };
  it('says a plan cannot change some pages, instead of looking for it in the files', async () => {
    expect(await said('Rotate page 2')).toEqual({ kind: 'say', text: SOME_PAGES });
    expect(await said('can you watermark page 1 of the lease?')).toEqual({ kind: 'say', text: SOME_PAGES });
  }, 60_000);
  it('still plans keeping a page, and does not take a question for a request', async () => {
    expect(await said('keep only page 2')).toMatchObject({ kind: 'plan', steps: [{ step: 'pages', params: { which: '2' } }] });
    expect((await said('how do I rotate page 2?')).text).not.toBe(SOME_PAGES);
  }, 60_000);
});
