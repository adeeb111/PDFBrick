// Running a document's own tests (inspect/doc-tests.ts), and the gate in front of Print, Share and Save as: a document
// whose tests fail does not go out unless the person says to publish anyway, which is noted in the file.
import { controller, renderer, state, refresh } from './state';
import { esc } from './dom';
import { t, tn } from '../i18n/i18n';
import type { Test, Result, Tests } from '../inspect/doc-tests';

/** Each kind of test in words: [id, name, needs a value, an example value]. */
export const TEST_KINDS = (): [string, string, boolean, string][] => [
  ['totals', t('Totals add up'), false, ''], ['dates', t('Dates agree'), false, ''], ['refs', t('References point somewhere'), false, ''],
  ['section', t('Has this section'), true, t('Terms and conditions')], ['value', t('A value meets a condition'), true, 'Total <= 10,000'],
  ['contains', t('Contains this text'), true, ''], ['pages', t('Exactly this many pages'), true, '3'], ['min-pages', t('At least this many pages'), true, '1'],
  ['max-pages', t('At most this many pages'), true, '10'], ['max-size', t('No larger than (for example 5MB)'), true, '5MB'], ['fonts-embedded', t('Every font is in the file'), false, ''],
  ['no-javascript', t('No JavaScript'), false, ''], ['no-metadata', t('No hidden details (metadata)'), false, ''], ['signed', t('Signed'), false, ''], ['fields-filled', t('Every form field filled in'), false, ''],
];
export const testName = (x: Test) => TEST_KINDS().find(k => k[0] === x.k)?.[1] ?? x.k;

/* each version of a file's results, so the status bar, the tab and the gate read it once */
const runs = new WeakMap<Uint8Array, Promise<{ tests: Tests; results: Result[] }>>();

/** The file's tests and how each does on this version of it. */
export function runTests(bytes: Uint8Array): Promise<{ tests: Tests; results: Result[] }> {
  let job = runs.get(bytes);
  if (!job) {
    job = (async () => {
      const D = await import('../inspect/doc-tests');
      const tests = await D.readTests(bytes);
      if (!tests.tests.length) return { tests, results: [] };
      const reading = tests.tests.filter(x => !D.byCheck(x));
      const said = (k: string, v: Record<string, string | number>) => ({
        totals: tn(Number(v.n), 'A total does not add up (page {page})', '{n} totals do not add up (first on page {page})', v),
        dates: tn(Number(v.n), 'A date is given two ways (page {page})', '{n} dates are given two ways (first on page {page})', v),
        refs: tn(Number(v.n), 'A reference points nowhere (page {page})', '{n} references point nowhere (first on page {page})', v),
        section: t('No section called {name}', v),
        'value-missing': t('{label} is not in the document', v),
        value: t('{label} is {have}, needs {want}', v),
      } as Record<string, string>)[k] ?? k;
      const found = reading.length ? D.readingTests(reading, await (await import('../workspaces/check')).readForCheck(bytes), said) : new Map<Test, Result>();
      const { checkPdf } = await import('../terminal/check');
      const results: Result[] = [];
      for (const x of tests.tests) {
        if (found.has(x)) { results.push(found.get(x)!); continue; }
        try {
          const r = await checkPdf(bytes, new Map([[x.k, x.v === undefined ? [] : [x.v]]]), renderer);
          results.push({ test: x, ok: r.length > 0 && r.every(z => z.ok), why: r.filter(z => !z.ok).map(z => z.detail).join('; ') });
        } catch (e) { results.push({ test: x, ok: false, why: (e as Error).message }); }
      }
      return { tests, results };
    })();
    runs.set(bytes, job); job.catch(() => runs.delete(bytes));
  }
  return job;
}

/** Whether the document may go out (Print, Share, Save as). With failing tests, asks: fix first, or publish anyway
 *  (noted in the file, with what failed). */
export async function mayPublish(id: string, how: 'print' | 'share' | 'saveas'): Promise<boolean> {
  const bytes = controller.current(id).bytes;
  let got: Awaited<ReturnType<typeof runTests>>;
  try { got = await runTests(bytes); } catch { return true; }
  const bad = got.results.filter(r => !r.ok);
  if (!bad.length) return true;
  const answer = await new Promise<'fix' | 'anyway' | 'no'>(done => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog gate" role="alertdialog" aria-modal="true" aria-labelledby="gate-h"><h2 id="gate-h">${esc(tn(bad.length, '{n} test of this file fails', '{n} tests of this file fail'))}</h2>
      <ul class="gate-list">${bad.slice(0, 8).map(r => `<li><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg><span><b>${esc(testName(r.test))}</b>${r.test.v ? ` <span class="pill">${esc(r.test.v)}</span>` : ''}${r.why ? `<br><small>${esc(r.why)}</small>` : ''}</span></li>`).join('')}</ul>
      <div class="row"><button class="secondary press" data-a="anyway">${esc(how === 'print' ? t('Print anyway') : how === 'share' ? t('Share anyway') : t('Save anyway'))}</button><span class="grow"></span><button class="secondary press" data-a="no">${esc(t('Cancel'))}</button><button class="primary press" data-a="fix">${esc(t('Show the tests'))}</button></div></div>`;
    document.body.append(wrap);
    const end = (a: 'fix' | 'anyway' | 'no') => { wrap.remove(); removeEventListener('keydown', key, true); done(a); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); end('no'); } };
    addEventListener('keydown', key, true);
    wrap.addEventListener('click', e => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (a) end(a as 'fix'); });
    wrap.querySelector<HTMLElement>('[data-a="fix"]')!.focus();
  });
  if (answer === 'fix') { (await import('../workspaces/inspect')).showCheck(); return false; }
  if (answer !== 'anyway') return false;
  /* the file says it went out with these failing, and how */
  const D = await import('../inspect/doc-tests');
  if (!(await D.isSigned(bytes))) {
    const next = { tests: got.tests.tests, overrides: [...got.tests.overrides, { at: new Date().toISOString(), failed: bad.map(r => `${testName(r.test)}${r.test.v ? ` (${r.test.v})` : ''}`), how }] };
    await controller.apply(id, D.writeTests(next, t('Went out with failing tests'))).catch(() => undefined);
    refresh('doc', 'status');
  }
  return true;
}

/** For the status bar: how the open file does on its tests ("3/4"), or null when it has none (read lazily). */
export async function testsBadge(): Promise<{ ok: number; all: number } | null> {
  const id = state.activeDoc; if (!id) return null;
  try { const { results } = await runTests(controller.current(id).bytes); return results.length ? { ok: results.filter(r => r.ok).length, all: results.length } : null; } catch { return null; }
}
