// @vitest-environment happy-dom
// The phone viewer: turned sideways, its pages are drawn again for the new width; closed, its page loader stops.
import { describe, it, expect, vi } from 'vitest';

const m = vi.hoisted(() => ({
  state: { activeDoc: 'd1' as string | null, currentPage: 0, workspace: 'home', atStart: false, recoveryOffer: [] as unknown[] },
  scales: [] as number[],
  observers: [] as { off: boolean }[],
}));
vi.mock('../src/app/state', () => {
  const doc = { id: 'd1', name: 'a.pdf', cursor: 0, revisions: [{ id: 1, pageCount: 2, bytes: new Uint8Array(), label: '' }] };
  return {
    state: m.state,
    refresh: () => {},
    onRefresh: () => {},
    controller: { on: () => {}, list: () => (m.state.activeDoc ? [doc] : []), get: () => doc, current: () => doc.revisions[0] },
    renderer: {
      sync: async () => ({ doc: { pages: [{ size: { width: 500, height: 700 } }, { size: { width: 500, height: 700 } }] } }),
      page: async (_id: string, _i: number, scale: number) => { m.scales.push(scale); return 'data:image/png;base64,'; },
    },
  };
});

/* a page loader that shows every page at once, and says when it was stopped */
class FakeObserver {
  rec = { off: false };
  constructor(private cb: (es: { isIntersecting: boolean; target: Element }[]) => void) { m.observers.push(this.rec); }
  observe(t: Element) { this.cb([{ isIntersecting: true, target: t }]); }
  unobserve() {}
  disconnect() { this.rec.off = true; }
}
vi.stubGlobal('IntersectionObserver', FakeObserver);

const { mountMobile } = await import('../src/mobile/shell');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('phone viewer', () => {
  it('draws the pages again at the new width when the phone turns, and stops its loader when closed', async () => {
    let width = 400;
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList?.contains('mb-pages') ? width : 0; } });
    mountMobile();
    await wait(20);
    expect(document.querySelector('.mob')!.getAttribute('data-screen')).toBe('viewer');
    const first = m.scales.length;
    expect(first).toBe(2);
    /* the same width again: nothing is drawn twice */
    dispatchEvent(new Event('resize'));
    await wait(260);
    expect(m.scales.length).toBe(first);
    width = 800;
    dispatchEvent(new Event('orientationchange'));
    await wait(260);
    expect(m.scales.length).toBe(4);
    expect(m.scales[3]).toBeGreaterThan(m.scales[1]);
    /* closed: home shows, and the page loader is stopped */
    m.state.activeDoc = null;
    document.dispatchEvent(new Event('pdfbrick:home'));
    await wait(20);
    expect(m.observers.at(-1)!.off).toBe(true);
  });
});

describe('phone Back on a full-screen part', () => {
  it('presses the part’s own Close (Workflow Studio’s is data-close); Scan takes the Escape and no toast closes with it', async () => {
    const { toast } = await import('../src/app/dom');
    const studio = document.createElement('div'); studio.className = 'studio';
    studio.innerHTML = '<header><button data-runlog>Run log</button><button data-close>Close</button></header>';
    let closed = 0; studio.querySelector('[data-close]')!.addEventListener('click', () => { closed++; studio.remove(); });
    document.body.append(studio); await wait(10);
    dispatchEvent(new PopStateEvent('popstate'));
    expect(closed).toBe(1);
    toast('Saved.');
    const scan = document.createElement('div'); scan.className = 'scanapp'; scan.setAttribute('role', 'dialog');
    scan.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); scan.remove(); } });
    document.body.append(scan); await wait(10);
    dispatchEvent(new PopStateEvent('popstate'));
    expect(document.querySelector('.scanapp')).toBeNull();
    expect(document.querySelectorAll('.toasts .toast:not(.leaving)').length).toBe(1);
  });
});
