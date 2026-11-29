export interface CpWord { x: number; y: number; w: number; h: number; text: string }
export interface CpPlan {
  W: number; H: number;
  boxes: { key: string; x: number; y: number; w: number; h: number; shape: 'rect' | 'ellipse'; text: string; fill?: string; line?: string; sz?: number }[];
  zones: { x: number; y: number; w: number; h: number; label: string; color: string }[];
  links: { a: string; b: string; color?: string; dash: string; arrow: string; label: string }[];
  lines: { a: [number, number]; b: [number, number]; color: string; arrow: string }[];
  texts: { x: number; y: number; w: number; h: number; text: string; sz: number }[];
}
/** Throws Error('cp-timeout') or Error('cp-busy') on a picture too busy to read (a photo, a screenshot of a page). */
export function cpPlan(px: Uint8ClampedArray, W: number, H: number, words: CpWord[], budget?: number): CpPlan;
