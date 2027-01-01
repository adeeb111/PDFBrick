import { Reply, Sources } from '../chat';
/** A workbook, attached, open or named: a formula, worked out by the engine Sheets uses. */
export declare function inBooks(text: string, src: Sources): Promise<Reply | null>;
