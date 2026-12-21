import type { DocumentController } from '../core/controller';
import type { Renderer } from '../engine/pdfium';
import type { Field, FormValues } from '../app/form';
import { t } from '../i18n/i18n';

export type ToolGroup = 'automate' | 'organize' | 'edit' | 'convert' | 'optimize' | 'protect';

/** The toolbox's groups; each heading is read when shown, so it is in the chosen language. */
export const GROUPS: { id: ToolGroup; label: string }[] = [
  { id: 'automate', get label() { return t('Automate'); } },
  { id: 'organize', get label() { return t('Organize'); } },
  { id: 'edit', get label() { return t('Edit'); } },
  { id: 'convert', get label() { return t('Convert'); } },
  { id: 'optimize', get label() { return t('Optimize and extract'); } },
  { id: 'protect', get label() { return t('Protect and share'); } },
];

/** What a tool may use. Tools never touch app state directly. */
export interface ToolContext {
  controller: DocumentController;
  /** The document the user is looking at, if any. */
  docId: string | null;
  /** Selected page indexes (0-based) in the active document; empty = none selected. */
  selection: number[];
  /** The page in view (0-based). */
  currentPage: number;
  pickPdfs(multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]>;
  askNumber(question: string, initial: number, min: number, max: number): Promise<number | null>;
  openAsNew(name: string, bytes: Uint8Array): Promise<void>;
  download(name: string, bytes: Uint8Array, type?: string): void;
  toast(message: string, kind?: 'ok' | 'bad'): void;
  /** Run from the command line (no window): hints name settings as flags. */
  unattended?: boolean;
  /** Asks for a tool's options; null when cancelled. */
  form(title: string, fields: Field[], ok?: string, intro?: string): Promise<FormValues | null>;
  /** Any files (images, Office documents…). */
  pickFiles(accept: string, multiple: boolean): Promise<{ name: string; bytes: Uint8Array }[]>;
  /** Hands results to the user: one file downloads as is, several go into one zip. */
  saveFiles(files: { name: string; bytes: Uint8Array; type?: string }[], zipName: string): Promise<void>;
  /** Shows a read-only report (lists, findings) with an optional CSV export. */
  report(title: string, columns: string[], rows: string[][], note?: string): Promise<void>;
  renderer: Renderer;
  /** Switches to a workspace (for tools that are really a view, like Organize). */
  goto(ws: 'home' | 'edit' | 'draw' | 'inspect'): void;
  /** Name of the active document. */
  docName(): string;
}

export interface ToolModule {
  run(ctx: ToolContext): Promise<void>;
}

/** The description the toolbox shows. Code is loaded only when the tool is used. */
export interface ToolDef {
  id: string;
  label: string;
  group: ToolGroup;
  icon: string;            /* key in tool-icons.ts */
  keywords: string[];      /* extra words for "Find a tool" */
  needsDocument: boolean;
  /** Planned tools show in the toolbox but say which milestone brings them. */
  milestone?: number;
  /** Shown only when this pack is on (Settings ▸ Packs for your work). */
  pack?: 'packMedia' | 'packNetwork' | 'packDev';
  load?: () => Promise<ToolModule>;
  /** It only reads: a report, no file made and the document unchanged (the Terminal and AI agents run it on a look). */
  reads?: boolean;
}
