import type { Doc } from './find';
/** An attached file's text where the app gives no reader of its own: a PDF by the app's PDF reader, any other by MindBot's readers. */
export declare function ownUnits(name: string, bytes: Uint8Array, pdfText?: (bytes: Uint8Array) => Promise<string[]>): Promise<Doc['units']>;
