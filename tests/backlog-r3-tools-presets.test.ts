import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/i18n/i18n', () => ({ t: (s: string) => `«${s}»` }));

import { savePreset } from '../src/print/presets';
import type { PrintOpts } from '../src/app/print-layout';

const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };

describe('Print presets', () => {
  it('refuses a ready-made name in English while another language is shown (H9-39)', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
    expect(() => savePreset('Booklet with cutting guides', base)).toThrow();
    expect(() => savePreset('booklet WITH cutting guides', base)).toThrow();
    expect(() => savePreset('My own', base)).not.toThrow();
    vi.unstubAllGlobals();
  });
});
