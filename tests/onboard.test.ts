// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { issueUrl, reportProblem, systemLine } from '../src/onboard/report';
import { recentProblems } from '../src/app/dom';
import { NEWS } from '../src/onboard/whatsnew';

describe('Report a problem', () => {
  it('fills in the version, build and system, and the recent problems only when asked', () => {
    expect(systemLine()).toMatch(/^PDFBrick \d+\.\d+\.\d+(-beta\.\d+)? \([^)]+\) · browser · /);
    recentProblems.push('12:00:00 secret-budget.xlsx could not be read');
    const without = new URL(issueUrl('Saving loses colours', false));
    expect(without.searchParams.get('template')).toBe('bug.yml');
    expect(without.searchParams.get('title')).toBe('Saving loses colours');
    expect(without.searchParams.get('system')).toBe(systemLine());
    expect(without.toString()).not.toContain('secret-budget');
    expect(new URL(issueUrl('x', true)).searchParams.get('messages')).toContain('secret-budget.xlsx');
    expect(new URL(issueUrl('a&b', false)).searchParams.get('title')).toBe('a&b');
    expect(issueUrl('a', false)).toMatch(/^https:\/\/github\.com\/adeeb111\/PDFBrick\/issues\/new\?/);
  });
  it('the window shows everything that goes to GitHub as it opens, and says that it does', () => {
    recentProblems.length = 0; recentProblems.push('12:00:00 secret-budget.xlsx could not be read', '12:01:00 <b>two</b>');
    reportProblem();
    const w = document.querySelector('.report-wrap')!, said = w.textContent!;
    for (const [k, v] of new URL(issueUrl('My title', true)).searchParams) if (k !== 'template' && k !== 'title') expect(said).toContain(v);
    expect(w.querySelector<HTMLInputElement>('[data-probs]')!.checked).toBe(false);
    expect(said).toContain('GitHub receives it then'); expect(said).not.toContain('Nothing is sent');
    w.remove();
  });
  it('names a phone as a phone, not as the Mac or Linux its browser mentions', () => {
    const was = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    const as = (ua: string, touch = 5) => {
      Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: touch, configurable: true });
      return systemLine();
    };
    try {
      expect(as('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toContain(' · iPhone · ');
      expect(as('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toContain(' · Android · ');
      expect(as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15')).toContain(' · iPad · ');
      expect(as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 0)).toContain(' · macOS · ');
      expect(as('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 0)).toContain(' · Windows 10 or 11 · ');
      expect(as('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 0)).toContain(' · Linux · ');
    } finally {
      delete (navigator as unknown as Record<string, unknown>).userAgent; delete (navigator as unknown as Record<string, unknown>).maxTouchPoints;
      if (was && navigator.userAgent !== was.value) Object.defineProperty(navigator, 'userAgent', was);
    }
  });
  it("has notes for the coming version", () => { expect(NEWS['0.6.0'].length).toBeGreaterThan(3); });
});
