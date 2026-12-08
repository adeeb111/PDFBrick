/* Talking to the model chosen in Settings ▸ Intelligence. Nothing is sent in Strict offline mode. This gives the desktop
   app (ai.rs) an instruction and a text; the app writes the request, shows the person exactly what will go in a window
   of its own (send-window.ts) unless the model is on this PC, and adds the key from the system keychain. The page never
   holds a key, has no network of its own, and cannot answer that window. */
import { state } from '../app/state';
import { t } from '../i18n/i18n';
import type { Prefs } from '../ui/settings';

export type Provider = Prefs['aiProvider'] | 'local';
export const PROVIDERS: Record<Prefs['aiProvider'], string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', gemini: 'Google Gemini', custom: 'Other (OpenAI-compatible)' };
export const LOCAL_URL = 'http://localhost:11434/v1';
/* a model to start with where the person has not chosen one */
const FIRST: Partial<Record<Provider, string>> = { anthropic: 'claude-sonnet-5-5' };

export class AiOff extends Error {}
export const desktopApp = () => '__TAURI_INTERNALS__' in window;
const invoke = async <T,>(cmd: string, args: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);

const HERE = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i;
/** Which model a request goes to, and whether it leaves this PC (then it is shown first). address: the one typed, for a
 *  local or custom model; the desktop app knows the others' own. */
export function target(p: Prefs = state.prefs): { provider: Provider; address: string; model: string; leaves: boolean; name: string } | null {
  if (p.aiMode === 'local') { const address = p.aiLocalUrl || LOCAL_URL; /* a model on this PC keeps the text on it; one elsewhere on the network does not, and is named so (and shown first) */
    const here = HERE.test(address);
    return { provider: 'local', address, model: p.aiLocalModel, leaves: !here, name: here ? t('Local AI') : t('Local AI on your network') }; }
  if (p.aiMode === 'connected') {
    const provider = p.aiProvider;
    return { provider, address: provider === 'custom' ? p.aiCustomUrl : '', model: p.aiModel || FIRST[provider] || '', leaves: true, name: PROVIDERS[provider] };
  }
  return null;
}

/* an address PDFBrick may send to for this kind of model: the desktop app checks it again */
export function onNetwork(address: string): boolean {
  let u: URL;
  try { u = new URL(address); } catch { return false; }
  /* (what ai.rs takes: no name, password, question mark or anchor) */
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || /[?#\s\\]/.test(address)) return false;
  return /^(localhost|127\..+|\[::1\]|\[f[cd][0-9a-f]{2}:.*\]|10\..+|192\.168\..+|172\.(1[6-9]|2\d|3[01])\..+)$/i.test(u.hostname) && (/^(localhost|\[)/i.test(u.hostname) || /^\d+(\.\d+){3}$/.test(u.hostname));
}
export function addressProblem(provider: Provider, url: string): string | null {
  if (provider === 'local' && url && !onNetwork(url)) return t('Use an address on this PC or your network, such as {example}.', { example: LOCAL_URL });
  if (provider === 'custom' && !/^https:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i.test(url) && !onNetwork(url)) return t('Use an https:// address, or one on this PC or your network.');
  return null;
}

/** Why nothing can be sent yet, or null when it can. */
export function notReady(p: Prefs = state.prefs): string | null {
  const tg = target(p);
  if (!tg) return t('Intelligence is off.');
  if (!tg.model) return t('Choose a model in Settings ▸ Intelligence first.');
  return addressProblem(tg.provider, tg.provider === 'local' ? p.aiLocalUrl : p.aiCustomUrl);
}

/* a request from the desktop app (ai.rs), which writes it, shows it to the person and sends it */
async function ask<T>(cmd: 'ai_ask' | 'ai_models', args: Record<string, unknown>): Promise<T> {
  if (!desktopApp()) throw new AiOff(t('The AI assistant is in the PDFBrick desktop app.'));
  return invoke<T>(cmd, args);
}

/** The models the chosen provider offers, for the person to pick one. */
export async function listModels(p: Prefs = state.prefs): Promise<string[]> {
  const tg = target(p);
  if (!tg) throw new AiOff(t('Intelligence is off.'));
  const ids = await ask<string[]>('ai_models', { provider: tg.provider, address: tg.address });
  /* (models that write text: not pictures, speech or embeddings) */
  return [...new Set(ids)].filter(i => i && !/dall-e|whisper|tts|embedding|moderation|audio|realtime|transcribe|image|search|davinci|babbage/i.test(i)).sort();
}

/** One instruction and one text in, the model's answer out; null when the person chose not to send it. `cut` is called
 *  when the model stopped at its length limit, so the answer is not whole. */
/** `schema`: the shape the answer must have (JSON schema); a local or OpenAI-compatible model is held to it. */
export async function complete(system: string, user: string, p: Prefs = state.prefs, cut?: () => void, schema?: object): Promise<string | null> {
  const tg = target(p);
  if (!tg) throw new AiOff(t('Intelligence is off.'));
  if (!tg.model) throw new Error(t('Choose a model in Settings ▸ Intelligence first.'));
  const text = await ask<string | null>('ai_ask', { provider: tg.provider, address: tg.address, model: tg.model, system, text: user, schema: schema ?? null });
  if (text === null) return null;
  let r: { stop_reason?: string; content?: { type: string; text?: string }[]; candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[]; choices?: { finish_reason?: string; message?: { content?: string | { text?: string }[] | null } }[] };
  try { r = JSON.parse(text); } catch { throw new Error(t('The model sent back something PDFBrick could not read.')); }
  const truncated = r.stop_reason === 'max_tokens' || r.candidates?.[0]?.finishReason === 'MAX_TOKENS' || r.choices?.[0]?.finish_reason === 'length';
  if (truncated) cut?.();
  /* an answer that must have a shape (a flow, an answer with its sources) and was cut off is not used at all: half of
     one could still parse, and be wrong */
  if (truncated && schema) return null;
  if (tg.provider === 'anthropic') return (r.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('').trim();
  if (tg.provider === 'gemini') return (r.candidates?.[0]?.content?.parts ?? []).map(x => x.text ?? '').join('').trim();
  /* OpenAI, a local model (Ollama, LM Studio) and others with the same API */
  const said = r.choices?.[0]?.message?.content;
  /* (some give the answer in parts) */
  return (Array.isArray(said) ? said.map(x => x?.text ?? '').join('') : said ?? '').trimStart().replace(/^<think>[\s\S]*?<\/think>\s*/, '').trim();
}

/** The addresses the person allowed text to be sent to, and taking one back (then it asks again). */
export const allowedAddresses = () => desktopApp() ? invoke<string[]>('ai_addresses', {}).catch(() => []) : Promise.resolve([] as string[]);
export const forgetAddress = (address: string) => invoke<void>('ai_forget_address', { address });
/** Closes the Send window, if it is open: nothing is sent. */
export const dontSend = () => desktopApp() ? invoke<void>('ai_dont_send', {}).catch(() => {}) : Promise.resolve();

export const saveKey = (provider: Provider, key: string) => invoke<void>('ai_save_key', { provider, key });
export const hasKey = (provider: Provider) => desktopApp() ? invoke<boolean>('ai_has_key', { provider }).catch(() => false) : Promise.resolve(false);
