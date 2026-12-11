// @vitest-environment happy-dom
// Round-3 decisions: what Ask learns from "Not right" (H1-10) and how long an opened file keeps coming first (H1-25).
import { it, expect, vi, describe } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: vi.fn() }));
const C = await import('../src/agent/chat-ui');
const M = await import('../src/agent/memory');

const cite = (path: string) => ({ path, name: path.split('/').pop()!, where: 'Text', quote: 'x' }) as unknown as import('../src/agent/chat').Cite;

describe('"Not right" (H1-10)', () => {
  it('is held against the top source only, not every file the answer quoted', () => {
    expect(C.missedCite([cite('C:/a/one.txt'), cite('C:/a/two.txt'), cite('C:/a/three.txt')])?.path).toBe('C:/a/one.txt');
  });
  it('skips built-in knowledge and the open file to find the top source of yours', () => {
    expect(C.missedCite([cite('pack:help'), cite('open:doc'), cite('C:/a/two.txt')])?.path).toBe('C:/a/two.txt');
    expect(C.missedCite([cite('pack:help')])).toBeUndefined();
  });
});

describe('opened files stop coming first after 180 days unused (H1-25)', () => {
  it('a recent open boosts; one older than 180 days does not', () => {
    localStorage.clear();
    M.recordUse('what is the refund policy?', 'C:/a/policy.txt', 'policy.txt');
    expect(M.usedFor('refund policy please').get('C:/a/policy.txt')).toBeGreaterThan(1);
    const l = JSON.parse(localStorage.getItem('pdfbrick.agent.used')!);
    l[0].at = Date.now() - (M.BOOST_DAYS + 1) * 86_400_000;
    localStorage.setItem('pdfbrick.agent.used', JSON.stringify(l));
    expect(M.usedFor('refund policy please').has('C:/a/policy.txt')).toBe(false);
  });
  it('a "not right" is still kept however old it is', () => {
    localStorage.clear();
    M.recordMiss('what is the refund policy?', 'C:/a/policy.txt', 'policy.txt');
    const l = JSON.parse(localStorage.getItem('pdfbrick.agent.used')!);
    l[0].at = Date.now() - 400 * 86_400_000;
    localStorage.setItem('pdfbrick.agent.used', JSON.stringify(l));
    expect(M.usedFor('refund policy please').get('C:/a/policy.txt')).toBe(0);
  });
});
