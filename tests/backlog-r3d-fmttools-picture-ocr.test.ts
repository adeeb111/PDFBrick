// Round-3 backlog, approved decision H2-12: Draw ▸ Build from picture reads with the OCR model for the drawing's own
// script, or the app's language, not English alone (src/draw/compute.ts pictureLang).
import { describe, expect, it } from 'vitest';
import { pictureLang } from '../src/draw/compute';

describe('Build from picture picks its OCR model (H2-12)', () => {
  it('reads Bangla names with the Bangla model when the drawing has Bangla text', () => {
    expect(pictureLang('রাউটার\nসুইচ', 'en')).toBe('ben+eng');
  });
  it('reads Arabic and Hindi drawings with their models', () => {
    expect(pictureLang('موجه', 'en')).toBe('ara+eng');
    expect(pictureLang('राउटर और स्विच', 'en')).toBe('hin+eng');
  });
  it('uses the app language when the drawing has no text in another script', () => {
    expect(pictureLang('', 'bn')).toBe('ben+eng');
    expect(pictureLang('Router', 'fr')).toBe('fra+eng');
    expect(pictureLang('', 'zh')).toBe('chi_sim+eng');
  });
  it('the drawing\'s own script comes before the app language', () => {
    expect(pictureLang('রাউটার', 'fr')).toBe('ben+eng');
  });
  it('stays English for an English app and drawing, and keeps English once', () => {
    expect(pictureLang('Router A', 'en')).toBe('eng');
    expect(pictureLang('রাউটার Router', 'en')).toBe('ben+eng');
  });
});
