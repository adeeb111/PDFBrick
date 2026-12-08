/* Ask PDFBrick's own settings (the sheet behind its gear button): how much goes to a model, and which indexed folders
   Ask reads. Kept on this computer; the model itself is chosen in Settings ▸ Intelligence. */

export interface AskSettings {
  /** Passages a model is given for one answer. */
  passages: 3 | 6 | 10;
  /** Messages of the chat a model is given, to follow the conversation (0: none). */
  history: 0 | 6;
  /** How long a model's answers are. */
  length: 'short' | 'normal' | 'long';
  /** Indexed folders Ask does not read (the search box still does). */
  skip: string[];
}
const KEY = 'pdfbrick.ask.settings';
const FIRST: AskSettings = { passages: 6, history: 6, length: 'normal', skip: [] };

export function askSettings(): AskSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<AskSettings>;
    return {
      passages: v.passages === 3 || v.passages === 10 ? v.passages : 6,
      history: v.history === 0 ? 0 : 6,
      length: v.length === 'short' || v.length === 'long' ? v.length : 'normal',
      skip: Array.isArray(v.skip) ? v.skip.filter(x => typeof x === 'string').slice(0, 200) : [],
    };
  } catch { return { ...FIRST }; }
}
export function setAskSettings(p: Partial<AskSettings>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...askSettings(), ...p })); } catch { /* this session only */ }
}

/** What a model is told about length, and the longest answer kept. */
export const LENGTH: Record<AskSettings['length'], { say: string; max: number }> = {
  short: { say: 'Answer in one or two sentences.', max: 400 },
  normal: { say: 'Answer in a few sentences at most.', max: 800 },
  long: { say: 'Answer fully, in a short paragraph or a list if it helps.', max: 2000 },
};
