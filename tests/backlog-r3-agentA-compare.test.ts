// @vitest-environment happy-dom
// Round-3 backlog: comparisons in Ask (answered by MindBot).
import { describe, expect, it } from 'vitest';
import { respond } from './ask-engine';
import type { Doc } from '../src/agent/find';

const now = new Date(2026, 11, 8);
const doc = (name: string, text: string): Doc => ({ path: `C:/x/${name}`, name, modified: now.getTime(), units: [{ where: 'Page 1', page: 1, text }] });
const D = [doc('c1.pdf', 'Contract between Acme Ltd and Us. Date: December 1, 2026. Total: $1,000.00'), doc('c2.pdf', 'Contract between Globex Ltd and Us. Date: November 3, 2026. Total: $500.00'),
  doc('i1.pdf', 'Invoice INV-1. From: Initech. Date: November 4, 2026. Amount due: $9,000.00'), doc('i2.pdf', 'Invoice INV-2. From: Acme. Date: December 4, 2026. Amount due: $2,000.00'),
  doc('rent.txt', 'The monthly rent is $1,450.')];

describe('a second question after a comparison (T68-28)', () => {
  it('is answered too', async () => {
    const r = await respond('Compare December invoices with November? What is the rent?', { docs: async () => D.slice(2), attached: [], model: false, now });
    expect(r.kind).toBe('multi');
    expect(JSON.stringify(r)).toContain('1,450');
  });
});
