// Ask PDFBrick speaks English in 1.1 (it reads English too): its own text is written here as it is shown, not passed
// through the app's translation (i18n.ts), so the language files carry nothing for it yet.
export function en(s: string, v?: Record<string, string | number>): string {
  return v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s;
}
export const enN = (n: number, one: string, other: string, v?: Record<string, string | number>) => en(n === 1 ? one : other, { n, ...v });
