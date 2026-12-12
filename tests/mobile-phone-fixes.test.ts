// @vitest-environment happy-dom
// Phone fixes: one Escape closes one thing, a sheet gives the focus back, a signature goes only where it was placed,
// the Save list and the Style panel close on a tap outside, a "not now" to installing says how to do it later, and
// the viewer draws its pages again for a turned phone.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const pages = [{ size: { width: 600, height: 800 } }, { size: { width: 600, height: 800 } }, { size: { width: 600, height: 800 } }];
const m = vi.hoisted(() => ({
  state: { activeDoc: 'd1', currentPage: 0, workspace: 'home', atStart: false, recoveryOffer: [] as unknown[] },
  rendered: [] as number[],
}));
vi.mock('../src/app/state', () => {
  const doc = { id: 'd1', name: 'a.pdf', cursor: 0, revisions: [{ id: 1, pageCount: 3, bytes: new Uint8Array(), label: '' }] };
  return {
    state: m.state,
    refresh: () => {},
    onRefresh: () => {},
    controller: { on: () => {}, list: () => [doc], get: () => doc, current: () => doc.revisions[0], apply: vi.fn() },
    renderer: {
      sync: async () => ({ doc: { pages } }),
      page: async (_id: string, _i: number, scale: number) => { m.rendered.push(scale); return 'data:image/png;base64,'; },
    },
  };
});

const { sheet } = await import('../src/mobile/shell');
const { toast } = await import('../src/app/dom');
const { openPageEdit } = await import('../src/mobile/pageedit');
const { closePopupsOnOutside } = await import('../src/ui/phonetop');
const { showInstall } = await import('../src/mobile/install');

const tick = () => new Promise(r => setTimeout(r, 0));
const esc = (el: Element) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

beforeEach(() => { document.body.innerHTML = ''; document.body.className = ''; });

describe('phone sheets', () => {
  it('one Escape closes the sheet only, not the newest toast as well', () => {
    toast('Saved.');
    sheet('Save', '<button data-k="a">A</button>', () => {});
    esc(document.querySelector('.mb-sheet')!);
    expect(document.querySelector('.mb-sheetwrap')).toBeNull();
    expect(document.querySelectorAll('.toasts .toast:not(.leaving)').length).toBe(1);
  });

  it('the focus goes back to the button that opened it', () => {
    const b = document.createElement('button'); document.body.append(b); b.focus();
    sheet('Save', '', () => {});
    expect(document.activeElement).toBe(document.querySelector('.mb-sheet'));
    esc(document.querySelector('.mb-sheet')!);
    expect(document.activeElement).toBe(b);
    b.focus();
    sheet('Save', '', () => {});
    document.querySelector<HTMLElement>('.mb-sheetwrap')!.click();
    expect(document.activeElement).toBe(b);
  });
});

describe('signing on a phone', () => {
  const sig = { src: 'data:image/png;base64,', w: 200, h: 80 };
  const sigsOn = () => document.querySelectorAll('.mb-edsvg [data-sig]').length;
  const go = async (e: string) => { document.querySelector<HTMLElement>(`[data-e="${e}"]`)!.click(); await tick(); await tick(); };

  it('the signature follows the page in view until it is moved, then stays on that page only', async () => {
    m.state.currentPage = 0;
    openPageEdit('sign', sig);
    await tick(); await tick();
    expect(sigsOn()).toBe(1);
    await go('next');
    expect(sigsOn()).toBe(1);
    await go('prev');
    expect(sigsOn()).toBe(1);
    /* a plain tap on it does not place it: it still follows the page in view */
    const art = document.querySelector<SVGSVGElement>('.mb-edsvg')!;
    art.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 800 }) as DOMRect;
    const tap = (x: number, y: number) => document.querySelector('.mb-edsvg [data-sig] image')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
    tap(10, 10); art.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await go('next');
    expect(sigsOn()).toBe(1);
    await go('prev');
    expect(sigsOn()).toBe(1);
    /* moved on the first page: it stays there, and the pages looked at after get none */
    tap(10, 10); art.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 60, clientY: 40 }));
    art.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await go('next');
    expect(sigsOn()).toBe(0);
    await go('next');
    expect(sigsOn()).toBe(0);
    await go('prev'); await go('prev');
    expect(sigsOn()).toBe(1);
  });
});

describe('the page editor in a right-to-left language', () => {
  it('keeps its page counter in reading order (1 / 3, not 3 / 1 in Arabic)', async () => {
    m.state.currentPage = 0;
    openPageEdit('mark');
    await tick();
    const b = document.querySelector('.mb-edpg b')!;
    expect(b.textContent).toBe('1 / 3');
    expect(b.getAttribute('dir')).toBe('ltr');
    document.querySelector<HTMLElement>('[data-e="cancel"]')!.click();
  });
});

describe('the link to PDFBrick for PC in Arabic', () => {
  it('goes into the mail as it is, without the isolates a right-to-left sentence puts round a value', async () => {
    const { useTable } = await import('../src/i18n/i18n');
    const { mailToPc, withLink } = await import('../src/mobile/shell');
    useTable('ar', { 'Download PDFBrick for Windows: {url}': 'نزّل PDFBrick لـ Windows: {url}', 'Download: {url}': 'نزّل: {url}', 'PDFBrick for my PC': 'PDFBrick لجهازي' });
    try {
      const body = decodeURIComponent(new URL(mailToPc()).searchParams.get('body') ?? mailToPc().split('body=')[1]);
      expect(body).toBe('نزّل PDFBrick لـ Windows: https://pdfbrick.com/get');
      expect(body).not.toMatch(/[\u2066-\u2069]/);
      expect(withLink('نزّل: {url}')).toBe('نزّل: https://pdfbrick.com/get');
    } finally { useTable('en', {}); }
  });
});

describe('a scan made on a phone', () => {
  it('does not send the person to a File tab the phone screens do not have', async () => {
    const { scannedNote } = await import('../src/phone/scan');
    document.body.classList.add('mobile');
    expect(scannedNote('3 pages scanned.', '')).toBe('3 pages scanned.');
    document.body.classList.remove('mobile');
    expect(scannedNote('3 pages scanned.', 'Left out as scanned twice: page 2 (the same as page 1).')).toBe('3 pages scanned. Left out as scanned twice: page 2 (the same as page 1). Save or share it from the File tab.');
  });
});

describe('the Save list and the Style panel on a phone', () => {
  beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); closePopupsOnOutside(); });

  it('a tap outside the Save list closes it; a tap inside does not', () => {
    document.body.innerHTML = '<button data-ph="save"></button><div class="phsave"><button data-ph="save-pdf"></button></div><main class="out"></main>';
    const list = document.querySelector<HTMLElement>('.phsave')!;
    list.querySelector('button')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(list.hidden).toBe(false);
    document.querySelector('.out')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(list.hidden).toBe(true);
  });

  it('Escape closes the Save list, then the Style panel, one at a time', () => {
    document.body.innerHTML = '<button data-ph="save"></button><div class="phsave"></div><button data-ph="format" aria-expanded="true"></button><aside class="drawpanel"></aside><main class="out" tabindex="0"></main>';
    document.body.classList.add('ph-format');
    const out = document.querySelector<HTMLElement>('.out')!;
    esc(out);
    expect(document.querySelector<HTMLElement>('.phsave')!.hidden).toBe(true);
    expect(document.body.classList.contains('ph-format')).toBe(true);
    esc(out);
    expect(document.body.classList.contains('ph-format')).toBe(false);
    expect(document.querySelector('[data-ph="format"]')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('a tap outside the Style panel closes it', () => {
    document.body.innerHTML = '<aside class="drawpanel"><button class="in"></button></aside><main class="out"></main>';
    document.body.classList.add('ph-format');
    document.querySelector('.in')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(document.body.classList.contains('ph-format')).toBe(true);
    document.querySelector('.out')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(document.body.classList.contains('ph-format')).toBe(false);
  });
});

describe('Save as an app, turned down', () => {
  it('says how to install from the browser menu instead of closing silently', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    (window as unknown as { __install?: unknown }).__install = Object.assign(new Event('beforeinstallprompt'), {
      prompt: () => Promise.resolve(), userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    showInstall();
    document.querySelector<HTMLButtonElement>('[data-k="go"]')!.click();
    await tick(); await tick();
    expect(document.querySelector('.mb-sheetwrap')).toBeNull();
    expect(document.querySelector('.toasts')?.textContent).toContain('browser\'s menu');
  });
});
