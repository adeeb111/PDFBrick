import { describe, it, expect } from 'vitest';
import { withoutInvisibleText } from '../src/secure/clean';

describe('invisible text removal', () => {
  it('drops only text drawn in mode 3 or 7, wherever the mode was set', () => {
    const a = withoutInvisibleText('3 Tr BT /F1 12 Tf (secret) Tj ET');
    expect(a).not.toContain('secret');
    const b = withoutInvisibleText('BT (shown) Tj 3.0 Tr (hidden) Tj 0 Tr (again) Tj ET');
    expect(b).toContain('shown'); expect(b).toContain('again'); expect(b).not.toContain('hidden');
    const c = withoutInvisibleText('q 7 Tr BT [(a) 10 (b)] TJ ET Q BT (visible) Tj ET');
    expect(c).not.toMatch(/\(a\)/); expect(c).toContain('visible');
    expect(withoutInvisibleText('BT (no mode) Tj ET')).toContain('no mode');
    expect(withoutInvisibleText('BT 3 Tr (x\\) y) Tj ET')).not.toContain('y)');
  });
});
