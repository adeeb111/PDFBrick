// Which language a text is read aloud in, from its script (near enough to pick a voice).
const SPOKEN: [from: number, to: number, lang: string][] = [
  [0x4E00, 0x9FFF, 'zh'], [0xAC00, 0xD7AF, 'ko'], [0x0980, 0x09FF, 'bn'], [0x0900, 0x097F, 'hi'], [0x0600, 0x06FF, 'ar'],
  [0x0590, 0x05FF, 'he'], [0x0E00, 0x0E7F, 'th'], [0x0B80, 0x0BFF, 'ta'], [0x0C00, 0x0C7F, 'te'], [0x0A80, 0x0AFF, 'gu'],
  [0x0A00, 0x0A7F, 'pa'], [0x0C80, 0x0CFF, 'kn'], [0x0D00, 0x0D7F, 'ml'], [0x1780, 0x17FF, 'km'], [0x1000, 0x109F, 'my'],
  [0x0E80, 0x0EFF, 'lo'], [0x0370, 0x03FF, 'el'],
];

/** The language most of a text's letters are in, by their script; null for Latin and other text a script does not
 *  tell apart (the chosen voice reads it). */
export function spokenLang(text: string): string | null {
  const letters = (text.match(/\p{L}/gu) ?? []).map(c => c.codePointAt(0)!);
  const share = (from: number, to: number) => letters.filter(c => c >= from && c <= to).length / letters.length;
  if (!letters.length) return null;
  /* Japanese is kana among Chinese characters */
  const kana = share(0x3040, 0x30FF);
  if (kana > 0.1 && kana + share(0x4E00, 0x9FFF) > 0.5) return 'ja';
  return SPOKEN.find(([from, to]) => share(from, to) > 0.5)?.[2] ?? null;
}
