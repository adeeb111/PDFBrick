// The languages OCR reads: the 20 most spoken in the world that the reader has a model for (Chinese in both its
// scripts), and Punjabi, Persian, Thai, Hebrew, Greek and eleven more scripts' languages (Gujarati to Armenian), shipped with PDFBrick so reading works offline. Nigerian Pidgin and Hausa are written in Latin letters,
// which the English model reads; there is no model of their own.
import { t, locale } from '../../i18n/i18n';
/** The languages read when none is asked for: the app's own as well as English. */
export const ownLangs = () => ({ fr: 'eng+fra', es: 'eng+spa', ar: 'eng+ara', bn: 'eng+ben', zh: 'eng+chi_sim' } as Record<string, string>)[locale().slice(0, 2)] ?? 'eng';
/** A language and its name, which is read when shown (so it is in the chosen language), as the toolbox's names are. */
const L = (code: string, name: () => string): [code: string, name: string] => {
  const e: [string, string] = [code, ''];
  Object.defineProperty(e, 1, { get: name, enumerable: true });
  return e;
};
export const OCR_LANGS: [code: string, name: string][] = [
  L('eng', () => t('English')), L('chi_sim', () => t('Chinese (Simplified)')), L('chi_tra', () => t('Chinese (Traditional)')), L('hin', () => t('Hindi')),
  L('spa', () => t('Spanish')), L('ara', () => t('Arabic')), L('fra', () => t('French')), L('ben', () => t('Bengali')), L('por', () => t('Portuguese')), L('rus', () => t('Russian')),
  L('urd', () => t('Urdu')), L('ind', () => t('Indonesian')), L('deu', () => t('German')), L('jpn', () => t('Japanese')), L('mar', () => t('Marathi')), L('tel', () => t('Telugu')),
  L('tur', () => t('Turkish')), L('tam', () => t('Tamil')), L('vie', () => t('Vietnamese')), L('kor', () => t('Korean')), L('ita', () => t('Italian')),
  L('pan', () => t('Punjabi')), L('fas', () => t('Persian')), L('tha', () => t('Thai')), L('heb', () => t('Hebrew')), L('ell', () => t('Greek')),
  L('guj', () => t('Gujarati')), L('ori', () => t('Odia')), L('mal', () => t('Malayalam')), L('kan', () => t('Kannada')), L('sin', () => t('Sinhala')),
  L('khm', () => t('Khmer')), L('lao', () => t('Lao')), L('mya', () => t('Burmese')), L('amh', () => t('Amharic')), L('kat', () => t('Georgian')), L('hye', () => t('Armenian')),
];
export const langName = (code: string) => {
  const [a, b] = code.split('+').map(c => OCR_LANGS.find(l => l[0] === c)?.[1] ?? c);
  return b === undefined ? a : t('{a} and {b}', { a, b });
};
/** Form fields: the language, and a second one for pages that mix two (English beside Bengali, say). */
export const langFields = (value = 'eng') => {
  const [a, b = ''] = value.split('+');
  return [
    { k: 'select' as const, id: 'lang', label: 'Language of the text', value: a, options: OCR_LANGS },
    { k: 'select' as const, id: 'lang2', label: 'Also reads', value: b, options: [['', t('Nothing else')] as [string, string], ...OCR_LANGS] },
  ];
};
/** The language setting from the two fields ("eng", or "ben+eng"). */
export const langOf = (v: Record<string, unknown>) => [String(v.lang || 'eng'), String(v.lang2 || '')].filter((x, i, a) => x && a.indexOf(x) === i).join('+');
