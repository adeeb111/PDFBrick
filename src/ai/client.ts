/* Talking to the model chosen in Settings ▸ Intelligence. Nothing is sent in Strict offline mode. This gives the desktop
   app (ai.rs) an instruction and a text; the app writes the request, shows the person exactly what will go in a window
   of its own (send-window.ts) unless the model is on this PC, and adds the key from the system keychain. The page never
   holds a key, has no network of its own, and cannot answer that window. */
import { state } from '../app/state';
import { t } from '../i18n/i18n';
import { agentOn } from './switch';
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
  /* (your agent chosen: Ask answers offline and nothing goes to a model; the model picked before is kept for later) */
  if (p === state.prefs && agentOn()) return null;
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
  const h = u.hostname;
  if (h.startsWith('[')) return /^\[(::1|f[cd][0-9a-f]{2}:.*)\]$/i.test(h);
  if (/^\d+(\.\d+){3}$/.test(h)) return /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
  /* a name (localhost, ollama.local, mynas): the desktop app looks it up when it sends, and uses it only if every
     address it has is on this PC or the network. Any name but localhost leaves this PC, so it is shown first (H1-19) */
  return h.length > 0;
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
  return [...new Set(ids)].filter(i => i && !/dall-e|whisper|tts|embedding|moderation|audio|realtime|transcribe|image|davinci|babbage/i.test(i)).sort();
}

/* a provider's own words for a question longer than the model can hold (OpenAI, Anthropic, Gemini, Ollama, LM Studio,
   llama.cpp): models do not say how much they hold, so this is read from the error, not checked before (H1-32) */
const TOO_LONG = /context[_ ]length|context (?:window|size)|maximum context|prompt is too long|too many tokens|exceeds? the (?:maximum|available) (?:number of tokens|context)|input token count/i;
/** A provider's error, said plainly when the question was too long for the model; any other error as it was. */
export function tooSmall(e: unknown): unknown {
  const said = e instanceof Error ? e.message : String(e);
  if (!TOO_LONG.test(said)) return e;
  const plain = t('This model is too small for this question. Choose a larger model, or ask about less text.');
  return e instanceof Error ? new Error(plain) : plain;
}

/** Stopping a request: `stop` (Stop pressed, Ask closed, a wait that ran out), or a newer request with the same `lane`
 *  (the same kind of request asked again) taking its place. */
export interface Stoppable { stop?: AbortSignal; lane?: string; /** a whole file is written: the answer may be four times as long */ long?: boolean; /** only what the person typed in Ask, nothing from a file: it is not shown first */ chat?: boolean }
/* each request's number, which the desktop app stops it by (a page that reloads starts from a new number) */
let lastId = Date.now();
const lanes = new Map<string, () => void>();
/** A request to the model that can be stopped: the desktop app is told (ai_cancel), so it stops reading the answer and
 *  closes the connection, and a model on this PC stops writing instead of running on (round 3, H1-11b). A stopped
 *  request answers null, as one not sent. */
function stoppable(args: Record<string, unknown>, o: Stoppable): Promise<string | null> {
  if (o.stop?.aborted) return Promise.resolve(null);
  const id = ++lastId;
  return new Promise<string | null>((resolve, reject) => {
    let over = false;
    const end = () => { over = true; o.stop?.removeEventListener('abort', halt); if (o.lane && lanes.get(o.lane) === halt) lanes.delete(o.lane); };
    const halt = () => { if (over) return; end(); void invoke<void>('ai_cancel', { id }).catch(() => {}); resolve(null); };
    if (o.lane) { lanes.get(o.lane)?.(); lanes.set(o.lane, halt); }
    o.stop?.addEventListener('abort', halt, { once: true });
    ask<string | null>('ai_ask', { ...args, id }).then(r => { if (!over) { end(); resolve(r); } }, e => { if (!over) { end(); reject(e); } });
  });
}

/** One instruction and one text in, the model's answer out; null when the person chose not to send it, or it was
 *  stopped (`o`). `cut` is called when the model stopped at its length limit, so the answer is not whole. */
/** `schema`: the shape the answer must have (JSON schema); a local or OpenAI-compatible model is held to it. */
export async function complete(system: string, user: string, p: Prefs = state.prefs, cut?: () => void, schema?: object, o: Stoppable = {}): Promise<string | null> {
  const tg = target(p);
  if (!tg) throw new AiOff(t('Intelligence is off.'));
  if (!tg.model) throw new Error(t('Choose a model in Settings ▸ Intelligence first.'));
  const text = await stoppable({ provider: tg.provider, address: tg.address, model: tg.model, system, text: user, schema: schema ?? null, ...(o.long ? { long: true } : {}), ...(o.chat ? { chat: true } : {}) }, o).catch(e => { throw tooSmall(e); });
  if (text === null) return null;
  let r: { stop_reason?: string; content?: { type: string; text?: string }[]; candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string }; choices?: { finish_reason?: string; message?: { content?: unknown } }[] };
  try { r = JSON.parse(text); } catch { throw new Error(t('The model sent back something PDFBrick could not read.')); }
  const truncated = r.stop_reason === 'max_tokens' || r.candidates?.[0]?.finishReason === 'MAX_TOKENS' || r.choices?.[0]?.finish_reason === 'length';
  if (truncated) cut?.();
  /* an answer that must have a shape (a flow, an answer with its sources) and was cut off is not used at all: half of
     one could still parse, and be wrong */
  if (truncated && schema) return null;
  if (tg.provider === 'anthropic') return (r.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('').trim();
  if (tg.provider === 'gemini') {
    /* a reply Gemini held back for safety has no words: said as such, not as no answer (round 3, H1-29) */
    const blocked = r.promptFeedback?.blockReason || (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(r.candidates?.[0]?.finishReason ?? '') ? r.candidates?.[0]?.finishReason : '');
    const out = (r.candidates?.[0]?.content?.parts ?? []).map(x => x.text ?? '').join('').trim();
    if (!out && blocked) throw new Error(t('Gemini would not answer this: it held the reply back under its safety rules.'));
    return out;
  }
  /* OpenAI, a local model (Ollama, LM Studio) and others with the same API */
  const said = r.choices?.[0]?.message?.content;
  /* (some give the answer in parts; anything else is not an answer: round 3, H4-6) */
  const words = Array.isArray(said) ? said.map(x => (typeof x?.text === 'string' ? x.text : '')).join('') : said ?? '';
  if (typeof words !== 'string') throw new Error(t('The model sent back something PDFBrick could not read.'));
  return withoutThinking(words);
}

/** A reply without the model's reasoning: a <think> or <thinking> block wherever it is, a block left open at the start,
 *  and reasoning whose opening tag the server left out (round 3, H1-29). */
export const withoutThinking = (s: string) => s.replace(/<(think|thinking)>[\s\S]*?<\/\1>\s*/gi, '').replace(/^\s*<(think|thinking)>[\s\S]*$/i, '').replace(/^[\s\S]*?<\/(think|thinking)>/i, '').trim();

/* whether text from files is shown before it goes, as the desktop app keeps it (ai.rs ask_first) */
let first = true;
export const askFirst = () => first;
export async function loadAskFirst(): Promise<boolean> { if (desktopApp()) first = (await invoke<boolean>('ai_ask_first_get', {}).catch(() => true)) !== false; return first; }
/** Turning it off is confirmed in a window of Windows' own; how it stands after. */
export async function setAskFirst(on: boolean): Promise<boolean> { first = (await invoke<boolean>('ai_ask_first_set', { on })) !== false; return first; }

/** The addresses the person allowed text to be sent to, and taking one back (then it asks again). */
export const allowedAddresses = () => desktopApp() ? invoke<string[]>('ai_addresses', {}).catch(() => []) : Promise.resolve([] as string[]);
export const forgetAddress = (address: string) => invoke<void>('ai_forget_address', { address });
/** Closes the Send window, if it is open: nothing is sent. */
export const dontSend = () => desktopApp() ? invoke<void>('ai_dont_send', {}).catch(() => {}) : Promise.resolve();

/** The providers whose key is kept only until PDFBrick closes (Linux with no password store open). */
export const onlyNow = new Set<Provider>();
/** Saves a key ('': takes it away). False when it is (or was) kept only until PDFBrick closes; 'first' when this account's
 *  first password store was made for it. */
export async function saveKey(provider: Provider, key: string): Promise<boolean | 'first'> {
  const kept = await invoke<boolean | 'first'>('ai_save_key', { provider, key });
  if (kept !== false || !key) onlyNow.delete(provider); else onlyNow.add(provider);
  return kept;
}
/** Whether a key is saved; null when the password store does not answer. */
export const keyState = (provider: Provider) => desktopApp() ? invoke<boolean>('ai_has_key', { provider }).catch(() => null) : Promise.resolve(false);
export const hasKey = (provider: Provider) => desktopApp() ? invoke<boolean>('ai_has_key', { provider }).catch(() => false) : Promise.resolve(false);
