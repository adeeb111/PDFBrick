// The languages OCR reads: the 20 most spoken in the world that the reader has a model for (Chinese in both its
// scripts), shipped with PDFBrick so reading works offline. Nigerian Pidgin and Hausa are written in Latin letters,
// which the English model reads; there is no model of their own.
export const OCR_LANGS: [code: string, name: string][] = [
  ['eng', 'English'], ['chi_sim', 'Chinese (Simplified)'], ['chi_tra', 'Chinese (Traditional)'], ['hin', 'Hindi'],
  ['spa', 'Spanish'], ['ara', 'Arabic'], ['fra', 'French'], ['ben', 'Bengali'], ['por', 'Portuguese'], ['rus', 'Russian'],
  ['urd', 'Urdu'], ['ind', 'Indonesian'], ['deu', 'German'], ['jpn', 'Japanese'], ['mar', 'Marathi'], ['tel', 'Telugu'],
  ['tur', 'Turkish'], ['tam', 'Tamil'], ['vie', 'Vietnamese'], ['kor', 'Korean'], ['ita', 'Italian'],
];
export const langName = (code: string) => code.split('+').map(c => OCR_LANGS.find(l => l[0] === c)?.[1] ?? c).join(' and ');
/** Form fields: the language, and a second one for pages that mix two (English beside Bengali, say). */
export const langFields = (value = 'eng') => {
  const [a, b = ''] = value.split('+');
  return [
    { k: 'select' as const, id: 'lang', label: 'Language of the text', value: a, options: OCR_LANGS },
    { k: 'select' as const, id: 'lang2', label: 'Also reads', value: b, options: [['', 'Nothing else'] as [string, string], ...OCR_LANGS] },
  ];
};
/** The language setting from the two fields ("eng", or "ben+eng"). */
export const langOf = (v: Record<string, unknown>) => [String(v.lang || 'eng'), String(v.lang2 || '')].filter((x, i, a) => x && a.indexOf(x) === i).join('+');
