// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { issueUrl, systemLine } from '../src/onboard/report';
import { recentProblems } from '../src/app/dom';
import { NEWS } from '../src/onboard/whatsnew';

describe('Report a problem', () => {
  it('fills in the version and system, and the recent problems only when asked', () => {
    expect(systemLine()).toMatch(/^PDFBrick \d+\.\d+\.\d+ · browser · /);
    recentProblems.push('12:00:00 secret-budget.xlsx could not be read');
    const without = decodeURIComponent(issueUrl('Saving loses colours', false));
    expect(without).toContain('title=Saving loses colours');
    expect(without).toContain('**What did you do?**');
    expect(without).not.toContain('secret-budget');
    expect(decodeURIComponent(issueUrl('x', true))).toContain('secret-budget.xlsx');
    expect(issueUrl('a&b', false)).toMatch(/^https:\/\/github\.com\/adeeb111\/PDFBrick\/issues\/new\?title=a%26b&body=/);
  });
  it("has notes for the coming version", () => { expect(NEWS['0.6.0'].length).toBeGreaterThan(3); });
});
