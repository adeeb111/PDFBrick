// @vitest-environment happy-dom
// The start screen as a first-time user sees it (review S-14, S-15, R-B06): Open comes first in every view with its
// shortcut shown, every tile says what it does in a few words, headings run in order, and the welcome's note points
// where the Learn link really is.
import { describe, it, expect, vi, afterAll } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const toast = vi.fn();
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast }));

/* each mount starts loading parts of the start screen it does not wait for (the notes and reading rows, Ask's words,
   what's new): they are let finish before the file's test environment goes, or their loading fails after it */
afterAll(async () => {
  await Promise.all([import('../src/notes/notebook'), import('../src/reader/shelf'), import('../src/agent/talk'), import('../src/agent/voice'), import('../src/onboard/whatsnew'), import('../src/onboard/lessons'), import('../src/ui/settings')]);
  await new Promise(r => setTimeout(r, 50));
}, 30_000);

const words = (s: string) => s.trim().split(/\s+/).length;
async function mount(view?: string) {
  const { mountStart } = await import('../src/app/start');
  const { state } = await import('../src/app/state');
  if (view) state.prefs.view = view;
  document.body.innerHTML = '';
  const el = document.createElement('div'); document.body.append(el);
  mountStart(el);
  return el;
}

describe('S-14: Open on the start screen', () => {
  it('the first tile in every view is Open, with a folder icon and Ctrl+O shown', async () => {
    localStorage.setItem('pdfbrick.welcomed', '1');
    const { VIEWS } = await import('../src/ui/views');
    for (const v of VIEWS) {
      const el = await mount(v.id);
      const tile = el.querySelector<HTMLElement>('.strow:not(.strest) [data-tile]')!;
      expect(tile.dataset.tile, v.id).toBe('pdf');
      expect(tile.textContent, v.id).toContain('Open');
      const key = tile.querySelector<HTMLElement>('kbd')!;
      expect(key.textContent).toBe('Ctrl+O');
      /* (read as one name with a pause, not "OpenCtrl+O") */
      expect(tile.getAttribute('aria-label')).toBe('Open, Ctrl+O');
      for (let e: HTMLElement | null = key; e && e !== el; e = e.parentElement) expect(e.hidden).toBe(false);
      expect(tile.querySelector('svg.ico')).not.toBeNull();
    }
  });
});

describe('S-15: short descriptions', () => {
  it('every tile, Studios and Library included, says what it does in 8 words or fewer', async () => {
    const el = await mount('everyday');
    const hints = [...el.querySelectorAll('.sthints > div')].map(d => [d.querySelector('dt')!.textContent!, d.querySelector('dd')!.textContent!]);
    const named = hints.map(h => h[0]);
    expect(named).toContain('Studios');
    expect(named).toContain('Library');
    for (const [n, h] of hints) { expect(h.length, n).toBeGreaterThan(0); expect(words(h), `${n}: ${h}`).toBeLessThanOrEqual(8); }
  });
});

describe('R-B06: headings, periods and the welcome note', () => {
  it('descriptions end the same way (no closing period)', async () => {
    const el = await mount('everyday');
    for (const d of el.querySelectorAll('.sthints dd')) expect(d.textContent!.trim().endsWith('.'), d.textContent!).toBe(false);
  });
  it('headings start at h1 and never skip a level, with and without the welcome', async () => {
    for (const welcomed of [false, true]) {
      if (welcomed) localStorage.setItem('pdfbrick.welcomed', '1'); else localStorage.removeItem('pdfbrick.welcomed');
      const el = await mount('everyday');
      const levels = [...el.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h => Number(h.tagName[1]));
      expect(levels[0], String(welcomed)).toBe(1);
      expect(levels.filter(l => l === 1).length, String(welcomed)).toBe(1);
      for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], levels.join(',')).toBeLessThanOrEqual(1);
    }
  });
  it('picking a view says where Learn PDFBrick is (the footer, below), not under the tiles', async () => {
    localStorage.removeItem('pdfbrick.welcomed');
    const el = await mount('everyday');
    expect(el.querySelector('.stfoot [data-learn]')).not.toBeNull();
    el.querySelector<HTMLElement>('[data-welcome="office"]')!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled(), { timeout: 5000 });
    const said = String(toast.mock.calls.at(-1)![0]);
    expect(said).not.toMatch(/under the tiles/i);
    expect(said).toMatch(/bottom/i);
  });
});
