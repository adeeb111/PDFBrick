// A word the person hides from AI is one mark to an AI app: it cannot name a part of it. So what an AI app asks to find or
// replace is not found inside such a word: "Inc" is not half of a hidden "Acme Inc", whose other half would then stand in
// the open (and the person's file would be changed in a place the AI app never saw).
import { fold } from '../search/fold';

/** The words hidden from AI, when this run works for an AI app; none for a person's own. */
export async function hiddenFor(forAi: boolean | undefined): Promise<string[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  return forAi || await invoke<string>('ai_switch_get') === 'mcp' ? invoke<string[]>('ai_hidden_get') : [];
}
/** Whether the letters from `at` on, `len` of them, take in a part of a hidden word and not all of it. */
export function partOf(words: string[]): (text: string, at: number, len: number) => boolean {
  const each = words.map(w => fold(w).trim()).filter(Boolean).sort((a, b) => b.length - a.length).map(w => w.split(/\s+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  if (!each.length) return () => false;
  const re = new RegExp(each.join('|'), 'giu'); let last = '', found: [number, number][] = [];
  return (text, at, len) => {
    if (text !== last) { last = text; found = [...text.matchAll(re)].map(m => [m.index, m.index + m[0].length]); }
    return found.some(([a, b]) => at < b && at + len > a && !(at <= a && at + len >= b));
  };
}
