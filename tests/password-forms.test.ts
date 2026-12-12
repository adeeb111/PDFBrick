import { describe, it, expect } from 'vitest';
import { lockForm, openForms, tryForms } from '../src/secure/password';

describe('passwords typed in different Unicode forms', () => {
  const composed = 'Pässwörd', decomposed = 'Pässwörd';
  it('a new file is locked with the NFKC form, so both spellings give the same password', () => {
    expect(lockForm(decomposed)).toBe(lockForm(composed));
    expect(lockForm('ｐａｓｓ１２３')).toBe('pass123');
  });
  it('opening tries the password as typed first, then each other form once', () => {
    expect(openForms('plain-ascii')).toEqual(['plain-ascii']);
    const forms = openForms(decomposed);
    expect(forms[0]).toBe(decomposed);
    expect(forms).toContain(composed);
    expect(new Set(forms).size).toBe(forms.length);
  });
  it('a file locked with the composed form opens with the decomposed one, and a wrong one keeps its first error', async () => {
    const open = async (pw: string) => { if (pw !== composed) throw new Error(`no: ${pw}`); return 'opened'; };
    await expect(tryForms(decomposed, open)).resolves.toBe('opened');
    await expect(tryForms('wrong', open)).rejects.toThrow('no: wrong');
  });
  it('Bengali and Chinese passwords are kept as they are', () => {
    for (const pw of ['পাসওয়ার্ড১২৩', '密码一二三四']) { expect(lockForm(pw)).toBe(pw.normalize('NFKC')); expect(openForms(pw)[0]).toBe(pw); }
  });
});
