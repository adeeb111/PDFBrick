// What goes in and out of the kit: plain data with a version number (`v`). Fields are added to it, never renamed or
// taken away, so a program made with an older kit goes on working.

export const FORMAT = 1;
/** Why a call gave nothing. `message` is a sentence for the person, in English
 *  (with 'bad-input' for the programmer: what was given to the kit cannot be used). */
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

export interface Identified { /** the format's short name (pdf, docx, heic…), by what is in the file */ kind: string; /** its plain name: "PDF", "iPhone photo (HEIC)" */ label: string; /** pages, slides or sheets (hidden ones too), when they can be counted quickly; a Word document's as its program last wrote it into the file */ pages?: number; size: number; warnings: string[]; /** the contents are what the name's ending says (also when the ending says nothing) */ fits: boolean; /** the ending PDFBrick opens such contents by, when they say it for sure */ opensAs?: string }
export interface TextPart { /** in a chart, a diagram, a sheet's text box or its header, or on the slide master */ drawn?: true; /** "Page 3", "Slide 2", "Costs · A1" */ where: string; page?: number; text: string }
export interface ReadResult { kind: string; parts: TextPart[]; /** pages in the file, also those not read */ pages?: number; /** what could not be read, in sentences */ notes: string[] }
export interface Picture { /** a PNG file */ png: Uint8Array; width: number; height: number; /** pages in the file */ pages?: number; /** what to know about the picture (a photo that is damaged or cut short, a picture made smaller than asked for) */ notes: string[] }

export interface DrawBox { id: string; label: string; shape?: 'box' | 'round' | 'circle' | 'diamond' | 'slant' | 'database'; /** a guess, not a fact: dashed */ guess?: boolean; color?: string; group?: string }
export interface DrawLink { id?: string; from: string; to: string; label?: string; arrow?: 'to' | 'both' | 'none'; guess?: boolean }
export interface DrawInput { boxes: DrawBox[]; links?: DrawLink[]; direction?: 'down' | 'right'; title?: string }
export interface DrawOptions { theme?: 'light' | 'dark'; width?: number; height?: number; maxBoxes?: number; /** the smallest text, in pixels as shown (12 when not given) */ minText?: number;
  /** the font the page shows it in: its CSS family, and its letters' widths in parts of the size (bold ones apart), so words are wrapped as they are drawn; a letter not listed counts as in Helvetica */
  font?: { family: string; widths?: Record<string, number>; bold?: Record<string, number> };
  /** the beginning of every id in the SVG, in place of the usual one. The usual one is made from the whole input: two drawings on one page, both with a box "A", then never have the same id, but every id changes when the input does. For a drawing that is changed and drawn again (to animate it, say) give each drawing on the page a prefix of its own: a part's id is then the prefix, its kind and its id in the input (`mine_box_A`, `mine_link_A_B`), whatever else is added. Letters an id may not have become "-" */ idPrefix?: string;
  /** the notes and reasons in another language: each English sentence with its translation */ words?: { /** its tag: fr, fr-CA, he */ lang: string; table: Record<string, string | object> } }
/** `width` and `height`: as shown, in pixels; no larger than asked for, unless the text would then be smaller than
 *  `minText` (a note says so). `parts`: each part's id in the SVG, what it is and what it is called, so a page can light it
 *  up or move it; `of`: its id in the input (a group and its title: the group's); `piece`: someone in a sequence is
 *  drawn in several parts of the same `of`: the box with the name, the `line` under it and a `busy` bar; `from` and `to`: the ids, in the SVG, of the boxes it joins. */
export interface Drawn { svg: string; width: number; height: number; parts: { id: string; kind: 'box' | 'link' | 'label' | 'group'; name: string; of?: string; piece?: 'line' | 'busy'; from?: string; to?: string }[]; notes: string[] }

export interface PhotoInfo { kind: string; label: string; /** other pictures in the file (HEIC, AVIF): a burst's, a depth map */ others: number; /** the file also keeps a layer that makes it brighter on an HDR screen: it is not used here */ gain?: true; width: number; height: number; /** as written in the photo: "2026-07-04 18:22:10" */ date?: string; camera?: string; place?: { lat: number; lon: number }; /** 1 to 8 as cameras write it; width and height are already the right way up */ orientation: number; size: number; /** what else it says that is read here: camera, lens, exposure, dates, place, software… (a value that cannot be true is left out) */ details: Record<string, string>; warnings: string[] }
/** `rgba` instead of a PNG when asked for: the host draws it itself, which is quicker. */
export interface OpenedPhoto { kind: string; width: number; height: number; png?: Uint8Array; rgba?: Uint8ClampedArray; /** the colour profile its colours are in, when they were asked for as stored; without it they are the screen's */ icc?: Uint8Array; /** (`width` is never more than the photo has) the size of the whole photo, the right way up */ fullWidth: number; fullHeight: number; notes: string[] }

/** Every function that works on a file or a drawing: what it takes (after the bytes) and what it gives. */
export interface Ops {
  identify: { in: { name: string; bytes: Uint8Array; /** only the kind, and whether the name fits */ quick?: boolean }; out: Identified };
  readText: { in: { name: string; bytes: Uint8Array; maxPages?: number }; out: ReadResult };
  pdfLines: { in: { bytes: Uint8Array; maxPages?: number; /** the first page read (from 1) */ from?: number; /** after about this long (ms) no further page is begun */ ms?: number }; out: { pages: { page: number; lines: string[]; /** what its notes say, which does not show on the page */ comments?: string[]; /** what is ticked or chosen in its form, with its question */ form?: string[] }[]; total: number; /** pages with nothing on them (one with no lines that is not here may be a scan) */ empty?: number[]; /** what is not read, in sentences */ notes?: string[]; /** pages that could not be read */ unread?: number[]; /** it stopped before the last page asked for, for the time given */ late?: boolean } };
  renderPage: { in: { bytes: Uint8Array; page: number; width: number; /** the most pixels of the picture, also of a photo's (64 million, or 16 million for one smaller than the page) */ maxPixels?: number }; out: Picture };
  draw: { in: { input: string | DrawInput; options: DrawOptions }; out: Drawn };
  photoInfo: { in: { bytes: Uint8Array }; out: PhotoInfo };
  openPhoto: { in: { bytes: Uint8Array; maxWidth?: number; as?: 'png' | 'rgba'; /** its colours as they are stored, not the screen's, when it has a colour profile: that comes along (`icc`) */ ownColours?: boolean }; out: OpenedPhoto };
}
export type Op = keyof Ops;
