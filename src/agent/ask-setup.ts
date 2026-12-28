// The setup card at the top of Ask: what the choice made (your agent, a model with your key, a model on this PC) does,
// what is still missing for it, and where to type. It shows when a choice is made, and stays until nothing is missing
// and the person closed it.
import { onLinux } from '../core/system';
import { esc } from '../app/dom';
import { state } from '../app/state';
import { agentOn } from '../ai/switch';
import { en } from './en';

export type Choice = 'offline' | 'local' | 'connected' | 'agent';
export interface Step { done: boolean | null; text: string; /** a button for it: its label and what it does */ act?: [string, 'copy' | 'settings'] }
export interface Setup { mode: Choice; title: string; steps: Step[]; note: string; missing: boolean }

const KEY = 'pdfbrick.ask.setup';
const seen = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
/** The card was closed for this choice; choosing it again shows it again. */
export function closeSetup(mode: Choice | null) { try { if (mode) localStorage.setItem(KEY, mode); else localStorage.removeItem(KEY); } catch { /* shown again next time */ } }

export const choiceNow = (): Choice => (agentOn() ? 'agent' : state.prefs.aiMode);

/** What an AI app's MCP settings need: this PDFBrick, and the folder it is kept to. */
export async function agentSettings(): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  const exe = await invoke<string>('ai_exe_path').catch(() => null) || (onLinux() ? 'pdfbrick' : 'PDFBrick.exe');
  const folder = await invoke<string | null>('ai_mcp_folder').catch(() => null) || (onLinux() ? '/home/you/Documents' : 'C:\\Work');
  return JSON.stringify({ mcpServers: { pdfbrick: { command: exe, args: ['mcp', '--folder', folder] } } }, null, 2);
}

export async function setupNow(): Promise<Setup | null> {
  const C = await import('../ai/client'), mode = choiceNow();
  if (mode === 'offline' || !C.desktopApp()) return null;
  if (mode === 'agent') return {
    mode, missing: false, title: en('Your agent works in its own app'),
    /* (whether the AI app has the settings cannot be seen from here, so that step has a number and never a tick) */
    steps: [
      { done: true, text: en('PDFBrick lets it in') },
      { done: null, text: en('Paste PDFBrick\'s settings into your AI app, then restart that app'), act: [en('Copy settings'), 'copy'] },
      { done: null, text: en('Ask it there, for example: "Make the notice period 60 days in agreement.docx"') },
    ],
    note: en('This chat does not reach your agent. It still answers from your files, offline.'),
  };
  const tg = C.target(); await C.loadAskFirst();
  if (!tg) return null;
  const local = mode === 'local', key = local || tg.provider === 'custom' ? true : await C.hasKey(tg.provider), ready = !!tg.model && !C.notReady();
  const steps: Step[] = [];
  if (!local && tg.provider !== 'custom') steps.push({ done: key, text: key ? en('Your {name} key is saved', { name: tg.name }) : en('Add your {name} key', { name: tg.name }), ...(key ? {} : { act: [en('Add key'), 'settings'] as Step['act'] }) });
  steps.push({ done: ready, text: ready ? en('Model: {model}', { model: tg.model }) : en('Choose a model'), ...(ready ? {} : { act: [en('Choose'), 'settings'] as Step['act'] }) });
  steps.push({ done: null, text: en('Ask here, or click in a text in Edit to improve or translate it') });
  return { mode, title: ready && key ? en('{name} is connected', { name: tg.name }) : en('{name} is not connected yet', { name: tg.name }), steps, missing: !key || !ready, note: tg.leaves ? en('It gets your question and the lines that fit it. {asks} Finding files, sums and flows stay on this PC.', { asks: C.askFirst() ? en('You see lines from your files first; Ask settings can turn that off.') : en('Nothing is shown first: you chose that.') }) : en('Nothing leaves this PC.') };
}

/** Something is missing, or the choice was just made. */
export const setupShown = (s: Setup | null) => !!s && (s.missing || seen() !== s.mode);

export function setupHtml(s: Setup): string {
  const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7 10 17l-5-5"/></svg>';
  return `<div class="askset-h"><h3>${esc(s.title)}</h3>${s.missing ? '' : `<button class="secondary press" data-setupok>${esc(en('Got it'))}</button>`}</div>
    <ol>${s.steps.map((x, i) => `<li class="${x.done ? 'done' : ''}"><i>${x.done ? tick : i + 1}</i><span>${x.done ? `<span class="vh">${esc(en('Done:'))} </span>` : ''}${esc(x.text)}</span>${x.act ? `<button class="secondary press" data-setup="${x.act[1]}">${esc(x.act[0])}</button>` : ''}</li>`).join('')}</ol>
    <p>${esc(s.note)}</p>`;
}
