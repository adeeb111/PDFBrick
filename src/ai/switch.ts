// The AI switch: Off, Ask (PDFBrick's own offline helper, learning from your files, notes it notices, the Writing
// Assistant) or your agent ('mcp': an AI app you connected may use PDFBrick's tools). Ask is there in both: with your
// agent chosen it answers offline and no text goes to a model (client.ts target, ai.rs). Only Off takes Ask away. Your
// agent is chosen where a model is, at the top of Ask or in Settings. The desktop app keeps the switch in a file the MCP
// server reads too (aiswitch.rs).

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
  if (desktop()) { try { const m = await (await import('@tauri-apps/api/core')).invoke<string>('ai_switch_get'); if (valid(m)) kept = m; } catch { /* the last one kept here */ } }
  cur = allowed(kept);
  /* a switch kept on Ask stays on Ask underneath, so Ask comes back as it was when it is no longer muted */
  try { localStorage.setItem(KEY, kept); } catch { /* this session only */ }
  mark();
  return cur;
}

/** Moves the switch: Off closes Ask's panel and stops its background work at once; your agent leaves Ask open. */
export async function setAiSwitch(m: AiSwitch): Promise<void> {
  m = allowed(m);
  cur = m;
  try { localStorage.setItem(KEY, m); } catch { /* this session only */ }
  mark();
  if (desktop()) { try { await (await import('@tauri-apps/api/core')).invoke('ai_switch_set', { mode: m }); } catch { /* kept in this window */ } }
  if (!askOn()) { (await import('../agent/chat-ui')).closeChat(); }
  dispatchEvent(new CustomEvent('pdfbrick:ai-switch', { detail: m }));
}
