// The ready-made watermark words, shared by Add a mark (Edit) and Print Studio, so both offer the same list in the
// same colours: red for "keep it in", grey for "not the final or real thing".
export const MARKS: [text: string, colour: string, hint: string][] = [
  ['CONFIDENTIAL', '#A6321F', 'Across every page, faint'],
  ['INTERNAL ONLY', '#A6321F', 'Not for customers or the public'],
  ['DO NOT COPY', '#A6321F', 'Across every page, faint'],
  ['DRAFT', '#5B6270', 'Not final yet'],
  ['SAMPLE', '#5B6270', 'An example, not a real record'],
  ['COPY', '#5B6270', 'Not the original'],
];

/** A watermark's colour as red, green, blue from 0 to 1: a listed word keeps its colour, any other text is grey. */
export function markColour(text: string): [number, number, number] {
  const hex = MARKS.find(m => m[0] === text.trim().toUpperCase())?.[1] ?? '#7F7F7F';
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}
