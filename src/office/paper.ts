// The paper a new document or a conversion starts on: Letter where Letter is the usual paper (the United States,
// Canada, Mexico, the Philippines and most of Central America and the north of South America, as CLDR lists), A4
// everywhere else. The region comes from the language the browser or PC is set to (en-CA, fr-CA, es-MX).
const LETTER = new Set(['US', 'CA', 'MX', 'PR', 'PH', 'CL', 'CO', 'CR', 'DO', 'GT', 'PA', 'SV', 'VE', 'BZ', 'NI']);

export function regionPaper(langs: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]): 'a4' | 'letter' {
  for (const l of langs) {
    const region = /^[a-z]{2,3}(?:-[A-Za-z]{4})?-([A-Za-z]{2})\b/i.exec(l ?? '')?.[1];
    if (region) return LETTER.has(region.toUpperCase()) ? 'letter' : 'a4';
  }
  return 'a4';
}

/** The size of that paper in points, portrait. */
export const paperSize = (p: 'a4' | 'letter' = regionPaper()): [number, number] => (p === 'letter' ? [612, 792] : [595, 842]);
