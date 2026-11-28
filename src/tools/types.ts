import type { DocumentController } from '../core/controller';

export type ToolGroup = 'organize' | 'edit' | 'convert' | 'optimize' | 'protect';

export const GROUPS: { id: ToolGroup; label: string }[] = [
  { id: 'organize', label: 'Organize' },
  { id: 'edit', label: 'Edit' },
  { id: 'convert', label: 'Convert' },
  { id: 'optimize', label: 'Optimize and extract' },
  { id: 'protect', label: 'Protect and share' },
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
  download(name: string, bytes: Uint8Array): void;
  toast(message: string, kind?: 'ok' | 'bad'): void;
}

export interface ToolModule {
  run(ctx: ToolContext): Promise<void>;
}

/** The description the toolbox shows. Code is loaded only when the tool is used. */
export interface ToolDef {
  id: string;
  label: string;
  group: ToolGroup;
  icon: string;            // key in tool-icons.ts
  keywords: string[];      // extra words for "Find a tool"
  needsDocument: boolean;
  /** Planned tools show in the toolbox but say which milestone brings them. */
  milestone?: number;
  load?: () => Promise<ToolModule>;
}
