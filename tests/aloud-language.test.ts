import { describe, it, expect } from 'vitest';
import { spokenLang } from '../src/text/spoken-lang';

describe('read aloud', () => {
  it('knows the language from the script, and leaves Latin text to the chosen voice', () => {
    expect(spokenLang('আমি বাংলায় লিখি')).toBe('bn');
    expect(spokenLang('今日は日本語です')).toBe('ja');
    expect(spokenLang('مرحبا بالعالم')).toBe('ar');
    expect(spokenLang('The word আমি means I')).toBeNull();
    expect(spokenLang('12 + 4')).toBeNull();
  });
});
