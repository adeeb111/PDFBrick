/** Whether a font weight as a page holds it is bold: the word (what the Bold button writes) or the number. */
export const isBold = (w: string): boolean => /^bold/i.test(w) || parseInt(w) >= 600;
