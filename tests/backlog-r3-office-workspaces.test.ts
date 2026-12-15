// @vitest-environment happy-dom
import { it, expect } from 'vitest';
(globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} terminate() {} };

const pat = async (k: string) => { const { PATTERNS } = await import('../src/workspaces/redact'); return new RegExp(PATTERNS.find(p => p[0] === k)![2], 'g'); };
const all = (re: RegExp, s: string) => [...s.matchAll(re)].map(m => m[0]);

/* T7-2: compressed IPv6 */
it('finds compressed IPv6 addresses whole', async () => {
  const re = await pat('ipv6');
  for (const a of ['fe80::1', '::1', '2001:db8::1', 'fd00::abcd:1234', '::ffff:192.0.2.1', '2001:db8::', '2001:db8:85a3::8a2e:370:7334', '2001:0db8:85a3:0000:0000:8a2e:0370:7334'])
    expect(all(re, `at ${a}.`)).toEqual([a]);
  expect(all(re, 'at 10:30:15, mac 00:1a:2b:3c:4d:5e, std::cout')).toEqual([]);
});

/* T8-3: no slice out of a longer number */
it('does not mark the tail of a long number as a phone number', async () => {
  const re = await pat('phone');
  expect(all(re, 'IMSI 123456789012345')).toEqual([]);
  expect(all(re, 'call (555) 123-4567 or +1 555 123 4567')).toEqual(['(555) 123-4567', '+1 555 123 4567']);
});

/* T7-3: a page dropped on itself stays put */
it('dropping a thumbnail on itself keeps the order', async () => {
  const { dropOrder } = await import('../src/workspaces/home');
  expect(dropOrder(7, 3, 3)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(dropOrder(7, 6, 6)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(dropOrder(7, 1, 4)).toEqual([0, 2, 3, 1, 4, 5, 6]);
  expect(dropOrder(7, 4, 1)).toEqual([0, 4, 1, 2, 3, 5, 6]);
});

/* T7-4: a font changed mid-list shows */
it('the font list sees a change in the middle', async () => {
  const { fontListHtml } = await import('../src/workspaces/font-menu');
  const f = (family: string) => ({ family, source: 'system' as const });
  fontListHtml([f('A'), f('B'), f('C')] as never, []);
  expect(fontListHtml([f('A'), f('X'), f('C')] as never, [])).toContain('data-v="X"');
});
