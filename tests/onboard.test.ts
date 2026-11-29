// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { issueUrl, systemLine } from '../src/onboard/report';
import { recentProblems } from '../src/app/dom';
import { NEWS } from '../src/onboard/whatsnew';

describe('Report a problem', () => {
  it('fills in the version, build and system, and the recent problems only when asked', () => {
    expect(systemLine()).toMatch(/^PDFBrick \d+\.\d+\.\d+ \([^)]+\) · browser · /);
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
  it("has notes for the coming version", () => { expect(NEWS['0.6.0'].length).toBeGreaterThan(3); });
});
