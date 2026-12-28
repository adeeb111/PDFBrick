// What goes in and out of the kit: plain data with a version number (`v`). Fields are added to it, never renamed or
// taken away, so a program made with an older kit goes on working.

export const FORMAT = 1;
/** Why a call gave nothing. `message` is a sentence for the person, in English. */
export interface KitError { code: 'empty' | 'too-large' | 'timeout' | 'cancelled' | 'locked' | 'damaged' | 'unsupported' | 'bad-input' | 'failed'; message: string }
export type Result<T> = ({ v: 1; ok: true } & T) | { v: 1; ok: false; error: KitError };
/** An error on purpose, with its code; every other one thrown while reading is told as a damaged file. */
export class Refused extends Error { constructor(readonly code: KitError['code'], message: string) { super(message); } }

export interface CallOptions {
  /** stops the call: it answers 'cancelled' */
  signal?: AbortSignal;
  /** the most time it may take, in milliseconds */
  timeoutMs?: number;
  /** the most bytes the file may have */
  maxBytes?: number;
}

export interface Identified { /** the format's short name (pdf, docx, heic…), by what is in the file */ kind: string; /** its plain name: "PDF", "iPhone photo (HEIC)" */ label: string; /** pages, slides or sheets, when they can be counted quickly */ pages?: number; size: number; warnings: string[] }
export interface TextPart { /** "Page 3", "Slide 2", "Costs · A1" */ where: string; page?: number; text: string }
export interface ReadResult { kind: string; parts: TextPart[]; /** pages in the file, also those not read */ pages?: number; /** what could not be read, in sentences */ notes: string[] }
export interface Picture { /** a PNG file */ png: Uint8Array; width: number; height: number }

export interface DrawBox { id: string; label: string; shape?: 'box' | 'round' | 'circle' | 'diamond' | 'slant' | 'database'; /** a guess, not a fact: dashed */ guess?: boolean; color?: string; group?: string }
export interface DrawLink { id?: string; from: string; to: string; label?: string; arrow?: 'to' | 'both' | 'none'; guess?: boolean }
export interface DrawInput { boxes: DrawBox[]; links?: DrawLink[]; direction?: 'down' | 'right'; title?: string }
export interface DrawOptions { theme?: 'light' | 'dark'; width?: number; height?: number; maxBoxes?: number; /** the smallest text, in pixels as shown */ minText?: number }
/** `parts`: each part's id in the SVG, what it is and what it is called, so a page can light it up or move it. */
export interface Drawn { svg: string; width: number; height: number; parts: { id: string; kind: 'box' | 'link' | 'label' | 'group'; name: string; from?: string; to?: string }[]; notes: string[] }

export interface PhotoInfo { kind: string; label: string; width: number; height: number; /** as written in the photo: "2026-07-04 18:22:10" */ date?: string; camera?: string; place?: { lat: number; lon: number }; /** 1 to 8 as cameras write it; width and height are already the right way up */ orientation: number; size: number; /** everything else the photo says about itself */ details: Record<string, string>; warnings: string[] }
/** `rgba` instead of a PNG when asked for: the host draws it itself, which is quicker. */
export interface OpenedPhoto { kind: string; width: number; height: number; png?: Uint8Array; rgba?: Uint8ClampedArray; /** the size of the whole photo, the right way up */ fullWidth: number; fullHeight: number; notes: string[] }

/** Every function that works on a file or a drawing: what it takes (after the bytes) and what it gives. */
export interface Ops {
  identify: { in: { name: string; bytes: Uint8Array }; out: Identified };
  readText: { in: { name: string; bytes: Uint8Array; maxPages?: number }; out: ReadResult };
  pdfLines: { in: { bytes: Uint8Array; maxPages?: number }; out: { pages: { page: number; lines: string[] }[]; total: number } };
  renderPage: { in: { bytes: Uint8Array; page: number; width: number }; out: Picture };
  draw: { in: { input: string | DrawInput; options: DrawOptions }; out: Drawn };
  photoInfo: { in: { bytes: Uint8Array }; out: PhotoInfo };
  openPhoto: { in: { bytes: Uint8Array; maxWidth?: number; as?: 'png' | 'rgba' }; out: OpenedPhoto };
}
export type Op = keyof Ops;
