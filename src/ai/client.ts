/* Talking to the model chosen in Settings ▸ Intelligence. Nothing is sent in Strict offline mode, and nothing is sent
   without the person seeing it first (preview.ts), unless the model is on this PC or network. The request itself goes
   from the desktop app (ai.rs), which adds the key from the system keychain: the page never holds a key, and has no
   network of its own. */
import { state } from '../app/state';
import { t } from '../i18n/i18n';
import type { Prefs } from '../ui/settings';

export type Provider = Prefs['aiProvider'] | 'local';
export const PROVIDERS: Record<Prefs['aiProvider'], string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', gemini: 'Google Gemini', custom: 'Other (OpenAI-compatible)' };
export const LOCAL_URL = 'http://localhost:11434/v1';
const BASE: Record<Exclude<Provider, 'local' | 'custom'>, string> = { anthropic: 'https://api.anthropic.com/v1', openai: 'https://api.openai.com/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta' };
/* a model to start with where the person has not chosen one */
const FIRST: Partial<Record<Provider, string>> = { anthropic: 'claude-sonnet-5-5' };

export class AiOff extends Error {}
export const desktopApp = () => '__TAURI_INTERNALS__' in window;
const invoke = async <T,>(cmd: string, args: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);

/** Which model a request goes to, and whether it leaves this PC's network. */
export function target(p: Prefs = state.prefs): { provider: Provider; base: string; model: string; leaves: boolean; name: string } | null {
  if (p.aiMode === 'local') return { provider: 'local', base: (p.aiLocalUrl || LOCAL_URL).replace(/\/+$/, ''), model: p.aiLocalModel, leaves: false, name: t('Local AI') };
  if (p.aiMode === 'connected') {
    const provider = p.aiProvider, base = provider === 'custom' ? p.aiCustomUrl.replace(/\/+$/, '') : BASE[provider];
    return { provider, base, model: p.aiModel || FIRST[provider] || '', leaves: true, name: PROVIDERS[provider] };
  }
  return null;
}

/* an address PDFBrick may send to for this kind of model: the desktop app checks it again */
export const LOCAL_HOST = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/|$)/i;
export function addressProblem(provider: Provider, url: string): string | null {
  if (provider === 'local' && url && !LOCAL_HOST.test(url)) return t('Use an address on this PC or your network, such as {example}.', { example: LOCAL_URL });
  if (provider === 'custom' && !/^https:\/\/[^\s/]+/i.test(url) && !LOCAL_HOST.test(url)) return t('Use an https:// address, or one on this PC or your network.');
  return null;
}

/** Why nothing can be sent yet, or null when it can. */
export function notReady(p: Prefs = state.prefs): string | null {
  const tg = target(p);
  if (!tg) return t('Intelligence is off.');
  if (!tg.model) return t('Choose a model in Settings ▸ Intelligence first.');
  return addressProblem(tg.provider, tg.provider === 'local' ? p.aiLocalUrl : p.aiCustomUrl);
}

async function send(provider: Provider, url: string, body: unknown, method: 'POST' | 'GET' = 'POST'): Promise<unknown> {
  if (!desktopApp()) throw new AiOff(t('The AI assistant is in the PDFBrick desktop app.'));
  const text = await invoke<string>('ai_request', { provider, url, body: method === 'GET' ? '' : JSON.stringify(body), method });
  try { return JSON.parse(text); } catch { throw new Error(t('The model sent back something PDFBrick could not read.')); }
}

/** The models the chosen provider offers, for the person to pick one. */
export async function listModels(p: Prefs = state.prefs): Promise<string[]> {
  const tg = target(p);
  if (!tg) throw new AiOff(t('Intelligence is off.'));
  const ids: string[] = [];
  let next = '';
  for (let k = 0; k < 10; k++) {
    const r = await send(tg.provider, `${tg.base}/models${next ? `?pageToken=${encodeURIComponent(next)}` : ''}`, null, 'GET') as { data?: { id: string }[]; models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
    ids.push(...(r.data ? r.data.map(m => m.id) : (r.models ?? []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map(m => m.name.replace(/^models\//, ''))));
    if (!r.nextPageToken) break;
    next = r.nextPageToken;
  }
  /* (models that write text: not pictures, speech or embeddings) */
  return [...new Set(ids)].filter(i => i && !/dall-e|whisper|tts|embedding|moderation|audio|realtime|transcribe|image|search|davinci|babbage/i.test(i)).sort();
}

/** One instruction and one text in, the model's answer out. */
export async function complete(system: string, user: string, p: Prefs = state.prefs): Promise<string> {
  const tg = target(p);
  if (!tg) throw new AiOff(t('Intelligence is off.'));
  if (!tg.model) throw new Error(t('Choose a model in Settings ▸ Intelligence first.'));
  if (tg.provider === 'anthropic') {
    const r = await send('anthropic', `${tg.base}/messages`, { model: tg.model, max_tokens: 4096, system, messages: [{ role: 'user', content: user }] }) as { content?: { type: string; text?: string }[] };
    return (r.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('').trim();
  }
  if (tg.provider === 'gemini') {
    const r = await send('gemini', `${tg.base}/models/${encodeURIComponent(tg.model)}:generateContent`, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return (r.candidates?.[0]?.content?.parts ?? []).map(x => x.text ?? '').join('').trim();
  }
  /* OpenAI, a local model (Ollama, LM Studio) and others with the same API */
  const r = await send(tg.provider, `${tg.base}/chat/completions`, { model: tg.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) as { choices?: { message?: { content?: string } }[] };
  return (r.choices?.[0]?.message?.content ?? '').trimStart().replace(/^<think>[\s\S]*?<\/think>\s*/, '').trim();
}

export const saveKey = (provider: Provider, key: string) => invoke<void>('ai_save_key', { provider, key });
export const hasKey = (provider: Provider) => desktopApp() ? invoke<boolean>('ai_has_key', { provider }).catch(() => false) : Promise.resolve(false);
