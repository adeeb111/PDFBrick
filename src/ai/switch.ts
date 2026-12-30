// The AI switch: Off, Ask (PDFBrick's own offline helper, learning from your files, notes it notices, the Writing
// Assistant) or your agent ('mcp': an AI app you connected may use PDFBrick's tools). Ask is there in both: with your
// agent chosen it answers offline and no text goes to a model (client.ts target, ai.rs). Only Off takes Ask away. Your
// agent is chosen where a model is, at the top of Ask or in Settings. The desktop app keeps the switch in a file the MCP
// server reads too (aiswitch.rs).

import { t } from '../i18n/i18n';

export type AiSwitch = 'off' | 'ask' | 'mcp';
const KEY = 'pdfbrick.ai.switch';
const valid = (m: unknown): m is AiSwitch => m === 'off' || m === 'ask' || m === 'mcp';
/** Ask was muted until MindBot joined it. In the MindBot pilot it is back, with MindBot answering (ask-settings.ts
 *  engine). muteAsk(true) mutes it again. */
let muted = false;
export const askMuted = () => muted;
/** While Ask is muted, a switch kept on Ask reads as Off. */
const allowed = (m: AiSwitch): AiSwitch => (muted && m === 'ask' ? 'off' : m);
let cur: AiSwitch = allowed(stored());
const desktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/* what the desktop keeps could not be read: the agent may still be let in, whatever is shown here */
let unsure = false;

export const aiSwitch = () => cur;
/** Mutes or brings back Ask; the switch keeps its place and Ask's own choice comes back with it. */
export function muteAsk(on: boolean) { muted = on; cur = allowed(stored()); mark(); }
/* (never set: Off, as the desktop side reads it, aiswitch.rs; review S-13) */
function stored(): AiSwitch { try { const m = localStorage.getItem(KEY); return valid(m) ? m : 'off'; } catch { return 'off'; } }
/** Ask (and everything it does in the background) may run. */
export const askOn = () => cur === 'ask' || (cur === 'mcp' && !muted);
/** Your agent (an AI app, over MCP) may use PDFBrick's tools now. */
export const agentOn = () => cur === 'mcp';

function mark() { if (typeof document !== 'undefined') document.documentElement.dataset.ai = askOn() ? cur : 'off'; }
mark();

/** Reads the switch the desktop app keeps (the same one the MCP server reads), once at start. */
export async function loadAiSwitch(): Promise<AiSwitch> {
  let kept: AiSwitch = stored();
  if (desktop()) { try { const m = await (await import('@tauri-apps/api/core')).invoke<string>('ai_switch_get'); if (valid(m)) kept = m; unsure = !valid(m); } catch { /* the last one kept here */ unsure = true; } }
  cur = allowed(kept);
  /* a switch kept on Ask stays on Ask underneath, so Ask comes back as it was when it is no longer muted */
  try { localStorage.setItem(KEY, kept); } catch { /* this session only */ }
  mark();
  return cur;
}

/** Moves the switch: Off closes Ask's panel and stops its background work at once; your agent leaves Ask open. What the
 *  agent may do is what the desktop keeps: when that cannot be changed the switch stays where it was and it is said, so
 *  the app never shows Offline while the agent still gets in. False when it stayed. */
export async function setAiSwitch(m: AiSwitch): Promise<boolean> {
  m = allowed(m);
  if (desktop()) {
    try { await (await import('@tauri-apps/api/core')).invoke('ai_switch_set', { mode: m }); unsure = false; }
    catch (e) {
      if (m === 'mcp' || cur === 'mcp' || unsure) {
        console.warn('[PDFBrick] the AI switch', e);
        (await import('../app/dom')).toast(cur === 'mcp' || m !== 'mcp' ? t('Your agent could not be turned off, so it can still use PDFBrick. Try again, or close PDFBrick and its AI app.') : t('Your agent could not be turned on. Try again.'), 'bad');
        dispatchEvent(new CustomEvent('pdfbrick:ai-switch', { detail: cur }));
        return false;
      }
    }
  }
  cur = m;
  try { localStorage.setItem(KEY, m); } catch { /* this session only */ }
  mark();
  if (!askOn()) { (await import('../agent/chat-ui')).closeChat(); }
  dispatchEvent(new CustomEvent('pdfbrick:ai-switch', { detail: m }));
  return true;
}
