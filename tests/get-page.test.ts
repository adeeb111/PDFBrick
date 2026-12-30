// @vitest-environment happy-dom
// pdfbrick.com/get (site/get.html with its two scripts): what each visitor sees, and that nothing they did not want is downloaded.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(`site/${f}`, 'utf8');
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', PI = 'Mozilla/5.0 (X11; Linux aarch64)', PHONE = 'Mozilla/5.0 (Linux; Android 15) Mobile';
let got: string[] = [];
function visit(agent: string, hash = '') {
  document.body.innerHTML = /<main[\s\S]*<\/main>/.exec(read('get.html').replaceAll('__PDFBRICK_VERSION__', '1.3.0').replaceAll('__PDFBRICK_LINUX_VERSION__', '1.4.0-beta.1'))![0];
  got = []; for (const a of document.querySelectorAll('a')) a.click = () => { got.push(a.getAttribute('href')!); };
  Object.defineProperty(navigator, 'userAgent', { value: agent, configurable: true }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
  location.hash = hash; vi.stubGlobal('scrollTo', () => {}); Element.prototype.scrollIntoView = () => {};
  /* (each script as the page runs it) */
  for (const f of ['assets/send.js', 'assets/get.js']) (0, eval)(read(f));
}
const go = (hash: string) => { location.hash = hash; dispatchEvent(new Event('hashchange')); }, shown = () => ['onpc', 'onlinux', 'onphone'].filter(c => !document.querySelector<HTMLElement>(`.${c}`)!.hidden);
describe('the download page', () => {
  beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); location.hash = ''; });
  it('on Windows starts the download, unless Linux is asked for first; back shows Windows again', () => {
    visit(WINDOWS); expect(shown()).toEqual(['onpc']); vi.advanceTimersByTime(500); expect(got).toHaveLength(1);
    visit(WINDOWS); go('#linux'); vi.advanceTimersByTime(2000); expect(got).toEqual([]); expect(shown()).toEqual(['onlinux']); go(''); expect(shown()).toEqual(['onpc']);
  });
  it('on a Raspberry Pi shows the Linux files, its own first; to the AppImage that asks, the AppImage', () => {
    visit(PI); vi.advanceTimersByTime(500); expect(got).toEqual([]); expect(shown()).toEqual(['onlinux']); expect(document.querySelector('.onlinux [data-arch]')!.getAttribute('data-arch')).toBe('arm64');
    visit(PI, '#linux-appimage'); expect(shown()).toEqual(['onlinux']); expect(document.getElementById('linux-appimage')!.nextElementSibling!.className).toBe('sendlist');
  });
  it('asked for the Raspberry Pi, shows its file first and the small touch-screen version, which has no download yet', () => {
    visit(WINDOWS, '#linux-pi'); vi.advanceTimersByTime(2000); expect(got).toEqual([]); expect(shown()).toEqual(['onlinux']); expect(document.querySelector('.onlinux [data-arch]')!.getAttribute('data-arch')).toBe('arm64');
    expect(document.getElementById('linux-pi')!.textContent).toContain('no download yet'); expect(document.querySelector('#linux-pi a[download]')).toBeNull();
  });
  it('on a phone sends the link, with the Linux files too when asked for', () => {
    visit(PHONE); expect(shown()).toEqual(['onphone']); expect(document.querySelector('.onphone')!.textContent).toContain('Windows and Linux');
    go('#linux'); expect(shown()).toEqual(['onlinux', 'onphone']); expect(document.querySelector<HTMLAnchorElement>('[data-send=mail]')!.href).toContain('pdfbrick.com%2Fget%23linux');
  });
});
